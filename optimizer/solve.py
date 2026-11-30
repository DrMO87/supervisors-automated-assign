"""Dr. Mo Optimization engine for the exam-supervisor timetable.

Reads one model as JSON on stdin (built by lib/optimizer/model-builder.ts from the standard engine's own data and
rules) and writes one JSON result on stdout. Nothing else is printed to stdout.

The room-by-room staffing requirement is kept exactly as the standard engine computed it. This program only decides
WHO fills each place, over the whole week at once, so it can fix what a one-pass engine cannot undo.

HARD rules: nobody in two places at once (one room per period, overlapping periods count as one), the weekly
working-days limit, an Exam Supervisor who has just left a room cannot open the next one as Exam Supervisor, and
"strictly prevent" back-to-back shifts when that is the configured policy. Everything the engine treats as an
absolute availability rule (days off, leave, health rooms, oral privileges, role) is already applied when the
candidate lists are built.

SOFT rules (weights come with the model so the evaluator scores with the same numbers): a place left empty,
someone standing in outside their role, back-to-back shifts in two buildings, workload spread inside each peer
group (and above the configured cap), consecutive shifts, shifts above the daily limit, hours above the preferred
weekly hours, feeding-mother day allowance and the number of working days used.
"""
import json
import os
import sys
import time
from collections import defaultdict

from ortools.sat.python import cp_model


def is_var(o):
    return not isinstance(o, int)


def main():
    M = json.load(sys.stdin)
    W, R = M["weights"], M["rules"]
    slots, days, staff, positions = M["slots"], M["days"], M["staff"], M["positions"]
    LIMIT = float(M.get("timeLimit", 60))
    max_daily = int(R["maxDailyShifts"])
    policy = R["consecutivePolicy"]
    cap = int(R["spreadCap"])

    m = cp_model.CpModel()
    obj = []  # every weighted term; folded into one expression at the end
    parts = defaultdict(list)  # the same terms by category, to report what each one cost

    def add_obj(weight, expr, name):
        if weight:
            term = weight * expr
            obj.append(term)
            parts[name].append(term)

    # ── decision variables: x[p, s] = person s fills place p ──────────────────────────────
    x = {}
    by_staff_slot = defaultdict(list)  # (s, slot) -> [(p, var)]
    head_pos_at = defaultdict(list)  # slot -> [(p, room)]
    shorts = []
    new_staff = set(M.get("newStaff") or [])
    for p, pos in enumerate(positions):
        vs = []
        for s, cost in pos["cands"]:
            v = m.NewBoolVar(f"x{p}_{s}")
            x[(p, s)] = v
            vs.append(v)
            by_staff_slot[(s, pos["slot"])].append((p, v))
            if pos["role"] == "head" and s in new_staff:
                add_obj(W["newAsHead"], v, "newAsHead")
            if cost == 3:
                add_obj(W["roleViolation"], v, "roleViolation")
            elif cost == 2:
                add_obj(W["violation"], v, "violation")
        short = m.NewIntVar(0, pos["need"], f"short{p}")
        m.Add(cp_model.LinearExpr.Sum(vs) + short == pos["need"])
        add_obj(W["short"], short, "short")
        shorts.append(short)
        if pos["role"] == "head":
            head_pos_at[pos["slot"]].append((p, pos["room"]))

    # never leave more places empty than the current timetable does
    if M.get("maxShort") is not None:
        m.Add(cp_model.LinearExpr.Sum(shorts) <= int(M["maxShort"]))

    for p, s in M["forced"]:
        if (p, s) in x:
            m.Add(x[(p, s)] == 1)

    # ── fixed duties (committees supervisors, anything outside the optimised scope) ──────
    fixed_slots = defaultdict(dict)  # s -> {slot: set(buildings)}
    for f in M["fixed"]:
        fixed_slots[f["s"]].setdefault(f["slot"], set()).add((f["building"], f["start"], f["end"], bool(f.get("committees"))))

    staff_slots = defaultdict(set)
    for (s, t) in by_staff_slot:
        staff_slots[s].add(t)
    for s, d in fixed_slots.items():
        for t in d:
            staff_slots[s].add(t)

    # occ[s, t] is 1 when s works in slot t (a BoolVar, or the constant 1 for a fixed duty)
    occ = {}
    for s, ts in staff_slots.items():
        for t in ts:
            terms = [v for (_, v) in by_staff_slot.get((s, t), [])]
            fx = 1 if t in fixed_slots.get(s, {}) else 0
            if terms:
                m.Add(cp_model.LinearExpr.Sum(terms) + fx <= 1)  # one room per period
                if len(terms) == 1 and fx == 0:
                    occ[(s, t)] = terms[0]
                else:
                    o = m.NewBoolVar(f"o{s}_{t}")
                    m.Add(o == cp_model.LinearExpr.Sum(terms) + fx)
                    occ[(s, t)] = o
            else:
                occ[(s, t)] = fx

    def pair_le_one(a, b):
        if is_var(a) or is_var(b):
            m.Add(a + b <= 1)

    # overlapping periods count as one period
    for a, b in M["concurrent"]:
        for s in staff_slots:
            if (s, a) in occ and (s, b) in occ:
                pair_le_one(occ[(s, a)], occ[(s, b)])

    # ── days, daily shifts, weekly days cap, feeding mothers ───────────────────────────────
    day_var = {}
    for d, day in enumerate(days):
        for s in staff_slots:
            ts = [t for t in day["slots"] if (s, t) in occ]
            if not ts:
                continue
            dv = m.NewBoolVar(f"d{s}_{d}")
            for t in ts:
                o = occ[(s, t)]
                if is_var(o):
                    m.Add(dv >= o)
                else:
                    m.Add(dv == 1)
            day_var[(s, d)] = dv
            add_obj(W["days"], dv, "days")
            if len(ts) > max_daily:
                expr = cp_model.LinearExpr.Sum([occ[(s, t)] for t in ts])
                e1 = m.NewIntVar(0, len(ts), "")
                m.Add(e1 >= expr - max_daily)
                add_obj(W["daily"], e1, "daily")
                if len(ts) > max_daily + 1:
                    e2 = m.NewIntVar(0, len(ts), "")
                    m.Add(e2 >= expr - (max_daily + 1))
                    add_obj(W["daily2"], e2, "daily2")

    weeks = defaultdict(list)
    for d, day in enumerate(days):
        weeks[day["week"]].append(d)
    for s in staff_slots:
        fixed_days = {days_idx for days_idx, day in enumerate(days) for t in day["slots"] if t in fixed_slots.get(s, {})}
        for wk, ds in weeks.items():
            vs = [day_var[(s, d)] for d in ds if (s, d) in day_var]
            if not vs:
                continue
            fixed_n = len([d for d in ds if d in fixed_days])
            m.Add(cp_model.LinearExpr.Sum(vs) <= max(staff[s]["maxDays"], fixed_n))
        allow = staff[s]["feedAllow"]
        if allow >= 0:
            vs = [day_var[(s, d)] for d in range(len(days)) if (s, d) in day_var]
            if len(vs) > allow:
                fo = m.NewIntVar(0, len(vs), "")
                m.Add(fo >= cp_model.LinearExpr.Sum(vs) - allow)
                add_obj(W["feeding"], fo, "feeding")

    # ── weekly hours above the preferred limit ─────────────────────────────────────────────
    for s, ts in staff_slots.items():
        total = sum(slots[t]["dur15"] for t in ts)
        lim = staff[s]["limit15"]
        if total <= lim:
            continue
        expr = cp_model.LinearExpr.Sum([slots[t]["dur15"] * occ[(s, t)] for t in ts])
        over = m.NewIntVar(0, total, "")
        m.Add(over >= expr - lim)
        add_obj(W["hours"], over, "hours")

    # ── consecutive shifts ─────────────────────────────────────────────────────────────────
    if policy != "allow":
        for a, b in M["adjacent"]:
            for s in staff_slots:
                if (s, a) not in occ or (s, b) not in occ:
                    continue
                oa, ob = occ[(s, a)], occ[(s, b)]
                if not (is_var(oa) or is_var(ob)):
                    continue
                if policy == "strictly_prevent":
                    m.Add(oa + ob <= 1)
                else:
                    c = m.NewBoolVar("")
                    m.Add(c >= oa + ob - 1)
                    add_obj(W["consecutive"], c, "consecutive")

    # ── back-to-back shifts in two different buildings ─────────────────────────────────────
    # The gap is measured between the ACTUAL exams (end of the first room, start of the next room), not between
    # whole periods, because two rooms of one period can end at different times.
    def pieces(s, t):
        """(building, start, end, var-or-1) for everything s may do in slot t.
        A Committees Supervisor moving between buildings is not "running": they carry no envelopes and only walk
        round the rooms, so committee blocks never count here."""
        out = [(b, st, en, 1) for (b, st, en, cs) in fixed_slots.get(s, {}).get(t, set()) if not cs]
        for (p, v) in by_staff_slot.get((s, t), []):
            if positions[p]["role"] == "cs":
                continue
            out.append((positions[p]["building"], positions[p]["start"], positions[p]["end"], v))
        return out

    def any_of(items):
        if any(not is_var(i) for i in items):
            return 1
        if len(items) == 1:
            return items[0]
        b = m.NewBoolVar("")
        for i in items:
            m.Add(b >= i)
        return b

    side_cache = {}

    def side(s, t, which):
        key = (s, t, which)
        if key not in side_cache:
            groups = defaultdict(list)
            for (bd, st, en, v) in pieces(s, t):
                groups[(bd, en if which == "end" else st)].append(v)
            side_cache[key] = {k: any_of(v) for k, v in groups.items()}
        return side_cache[key]

    for a, b in M["tight"]:
        for s in staff_slots:
            if (s, a) not in occ or (s, b) not in occ:
                continue
            terms = []
            for (b1, e1), i1 in side(s, a, "end").items():
                if b1 == "UNKNOWN":
                    continue
                for (b2, s2), i2 in side(s, b, "start").items():
                    if b2 == "UNKNOWN" or b1 == b2:
                        continue
                    if 0 <= s2 - e1 <= 15 and (is_var(i1) or is_var(i2)):
                        terms.append((i1, i2))
            if not terms:
                continue
            viol = m.NewBoolVar("")
            for i1, i2 in terms:
                m.Add(viol >= i1 + i2 - 1)
            add_obj(W["crossBuilding"], viol, "crossBuilding")

    # ── an Exam Supervisor who just left a room cannot open the next one as Exam Supervisor ─
    for a, b in (M["tight"] if R.get("runningRule", True) else []):
        heads_a = head_pos_at.get(a, [])
        for (q, room_q) in head_pos_at.get(b, []):
            sq = positions[q]["start"]
            blockers = [p for (p, r) in heads_a if r != room_q and 0 <= sq - positions[p]["end"] <= 15]
            if not blockers:
                continue
            for s, _ in positions[q]["cands"]:
                terms = [x[(p, s)] for p in blockers if (p, s) in x]
                if terms:
                    # heavily penalised rather than forbidden: the timetable being improved may already break it,
                    # and it must still be a complete starting point for the search
                    hv = m.NewBoolVar("")
                    m.Add(hv >= x[(q, s)] + cp_model.LinearExpr.Sum(terms) - 1)
                    add_obj(W["violation"], hv, "violation")

    # ── fairness inside each peer group ────────────────────────────────────────────────────
    load = {}
    for s, ts in staff_slots.items():
        load[s] = cp_model.LinearExpr.Sum([occ[(s, t)] for t in ts])
    top = max([len(c["members"]) for c in M["cohorts"]] + [1])
    for c in M["cohorts"]:
        members = c["members"]
        if not members:
            continue
        exprs = [load.get(s, 0) for s in members]
        hi = m.NewIntVar(0, 200, "")
        lo = m.NewIntVar(0, 200, "")
        for e in exprs:
            m.Add(hi >= e)
            m.Add(lo <= e)
        spread = m.NewIntVar(0, 200, "")
        m.Add(spread == hi - lo)
        add_obj(W["spread"], spread, "spread")
        ce = m.NewIntVar(0, 200, "")
        m.Add(ce >= spread - cap)
        add_obj(W["capExcess"], ce, "capExcess")
        n = len(members)
        total = cp_model.LinearExpr.Sum(exprs)
        for e in exprs:  # tie-break: stay close to the group's mean
            dev = m.NewIntVar(0, 200 * top, "")
            m.Add(dev >= n * e - total)
            m.Add(dev >= total - n * e)
            obj.append(dev)

    # ── warm start from the current timetable ──────────────────────────────────────────────
    hinted = {(p, s) for p, s in M["hint"]}
    # Stability: among equally good timetables, prefer the one that moves the fewest people from the current one.
    # Tiny on purpose (it only breaks ties; it never outweighs a real improvement).
    for key in hinted:
        if key in x:
            add_obj(50, 1 - x[key], "change")
    m.Minimize(cp_model.LinearExpr.Sum(obj))

    # A partial hint (only the who-fills-what variables) is often not completed by the search, and the search then
    # starts from an empty timetable. So first complete it: fix the current timetable, let the solver work out every
    # helper variable, and hand the COMPLETE solution back as the hint. If the current timetable cannot be completed
    # (it should always be possible), fall back to the partial hint.
    started_with_current = False
    if hinted:
        lits = [v if key in hinted else v.Not() for key, v in x.items()]
        m.AddAssumptions(lits)
        s0 = cp_model.CpSolver()
        s0.parameters.max_time_in_seconds = max(5.0, min(60.0, LIMIT * 0.25))
        s0.parameters.num_workers = 8
        s0.parameters.stop_after_first_solution = True
        st0 = s0.Solve(m)
        m.ClearAssumptions()
        if st0 in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            m.ClearHints()
            for i in range(len(m.Proto().variables)):
                var = m.GetIntVarFromProtoIndex(i)
                m.AddHint(var, s0.Value(var))
            started_with_current = True
    if not started_with_current:
        for key, v in x.items():
            m.AddHint(v, 1 if key in hinted else 0)

    class Trace(cp_model.CpSolverSolutionCallback):
        def __init__(self, t0):
            super().__init__()
            self.t0, self.rows = t0, []

        def on_solution_callback(self):
            self.rows.append([round(time.time() - self.t0, 1), int(self.ObjectiveValue())])

    sv = cp_model.CpSolver()
    sv.parameters.max_time_in_seconds = max(2.0, LIMIT)
    sv.parameters.num_workers = int(os.environ.get("OPTIMIZER_WORKERS") or min(8, os.cpu_count() or 4))
    sv.parameters.relative_gap_limit = 0.001
    sv.parameters.random_seed = 1
    sv.parameters.repair_hint = True
    sv.parameters.hint_conflict_limit = 5_000_000  # let the search finish the current timetable before anything else
    tr = Trace(time.time())
    st = sv.Solve(m, tr)
    name = sv.StatusName(st)
    out = {"status": name, "wallS": round(sv.WallTime(), 1), "workers": sv.parameters.num_workers, "trace": tr.rows, "picks": []}
    if st in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        out["objective"] = sv.ObjectiveValue()
        out["bound"] = sv.BestObjectiveBound()
        out["picks"] = [[p, s] for (p, s), v in x.items() if sv.Value(v)]
        out["components"] = {k: int(sum(sv.Value(t) for t in ts)) for k, ts in parts.items()}
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001 - report instead of a stack trace on stdout
        json.dump({"status": "MODEL_INVALID", "picks": [], "error": f"{type(e).__name__}: {e}"}, sys.stdout)