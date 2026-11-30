# Dr. Mo Optimization (super admin only, local version only)

An optional step that runs **after** the standard auto-assignment. It looks at a whole exam week at once, keeps every
room's staffing requirement, and re-decides **who** fills each place (Exam Supervisor, Invigilator, and the block of
rooms each Committees Supervisor covers) so the workload is fairer and the shifts are better. It then shows a
before/after report. Nothing is saved until the super admin presses "Use the optimized timetable".

It appears on the Auto-Assign Supervisors page, below the Generate card, only for super admins and only when the app
runs on a computer that has the engine set up. On Vercel it is not shown at all.

## One-time setup (Windows PowerShell, from the project folder)

```powershell
cd optimizer
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

The app looks for, in order: the `OPTIMIZER_PYTHON` environment variable, `optimizer\.venv`, then `python` /
`python3` / `py` on the PATH. `OPTIMIZER_WORKERS` sets the thread count (default: up to 8).

## What it keeps and what it decides

Kept exactly as the standard engine computed it: the staffing requirement of every room (ratios, oral exams),
the blocks of rooms of each Committees Supervisor, availability (days off, leave, working days, health rooms,
oral privileges, roles), duties outside the run (for example oral exams), and manual edits.

Hard rules inside the solver: nobody in two rooms at once, the weekly working-days limit, an Exam Supervisor who just
left a room cannot open the next one as Exam Supervisor, and "strictly prevent" back-to-back shifts when configured.

Weighed, in this order of importance (weights in `lib/optimizer/weights.ts`): places left empty, people standing in
outside their role, back-to-back shifts in two buildings, workload above the configured spread cap, workload spread
inside each peer group, consecutive shifts, shifts above the daily limit, hours above the preferred weekly hours,
feeding-mother allowance, working days used.

## How the comparison is made

`lib/optimizer/evaluate.ts` scores the current timetable and the optimized one with the same function and the same
weights the solver minimises, so the before/after table is like for like. The server re-checks every hard rule on a
timetable before saving it, takes the same safety snapshot as a standard run, and replaces exactly what a standard
run replaces.

## Files

- `solve.py` — the solver (reads a model as JSON on stdin, writes the answer as JSON on stdout)
- `lib/optimizer/` — model builder, evaluator, report, runner, server helpers
- `app/api/assignments/optimizer/{status,run,apply}` — the three routes
- `components/assignments/dr-mo-optimization.tsx` — the step's screen
- `lib/optimizer/optimizer.test.ts` — end-to-end test (skipped when the engine is not installed)

## Not modelled yet

The medical-staff priority pre-pass and the per-person overload percentage are not part of the model (their effect
shows up in the fairness numbers only through availability and room restrictions). Reserves are re-allocated after
optimizing with the standard reserve routine.
