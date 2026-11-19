# SPEC: Session Master (supervision distribution), «لماذا أنا؟» — decision-maker film, Arabic MSA

GOAL:    A dean / vice-dean / control-committee head sees that every objection a colleague raises about
         supervision duties ("why me?") is answered by one published rule the system applies to everyone,
         with health, distance and rest respected and every change on record. Feeling: calm, governed, fair.
OUTPUT:  HyperFrames, 1920 × 1080, 30 fps → renders/whyme_promo_ar.mp4
TIME:    ≈ 160 s × 30 ≈ 4800 frames. The cut follows the voice-over: tools/build.mjs places every line from
         its real length (assets/vo/*.wav) and writes index.html + compositions/*.
LOOK:    Footage is the world: real app captured at 3840×2160 (marketing/capture, names blurred at capture).
         Palette = the app's own: navy #002147 / #001530, gold #FFB81C, white, paper #EEF2F7.
         Arabic: Cairo 700 (assets/fonts, OFL). Question cards: number 150 px gold, question 120 px white,
         right edge x = 1760. Screen labels: 36 px Cairo on a navy slab with an 8 px gold rule on the right
         (reading start), top-right at (right 120, top 110). Captions: 44 px white on navy 92 %, centred,
         bottom 90 px (inside 80 % title-safe). Section crops sit on paper, 1760 px wide, left 80.
OBJECTS: stills in assets/footage (see SHOTS); logo assets/brand/session-master-logo-white.png.
MOTION:  footage push 1.00→1.10 (or punch-ins to 1.4–2.4 on the region the voice names), sine.inOut over
         the shot. Slabs wipe in from the right by clip-path, 0.5 s expo.out. Question cards: navy wipe from
         the right 0.35 s power3.inOut, number then question 0.5 s expo.out. Hard cuts inside a chapter.
SHOTS:   (VO line → picture → label)
  Hook     v01 «لماذا أنا؟» full navy card from frame 0 · v02 s11 day cards push · v03 x_tiers (staff by
           student count) · v04 s03 staff table shaded, condition chips drop in (الأحد إجازة · مبنيا M و P
           فقط · انصراف مبكر · S ← M في ١٥ دقيقة · ٣ أيام أسبوعيًا) · v05 s01 home metrics punch-in
           (١٠٦ · ٥٦٦ · ١٣١) · v06 turn card: logo + «قاعدة واحدة · معلنة للجميع»
  Q1       v07 card ١ «لماذا دائمًا أنا؟» · v08 s03 SCORE/RESV/TOT punch, chips +٢ / +١ / +٠٫٢٥ · v09 s05
           analytics after-assign distribution · v10 x_fairness (ceiling = 3) · v11 s04 fairness report header
  Q2       v12 card ٢ «أنا مريض» · v13–v14 s08 health form → building grid, P checked · v15 s08 feeding-mother row
  Q3       v16 card ٣ «مبنيان في ربع ساعة؟» · v17 x_consecutive → No Cross-Campus Transit toggle · v18 s11 room
           cards (S 417 · M2.215) · v19 s02 week load curve
  Q4       v20 card ٤ «يوم راحتي» · v21 x_availability · v22 s12 staff days grid
  Q5       v23 card ٥ «من غيّر مراقبتي؟» · v24 s16 audit report · v25 s02 toolbar (Smart Swaps / Backups) →
           x_reserves · v26 s17 reports, staff schedule e-mail
  Close    v27–v28 navy card: the five questions, a gold tick lands on each · v29 + end: logo only, hold 3 s
BANNED:  dark void with small floating things; glow, bloom, lens flares, particles; glass cards; gradients;
         everything centred (except the logo end card); fade-and-slide-up; text moving while read; corner
         brackets / HUD decoration; three cards in a row; logo docked in a corner; labels repeating the
         voice word for word; invented UI; numbers not in FACTS.md; savings/time claims ("3–5 days",
         "10 seconds", "99.8 %"); developer credit or call to action on the end card; any readable staff name.
QA:      0.0 (hook readable), each question card, v05 metrics, v10 ceiling, v11 report (no "Exceeded" readable),
         v13/v14 health grid, v17 toggle, v24 audit, v27 ticks, last frame (logo).
VOICE:   Arabic MSA, HeyGen "Fouad – Deep & Evocative" (dc4ee8e4f0bc4099ad5be2a8431ca556),
         heygen-voice-1-turbo-free, boost 1.0, tools/lines_ar.json (diacritised); trimmed, loudnorm −16 LUFS.
CREDIT:  music assets/music/bed.wav — HeyGen audio library, reused from the TEAM EVALUATOR / Final Exam Maker
         promos (same owner); −27 LUFS bed under the voice, lifted on the end card. Cairo font: SIL OFL 1.1.
         Footage: the app itself, real Fall 2027 Midterm data, names/e-mails blurred at capture.
