// Builds index.html and compositions/* from the real voice-over lengths (the cut follows the voice).
// node tools/build.mjs   (needs assets/vo/v01..v45.wav, ffprobe on PATH)
// All on-screen copy lives in COPY / LABELS below; every claim traces to ../decision_pack/FACTS.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const P = path.resolve(import.meta.dirname, '..');
const lines = JSON.parse(fs.readFileSync(path.join(P, 'tools', 'lines_ar.json'), 'utf8').replace(/^﻿/, ''));
const probe = (f, q) => execFileSync('ffprobe', ['-v', 'error', ...q, f]).toString().trim();
const dur = (f) => parseFloat(probe(f, ['-show_entries', 'format=duration', '-of', 'csv=p=0']));
const dims = (f) => probe(f, ['-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0']).split(',').map(Number);
const ids = Object.keys(lines);
const D = Object.fromEntries(ids.map((id) => [id, +dur(path.join(P, 'assets', 'vo', `${id}.wav`)).toFixed(2)]));

// ---- voice placement: gap after each line; question cards get a breath before and after
// seven colleague questions, then the management chapter (v36 intro card, two questions أ / ب)
const CARDS = ['v07', 'v12', 'v16', 'v20', 'v23', 'v27', 'v32', 'v37', 'v40'];
const GAP = {}; for (const id of ids) GAP[id] = 0.6;
Object.assign(GAP, { v01: 0.7, v05: 0.6, v06: 1.0, v11: 0.9, v15: 0.9, v19: 0.9, v22: 0.9, v26: 0.9, v31: 0.9, v35: 1.0, v36: 0.8, v39: 0.9, v42: 1.0, v43: 0.3, v44: 0.9, v45: 0 });
for (const c of CARDS) GAP[c] = 0.7;
const S = {}; let t = 0.6;
for (const id of ids) { S[id] = +t.toFixed(2); t += D[id] + GAP[id]; }
const TOTAL = +(t + 3.4).toFixed(2);
const at = (id, f = 0) => +(S[id] + f * D[id]).toFixed(2);
const endOf = (id) => +(S[id] + D[id] + GAP[id]).toFixed(2);
const r2 = (x) => +x.toFixed(2);

// ---- copy (labels never repeat the voice word for word)
const COPY = {
  hook: 'لماذا أنا؟',
  chips: ['الأحد إجازة', 'مبنيا M و P فقط', 'انصراف مبكر', 'S ← M في ١٥ دقيقة', '٣ أيام أسبوعيًا'],
  metrics: [['١٠٦', 'زميلًا'], ['٥٦٦', 'امتحانًا'], ['١٣١', 'قاعة']],
  turnA: 'قاعدة واحدة', turnB: 'معلنة للجميع',
  q: [['١', 'لماذا دائمًا أنا؟'], ['٢', 'أنا مريض'], ['٣', 'مبنيان في ربع ساعة؟'], ['٤', 'يوم راحتي'], ['٥', 'أريد أن أبدّل'],
      ['٦', 'غاب زميل… والامتحان بعد دقائق'], ['٧', 'من غيّر مراقبتي؟'], ['أ', 'من يرى ماذا؟'], ['ب', 'كيف نتأكد؟']],
  adminA: 'الإدارة', adminB: 'سؤالان',
  points: ['رئيس لجنة  +٢', 'مراقب  +١', 'احتياط  +٠٫٢٥'],
};
// labels: [id, start, end, text]
const LABELS = [
  ['l02', S.v02, endOf('v02'), 'الجدول الأسبوعي'],
  ['l03', S.v03, endOf('v03'), 'المراقبون حسب عدد الطلاب'],
  ['l09', S.v09, endOf('v09'), 'توزيع الأحمال'],
  ['l10', S.v10, endOf('v10'), 'سقف العدالة: +٣ نقاط'],
  ['l11', S.v11, endOf('v11'), 'تقرير العدالة'],
  ['l13', S.v13, endOf('v13'), 'المباني المسموح بها'],
  ['l14', S.v14, endOf('v14'), 'خارج المبنى = لا تكليف'],
  ['l15', S.v15, endOf('v15'), 'الأم المرضع'],
  ['l17', S.v17, endOf('v17'), 'فاصل ≤ ١٥ دقيقة'],
  ['l18', S.v18, endOf('v18'), 'كل قاعة بمبناها'],
  ['l18b', S.v18b, endOf('v18b'), 'استثناء ← مراجعة يدوية'],
  ['l19', S.v19, endOf('v19'), 'ضغط الأسبوع'],
  ['l21', S.v21, endOf('v21'), 'الإجازات والحدود'],
  ['l22', S.v22, endOf('v22'), 'أيام العمل لكل زميل'],
  ['l24', S.v24, endOf('v24'), 'بوابة المراقبين'],
  ['l25', S.v25, endOf('v25'), 'معلّق ← معتمد'],
  ['l26', S.v26, endOf('v26'), 'بوابة رئيس القسم'],
  ['l28', S.v28, endOf('v28'), 'الاحتياط لكل فترة: ٣ + ٥'],
  ['l29', S.v29, endOf('v29'), 'إضافة من الفترة السابقة'],
  ['l30', S.v30, endOf('v30'), 'الأقل نقاطًا · المنطقة نفسها'],
  ['l31', S.v31, endOf('v31'), 'الأوراق إلى الكنترول أولًا'],
  ['l33', S.v33, endOf('v33'), 'تقرير المراجعة'],
  ['l34', S.v34, endOf('v34'), 'سجل التبديلات'],
  ['l35', S.v35, endOf('v35'), 'PDF لكل زميل'],
  ['l38a', S.v38, at('v38', 0.34), 'بوابة الدخول'],
  ['l38b', at('v38', 0.34), at('v38', 0.67), 'رئيس القسم'],
  ['l38c', at('v38', 0.67), endOf('v38'), 'المراقبون'],
  ['l39', S.v39, endOf('v39'), 'الاعتماد للمسؤول وحده'],
  ['l41', S.v41, endOf('v41'), 'قبل التوزيع: السعة'],
  ['l42', S.v42, endOf('v42'), 'بعد التوزيع: الأحمال'],
];

// ---- footage: [id, file, start, end, scaleFrom, scaleTo, origin, kind, y0, y1]
// kind: undefined = full-frame 16:9 still; 'card' = section crop on paper (1760 px wide)
const shots = [
  ['f02', 's11_day_cards_1.jpg', endOf('v01'), endOf('v02'), 1.35, 1.5, '45% 96%'],
  ['f03', 'x_tiers.jpg', endOf('v02'), endOf('v03'), 1.0, 1.08, '50% 50%', 'card'],
  ['f04', 's03_staff_scores.jpg', endOf('v03'), endOf('v04'), 1.05, 1.15, '50% 50%'],
  ['f05', 's01_home.jpg', endOf('v04'), endOf('v05'), 1.45, 1.6, '55% 66%'],
  ['f08', 's03_staff_scores.jpg', endOf('v07'), endOf('v08'), 1.6, 1.85, '64% 45%'],
  ['f09', 's05_analytics_after.jpg', endOf('v08'), endOf('v09'), 1.25, 1.35, '40% 58%'],
  ['f10', 'x_fairness.jpg', endOf('v09'), endOf('v10'), 1.0, 1.0, '50% 0%', 'card', 0, -30],
  // the fairness modal itself shows per-cohort "Exceeded" rows in the live data: use the Reports card instead
  ['f11', 's17_reports.jpg', endOf('v10'), endOf('v11'), 1.65, 1.75, '86% 100%'],
  ['f13', 's08_health_modal.jpg', endOf('v12'), endOf('v13'), 1.25, 1.55, '50% 58%'],
  ['f14', 's08_health_modal.jpg', endOf('v13'), endOf('v14'), 2.0, 2.2, '50% 64%'],
  ['f15', 's08_health_modal.jpg', endOf('v14'), endOf('v15'), 2.1, 2.25, '50% 37%'],
  ['f17', 'x_consecutive.jpg', endOf('v16'), endOf('v17'), 1.0, 1.35, '20% 94%', 'card'],
  ['f18', 's11_day_cards_1.jpg', endOf('v17'), endOf('v18'), 1.45, 1.55, '50% 100%'],
  // the Staff Running monitor: every unavoidable zero-gap cross-building move is listed for manual review
  ['f18b', 'p_running_monitor.jpg', endOf('v18'), endOf('v18b'), 1.7, 1.78, '50% 12%'],
  ['f19', 's02_schedule.jpg', endOf('v18b'), endOf('v19'), 2.2, 2.35, '69% 33%'],
  ['f21', 'x_availability.jpg', endOf('v20'), endOf('v21'), 1.0, 1.1, '50% 70%', 'card'],
  ['f22', 's12_staff_days.jpg', endOf('v21'), endOf('v22'), 1.3, 1.4, '62% 45%'],
  // Q5 swaps
  ['f24', 'd_swap_form_filled.jpg', endOf('v23'), endOf('v24'), 1.4, 1.5, '50% 40%'],
  // demo request (approved by Dr. Mo): pending with Approve / Reject, then rejected; never approved
  ['f25', 'd_swaps_pending.jpg', endOf('v24'), endOf('v25'), 1.65, 1.75, '50% 6%'],
  ['f26a', 'p_hod.jpg', endOf('v25'), at('v26', 0.45), 1.35, 1.45, '50% 30%'],
  ['f26b', 'p_hod_swap.jpg', at('v26', 0.45), endOf('v26'), 1.9, 2.0, '50% 50%'],
  // Q6 reserves + running staff
  ['f28a', 'x_reserves.jpg', endOf('v27'), at('v28', 0.5), 1.0, 1.05, '50% 70%', 'card'],
  ['f28b', 'p_reserves_modal.jpg', at('v28', 0.5), endOf('v28'), 1.5, 1.58, '50% 40%'],
  ['f29', 'p_running_add.jpg', endOf('v28'), endOf('v29'), 1.6, 1.7, '50% 33%'],
  ['f30', 'p_running_add.jpg', endOf('v29'), endOf('v30'), 2.2, 2.3, '45% 41%'],
  ['f31', 'p_running_add.jpg', endOf('v30'), endOf('v31'), 2.0, 2.1, '45% 72%'],
  // Q7 who changed
  ['f33', 's16_audit.jpg', endOf('v32'), endOf('v33'), 1.35, 1.45, '52% 45%'],
  ['f34', 'd_swaps_rejected.jpg', endOf('v33'), endOf('v34'), 1.65, 1.75, '50% 6%'],
  ['f35', 's17_reports.jpg', endOf('v34'), endOf('v35'), 1.9, 2.05, '79% 55%'],
  // management: roles, then analytics
  ['f38a', 'p_login.jpg', endOf('v37'), at('v38', 0.34), 1.6, 1.7, '62% 50%'],
  ['f38b', 'p_hod.jpg', at('v38', 0.34), at('v38', 0.67), 1.3, 1.35, '50% 20%'],
  ['f38c', 'p_staff_swap.jpg', at('v38', 0.67), endOf('v38'), 1.3, 1.35, '50% 20%'],   // TODO: control + reports portals
  ['f39', 's01_home.jpg', endOf('v38'), endOf('v39'), 1.2, 1.3, '30% 40%'],
  ['f41', 'p_an_before.jpg', endOf('v40'), endOf('v41'), 1.15, 1.25, '55% 50%'],
  ['f42', 's05_analytics_after.jpg', endOf('v41'), endOf('v42'), 1.15, 1.25, '40% 58%'],
];
const imgBox = (file) => {
  const [w, h] = dims(path.join(P, 'assets', 'footage', file));
  const H = 1760 * h / w; return { h: r2(H), top: r2(H > 1000 ? 40 : (1080 - H) / 2) };
};
const img = ([id, file, s, e, , , , kind], z) => {
  const d = r2(e - s);
  if (kind === 'card') { const b = imgBox(file);
    return `      <div class="mv card" id="${id}" style="z-index:${z}"><div id="${id}p" class="clip paper" data-start="${s}" data-duration="${d}" data-track-index="${z % 2}"></div><img id="${id}i" class="clip" src="assets/footage/${file}" alt="" data-start="${s}" data-duration="${d}" data-track-index="${z % 2}" style="top:${b.top}px" /></div>`; }
  return `      <div class="mv" id="${id}" style="z-index:${z}"><img id="${id}i" class="clip" src="assets/footage/${file}" alt="" data-start="${s}" data-duration="${d}" data-track-index="${z % 2}" /></div>`;
};
const moves = shots.map(([id, , s, e, a, b, o, kind, y0, y1]) => {
  const d = r2(e - s);
  if (kind === 'card' && y0 !== undefined) return `      tl.fromTo("#${id} img", { yPercent: ${y0} }, { yPercent: ${y1}, duration: ${d}, ease: "sine.inOut" }, ${s});`;
  return `      tl.fromTo("#${id} img", { scale: ${a}, transformOrigin: "${o}" }, { scale: ${b}, duration: ${d}, ease: "sine.inOut" }, ${s});`;
}).join('\n');

const vo = ids.map((id) => `      <audio id="vo${id.slice(1)}" class="clip" src="assets/vo/${id}.wav" data-start="${S[id]}" data-duration="${D[id]}" data-track-index="10" data-volume="1"></audio>`).join('\n');

const FONTS = `
      @font-face { font-family: "Cairo"; font-weight: 700; src: url("assets/fonts/cairo-arabic-700.woff2") format("woff2"); unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF, U+200C-200E, U+0660-0669; }
      @font-face { font-family: "Cairo"; font-weight: 700; src: url("assets/fonts/cairo-latin-700.woff2") format("woff2"); unicode-range: U+0000-00FF, U+2010-2027, U+00D7, U+2190-2193, U+2264; }`;

const END_LOGO = S.v45 - 0.2;
const index = `<!doctype html>
<html lang="ar" data-resolution="landscape">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>${FONTS}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: #002147; }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden; background: #002147; }
      .mv { position: absolute; inset: 0; overflow: hidden; }
      .mv img { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; object-fit: cover; }
      .mv.card .paper { position: absolute; inset: 0; background: #EEF2F7; }
      .mv.card img { left: 80px; width: 1760px; height: auto; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1920" data-height="1080">
      <!-- real app footage (marketing/capture, names blurred at capture); claims: ../decision_pack/FACTS.md -->
${shots.map((s, i) => img(s, i + 1)).join('\n')}

      <div id="gfx" data-composition-id="gfx" data-composition-src="compositions/gfx.html" data-start="0" data-duration="${TOTAL}" data-track-index="2" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:40"></div>
      <div id="captions" data-composition-id="captions" data-composition-src="compositions/captions.html" data-start="0" data-duration="${r2(END_LOGO)}" data-track-index="4" data-track-kind="captions" data-width="1920" data-height="1080" style="z-index:50"></div>

      <!-- narrator: HeyGen "Fouad – Deep & Evocative" (dc4ee8e4f0bc4099ad5be2a8431ca556), tools/lines_ar.json; trimmed + loudnorm −16 LUFS -->
${vo}
      <!-- music: bed.wav, HeyGen audio library (reused from the TEAM EVALUATOR / Final Exam Maker promos); under the voice, lifted on the end card -->
      <audio id="music" class="clip" src="assets/music/bed.wav" data-start="0" data-duration="${TOTAL}" data-track-index="11" data-volume="1"
        data-automation='{"version":1,"lanes":[{"target":"volume","points":[{"t":0,"v":0},{"t":0.4,"v":1.3},{"t":0.9,"v":1},{"t":${r2(END_LOGO)},"v":1},{"t":${r2(endOf('v45') + 0.3)},"v":1.9},{"t":${r2(TOTAL - 2.2)},"v":1.9},{"t":${TOTAL},"v":0}]}]}'></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
${moves}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;

// ---- gfx (absolute times; host starts at 0)
const clip = (id, s, e, inner, cls = '', style = '') => `    <div id="${id}" class="clip ${cls}" data-start="${r2(s)}" data-duration="${r2(e - s)}"${style ? ` style="${style}"` : ''}>${inner}</div>`;
const chipT = COPY.chips.map((_, i) => r2(at('v04', 0.08) + i * (D.v04 * 0.8 / COPY.chips.length)));
const chipPos = [[1780, 170], [1180, 300], [1780, 430], [1180, 560], [1780, 690]];
const ptT = COPY.points.map((_, i) => r2(at('v08', 0.12) + i * (D.v08 * 0.28)));
const cardStart = (c) => endOf(ids[ids.indexOf(c) - 1]);
const QS = COPY.q.slice(0, 7);
const tickT = QS.map((_, i) => r2(at('v43', 0.25) + i * ((endOf('v44') - at('v43', 0.25) - 0.6) / QS.length)));

const gfx = `<template>
  <style>${FONTS}
    #root { position: absolute; inset: 0; font-family: "Cairo", sans-serif; direction: rtl; }
    .navy { position: absolute; inset: 0; background: #002147; }
    .lab { position: absolute; right: 120px; top: 110px; }
    .lab .in { background: #002147; color: #fff; border-right: 8px solid #FFB81C; padding: 10px 30px 16px 34px; font-size: 36px; font-weight: 700; white-space: nowrap; }
    #hook-t { position: absolute; right: 160px; top: 360px; color: #FFB81C; font-size: 210px; font-weight: 700; line-height: 1.1; }
    .chip { position: absolute; }
    .chip .in { background: #fff; color: #002147; border: 3px solid #002147; border-right: 10px solid #FFB81C; padding: 8px 26px 14px; font-size: 42px; font-weight: 700; white-space: nowrap; box-shadow: 0 10px 0 rgba(0,21,48,0.85); }
    #shade { position: absolute; inset: 0; background: #001530; opacity: 0; }
    #met { position: absolute; right: 120px; top: 110px; display: flex; flex-direction: row; gap: 0; }
    #met .m { background: #002147; color: #fff; padding: 14px 40px 22px; border-right: 8px solid #FFB81C; margin-left: 18px; }
    #met .m b { display: block; font-size: 96px; line-height: 1.05; color: #FFB81C; }
    #met .m span { font-size: 34px; }
    #turn-logo { position: absolute; left: 150px; top: 250px; width: 760px; height: auto; }
    #turn-a { position: absolute; right: 160px; top: 330px; color: #fff; font-size: 120px; font-weight: 700; line-height: 1.15; }
    #turn-rule { position: absolute; right: 160px; top: 520px; width: 520px; height: 8px; background: #FFB81C; }
    #turn-b { position: absolute; right: 160px; top: 560px; color: #FFE6A8; font-size: 64px; font-weight: 700; }
    .qn { position: absolute; right: 160px; top: 250px; color: #FFB81C; font-size: 150px; font-weight: 700; line-height: 1; }
    .qq { position: absolute; right: 160px; top: 450px; color: #fff; font-size: 120px; font-weight: 700; line-height: 1.2; white-space: nowrap; }
    .qr { position: absolute; right: 160px; top: 430px; width: 220px; height: 8px; background: #FFB81C; }
    .pt { position: absolute; right: 120px; }
    .pt .in { background: #002147; color: #fff; border-right: 8px solid #FFB81C; padding: 8px 30px 14px; font-size: 48px; font-weight: 700; white-space: nowrap; }
    #close-list { position: absolute; right: 160px; top: 95px; }
    .cl { position: relative; height: 122px; display: flex; flex-direction: row; align-items: center; gap: 36px; color: #fff; font-size: 62px; font-weight: 700; white-space: nowrap; }
    .cl b { width: 84px; height: 84px; border: 5px solid #FFB81C; display: inline-flex; align-items: center; justify-content: center; }
    .cl b i { width: 30px; height: 52px; border-right: 10px solid #FFB81C; border-bottom: 10px solid #FFB81C; transform: rotate(45deg) translate(-4px, -6px); display: block; }
    #end-logo { position: absolute; left: 50%; top: 220px; width: 1100px; margin-left: -550px; height: auto; }
  </style>
  <div id="root" data-composition-id="gfx" data-width="1920" data-height="1080" data-layout-allow-overlap>
    <!-- hook -->
${clip('hook', 0, endOf('v01'), '<div id="hook-t">' + COPY.hook + '</div>', 'navy')}
${clip('shade', endOf('v03'), endOf('v04'), '', '', '')}
${COPY.chips.map((c, i) => clip(`chip${i}`, chipT[i], endOf('v04'), `<div class="in">${c}</div>`, 'chip', `right:${1920 - chipPos[i][0]}px; top:${chipPos[i][1]}px`)).join('\n')}
${clip('met', at('v05', 0.05), endOf('v05'), COPY.metrics.map(([n, w]) => `<div class="m"><b>${n}</b><span>${w}</span></div>`).join(''))}
    <!-- turn -->
${clip('turn', endOf('v05'), endOf('v06'), `<img id="turn-logo" src="assets/brand/session-master-logo-white.png" alt="Session Master" /><div id="turn-a">${COPY.turnA}</div><div id="turn-rule"></div><div id="turn-b">${COPY.turnB}</div>`, 'navy')}
    <!-- question cards -->
${CARDS.map((c, i) => clip(`q${i + 1}`, cardStart(c), endOf(c), `<div class="qn">${COPY.q[i][0]}</div><div class="qr"></div><div class="qq">${COPY.q[i][1]}</div>`, 'navy')).join('\n')}
    <!-- points -->
${COPY.points.map((p, i) => clip(`pt${i}`, ptT[i], endOf('v08'), `<div class="in">${p}</div>`, 'pt', `top:${110 + i * 104}px`)).join('\n')}
    <!-- labels -->
${LABELS.map(([id, s, e, txt]) => clip(id, s, e, `<div class="in">${txt}</div>`, 'lab')).join('\n')}
    <!-- close: the five questions, each ticked -->
${clip('admin', endOf('v35'), endOf('v36'), `<div class="qn">${COPY.adminA}</div><div class="qr"></div><div class="qq">${COPY.adminB}</div>`, 'navy')}
${clip('close', endOf('v42'), endOf('v44'), `<div id="close-list">${QS.map(([, q], i) => `<div class="cl"><b id="tk${i}"><i></i></b>${q}</div>`).join('')}</div>`, 'navy')}
    <!-- end card: logo only -->
${clip('end', endOf('v44'), TOTAL, '<img id="end-logo" src="assets/brand/session-master-logo-white.png" alt="Session Master" />', 'navy')}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    const wipe = (sel, t, d = 0.5) => tl.fromTo(sel, { clipPath: "inset(0 0 0 100%)" }, { clipPath: "inset(0 0 0 0%)", duration: d, ease: "expo.out" }, t);
    tl.fromTo("#hook-t", { scale: 1.04, transformOrigin: "100% 50%" }, { scale: 1, duration: ${r2(endOf('v01'))}, ease: "sine.out" }, 0);
    tl.fromTo("#shade", { opacity: 0 }, { opacity: 0.55, duration: 0.8, ease: "power1.inOut" }, ${endOf('v03')});
    ${COPY.chips.map((_, i) => `tl.fromTo("#chip${i} .in", { y: -50, rotation: ${[-3, 2, -2, 3, -1][i]}, opacity: 0 }, { y: 0, rotation: ${[-1.5, 1, -1, 2, -0.5][i]}, opacity: 1, duration: 0.35, ease: "back.out(1.6)" }, ${chipT[i]});`).join('\n    ')}
    ${COPY.metrics.map((_, i) => `wipe("#met .m:nth-child(${i + 1})", ${r2(at('v05', 0.05) + i * 0.25)});`).join('\n    ')}
    wipe("#turn", ${endOf('v05')}, 0.35);
    tl.fromTo("#turn-logo", { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" }, ${r2(endOf('v05') + 0.3)});
    wipe("#turn-a", ${r2(endOf('v05') + 0.45)});
    tl.fromTo("#turn-rule", { scaleX: 0, transformOrigin: "100% 50%" }, { scaleX: 1, duration: 0.5, ease: "expo.out" }, ${r2(endOf('v05') + 0.7)});
    wipe("#turn-b", ${r2(at('v06', 0.55))});
    ${CARDS.map((c, i) => `wipe("#q${i + 1}", ${cardStart(c)}, 0.35); wipe("#q${i + 1} .qn", ${r2(cardStart(c) + 0.25)}); tl.fromTo("#q${i + 1} .qr", { scaleX: 0, transformOrigin: "100% 50%" }, { scaleX: 1, duration: 0.4, ease: "expo.out" }, ${r2(cardStart(c) + 0.35)}); wipe("#q${i + 1} .qq", ${r2(S[c])});`).join('\n    ')}
    ${COPY.points.map((_, i) => `wipe("#pt${i} .in", ${ptT[i]});`).join('\n    ')}
    ${LABELS.map(([id, s]) => `wipe("#${id} .in", ${r2(s + 0.1)});`).join('\n    ')}
    wipe("#admin", ${endOf('v35')}, 0.35); wipe("#admin .qn", ${r2(endOf('v35') + 0.25)}); wipe("#admin .qq", ${r2(S.v36 + D.v36 * 0.55)});
    wipe("#close", ${endOf('v42')}, 0.35);
    ${QS.map((_, i) => `tl.fromTo("#tk${i} i", { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, ${tickT[i]});`).join('\n    ')}
    tl.fromTo("#end", { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power1.inOut" }, ${endOf('v44')});
    tl.fromTo("#end-logo", { scale: 0.96, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.9, ease: "expo.out" }, ${r2(endOf('v44') + 0.2)});
    window.__timelines["gfx"] = tl;
  </script>
</template>
`;

// ---- captions: 2–4 words per group, timed by character share; not on the lines the screen already shows
const NOCAP = new Set(['v01', ...CARDS, 'v43']);
const groups = [];
for (const id of ids) {
  if (NOCAP.has(id)) continue;
  const words = lines[id].replace(/[ً-ْ]/g, '').split(/\s+/).filter(Boolean);
  const chunks = []; let cur = [];
  for (const w of words) { cur.push(w); if (cur.length >= 4 || (cur.length >= 2 && /[،,.:؛؟]$/.test(w))) { chunks.push(cur.join(' ')); cur = []; } }
  if (cur.length) chunks.push(cur.join(' '));
  const total = chunks.reduce((a, c) => a + c.length, 0); let tt = S[id] + 0.05;
  for (const c of chunks) { const d = (D[id] - 0.1) * c.length / total; groups.push([r2(tt), r2(d), c.replace(/[،,.:؛]$/, '')]); tt += d; }
}
const captions = `<template>
  <style>${FONTS}
    #root { position: absolute; inset: 0; font-family: "Cairo", sans-serif; }
    .cg { position: absolute; left: 0; right: 0; bottom: 90px; text-align: center; direction: rtl; }
    .cg span { display: inline-block; background: rgba(0,21,48,0.92); color: #fff; font-size: 44px; font-weight: 700; padding: 6px 26px 12px; }
  </style>
  <div id="root" data-composition-id="captions" data-width="1920" data-height="1080">
${groups.map(([s, d, c], i) => `    <div id="cap${i}" class="clip cg" data-start="${s}" data-duration="${d}"><span>${c}</span></div>`).join('\n')}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    window.__timelines["captions"] = tl;
  </script>
</template>
`;

fs.mkdirSync(path.join(P, 'compositions'), { recursive: true });
fs.writeFileSync(path.join(P, 'index.html'), index);
fs.writeFileSync(path.join(P, 'compositions', 'gfx.html'), gfx);
fs.writeFileSync(path.join(P, 'compositions', 'captions.html'), captions);
fs.writeFileSync(path.join(P, 'tools', 'timing.json'), JSON.stringify({ D, S, TOTAL }, null, 1));
console.log('TOTAL', TOTAL, 'cards', CARDS.map((c) => `${c}@${cardStart(c)}`).join(' '));
console.log('QA', ['v05', 'v10', 'v13', 'v17', 'v24', 'v26', 'v29', 'v38', 'v41', 'v44'].map((id) => `${id}=${at(id, 0.6)}`).join(' '));
