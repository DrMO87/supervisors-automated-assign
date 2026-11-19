'use client';

/**
 * Settings explainer animations.
 *
 * Every illustration is a short looping "motion-graphics" storyboard built with
 * SVG SMIL keyframes (no runtime deps). Each loop is split into numbered beats;
 * the caption strip under the scene says what is happening in the current beat
 * and a progress bar shows where the loop is. Time values in keyframes are
 * fractions of the loop (0 → 1), like frames on a timeline.
 *
 * Loops pause when off-screen, and with prefers-reduced-motion they freeze on
 * the final (result) frame.
 */

import React, { useEffect, useId, useRef } from 'react';

// ────────────────────────────────────────────────────────────────────────────
// Palette
// ────────────────────────────────────────────────────────────────────────────
const INK = '#0F172A';
const MUTED = '#64748B';
const SLATE = '#94A3B8';
const LINE = '#E2E8F0';
const CARD = '#FFFFFF';
const BG = '#F8FAFC';
const NAVY = '#0B2A55';
const BLUE = '#2563EB';
const INDIGO = '#4F46E5';
const INDIGO_SOFT = '#E0E7FF';
const GOLD = '#F5A300';
const GOLD_SOFT = '#FFF4D6';
const GREEN = '#10B981';
const GREEN_DARK = '#047857';
const GREEN_SOFT = '#DCFCE7';
const RED = '#E11D48';
const RED_DARK = '#BE123C';
const RED_SOFT = '#FFE4E6';
const AMBER = '#F59E0B';
const AMBER_DARK = '#B45309';
const AMBER_SOFT = '#FEF3C7';
const ROAMER_COLORS = ['#F59E0B', '#4F46E5', '#10B981', '#E11D48', '#0EA5E9', '#8B5CF6'];

// ────────────────────────────────────────────────────────────────────────────
// Timeline helpers (keyframes are [fraction-of-loop, value])
// ────────────────────────────────────────────────────────────────────────────
type Frame = [number, string | number];
const EASE = '0.45 0 0.2 1';

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const r4 = (t: number) => Math.round(t * 10000) / 10000;

function norm(f: Frame[]): Frame[] {
  const a: Frame[] = f.map(([t, v]) => [r4(clamp01(t)), v] as Frame).sort((x, y) => x[0] - y[0]);
  if (a[0][0] > 0) a.unshift([0, a[0][1]]);
  if (a[a.length - 1][0] < 1) a.push([1, a[a.length - 1][1]]);
  return a;
}

function timing(k: Frame[], linear: boolean) {
  return {
    values: k.map((x) => x[1]).join(';'),
    keyTimes: k.map((x) => x[0]).join(';'),
    calcMode: linear ? 'linear' : 'spline',
    ...(linear ? {} : { keySplines: Array(k.length - 1).fill(EASE).join(';') }),
  };
}

/** Animate any attribute along keyframes. */
function an(T: number, attr: string, f: Frame[], linear = false) {
  return <animate attributeName={attr} dur={`${T}s`} repeatCount="indefinite" {...timing(norm(f), linear)} />;
}

/** Translate keyframes [t, x, y] (added to the element's own transform). */
function mv(T: number, f: [number, number, number][]) {
  const k = norm(f.map(([t, x, y]) => [t, `${x} ${y}`] as Frame));
  return (
    <animateTransform
      attributeName="transform"
      type="translate"
      additive="sum"
      dur={`${T}s`}
      repeatCount="indefinite"
      {...timing(k, false)}
    />
  );
}

/** Scale keyframes around the local origin. */
function sc(T: number, f: Frame[]) {
  return (
    <animateTransform
      attributeName="transform"
      type="scale"
      additive="sum"
      dur={`${T}s`}
      repeatCount="indefinite"
      {...timing(norm(f), false)}
    />
  );
}

/** Rotate keyframes, values are "angle cx cy". */
function rot(T: number, f: Frame[]) {
  return (
    <animateTransform
      attributeName="transform"
      type="rotate"
      additive="sum"
      dur={`${T}s`}
      repeatCount="indefinite"
      {...timing(norm(f), false)}
    />
  );
}

/** Move along a path; frames are [t, progress 0..1]. */
function along(T: number, path: string, f: [number, number][]) {
  const k = norm(f.map(([t, p]) => [t, p] as Frame));
  return (
    <animateMotion
      path={path}
      dur={`${T}s`}
      repeatCount="indefinite"
      keyPoints={k.map((x) => x[1]).join(';')}
      keyTimes={k.map((x) => x[0]).join(';')}
      calcMode="spline"
      keySplines={Array(k.length - 1).fill(EASE).join(';')}
    />
  );
}

/** Opacity window: fades in to be fully visible at `a`, fades out after `b`. */
function win(a: number, b: number, d = 0.025): Frame[] {
  const f: Frame[] = [];
  if (a <= 0) f.push([0, 1]);
  else f.push([0, 0], [Math.max(0.0001, a - d), 0], [a, 1]);
  if (b >= 1) f.push([1, 1]);
  else {
    f.push([b, 1], [Math.min(1, b + d), 0]);
    if (b + d < 1) f.push([1, 0]);
  }
  return f;
}

const show = (T: number, a: number, b: number, d?: number) => an(T, 'opacity', win(a, b, d));

/** Pop-in at (x, y): scales up with a small overshoot at `a`, fades out after `b`. */
function pop(T: number, x: number, y: number, a: number, b: number, children: React.ReactNode, key?: React.Key) {
  return (
    <g key={key} transform={`translate(${x} ${y})`}>
      <g opacity={0}>
        {show(T, a, b)}
        {sc(T, [
          [a - 0.035, 0.3],
          [a, 1.12],
          [a + 0.025, 1],
        ])}
        {children}
      </g>
    </g>
  );
}

/** Pause the SMIL clock off-screen; freeze on the result frame for reduced motion. */
function useSmil(ref: React.RefObject<SVGSVGElement | null>, T: number, freezeAt = 0.9) {
  useEffect(() => {
    const svg = ref.current;
    if (!svg || typeof svg.pauseAnimations !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      svg.pauseAnimations();
      svg.setCurrentTime(T * freezeAt);
      return;
    }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) svg.unpauseAnimations();
      else svg.pauseAnimations();
    });
    io.observe(svg);
    return () => io.disconnect();
  }, [ref, T, freezeAt]);
}

// ────────────────────────────────────────────────────────────────────────────
// Glyphs
// ────────────────────────────────────────────────────────────────────────────
function person(r: number, fill: string, label?: string, ring = '#FFFFFF') {
  return (
    <g>
      <circle r={r} fill={fill} stroke={ring} strokeWidth={2} />
      {label && (
        <text y={r * 0.36} textAnchor="middle" fontSize={label.length > 1 ? r * 0.78 : r * 0.95} fontWeight={800} fill="#FFFFFF">
          {label}
        </text>
      )}
    </g>
  );
}

function checkBadge(r = 7) {
  return (
    <g>
      <circle r={r} fill={GREEN} stroke="#FFFFFF" strokeWidth={1.5} />
      <path
        d={`M${-r * 0.45} 0 l${r * 0.32} ${r * 0.32} l${r * 0.6} ${-r * 0.62}`}
        stroke="#FFFFFF"
        strokeWidth={1.8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function crossBadge(r = 7) {
  return (
    <g>
      <circle r={r} fill={RED} stroke="#FFFFFF" strokeWidth={1.5} />
      <path d={`M${-r * 0.35} ${-r * 0.35} L${r * 0.35} ${r * 0.35} M${r * 0.35} ${-r * 0.35} L${-r * 0.35} ${r * 0.35}`} stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" />
    </g>
  );
}

/** Padlock centred on (0,0). Optional unlock animation at `openAt`. */
function lockGlyph(color: string, opts?: { T: number; openAt: number; openColor: string; closeAt?: number }) {
  const close = opts?.closeAt ?? 0.97;
  return (
    <g>
      <g>
        {opts &&
          mv(opts.T, [
            [opts.openAt - 0.03, 0, 0],
            [opts.openAt, 0, -4.5],
            [close, 0, -4.5],
            [Math.min(1, close + 0.02), 0, 0],
          ])}
        <path d="M-5 -2 V-6 a5 5 0 0 1 10 0 V-2" fill="none" stroke={color} strokeWidth={2.3} strokeLinecap="round">
          {opts &&
            an(
              opts.T,
              'stroke',
              [
                [opts.openAt - 0.03, color],
                [opts.openAt, opts.openColor],
                [close, opts.openColor],
                [Math.min(1, close + 0.02), color],
              ],
              true,
            )}
        </path>
      </g>
      <rect x={-7.5} y={-2} width={15} height={12} rx={2.5} fill={color}>
        {opts &&
          an(
            opts.T,
            'fill',
            [
              [opts.openAt - 0.03, color],
              [opts.openAt, opts.openColor],
              [close, opts.openColor],
              [Math.min(1, close + 0.02), color],
            ],
            true,
          )}
      </rect>
      <circle cy={4} r={1.6} fill="#FFFFFF" />
    </g>
  );
}

function shieldGlyph(color: string, s = 1) {
  return (
    <g transform={`scale(${s})`}>
      <path d="M0 -10 L8 -6.5 V0.5 C8 6 0 10 0 10 C0 10 -8 6 -8 0.5 V-6.5 Z" fill={color} />
      <path d="M-3.5 0 H3.5" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
    </g>
  );
}

function pill(text: string, fill: string, color: string, w: number, h = 16, fs = 8.5) {
  return (
    <g>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill={fill} />
      <text y={fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight={800} fill={color}>
        {text}
      </text>
    </g>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Stage: scene + numbered caption beats + loop progress bar
// ────────────────────────────────────────────────────────────────────────────
interface Beat {
  at: number;
  text: string;
}

interface StageProps {
  w: number;
  h: number;
  T: number;
  beats: Beat[];
  accent?: string;
  active?: boolean;
  label: string;
  children: React.ReactNode;
}

function Stage({ w, h, T, beats, accent = BLUE, active = true, label, children }: StageProps) {
  const ref = useRef<SVGSVGElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  useSmil(ref, T);
  const small = w <= 400;
  const FH = small ? 42 : 46;
  const fs = small ? 10.5 : 12.5;
  const barW = w - 28;

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${w} ${h + FH}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label={`${label}. ${beats.map((b, i) => `${i + 1}: ${b.text}`).join('. ')}`}
      style={{
        fontFamily: 'inherit',
        filter: active ? 'none' : 'saturate(0.55)',
        opacity: active ? 1 : 0.92,
        transition: 'filter .3s, opacity .3s',
      }}
    >
      <defs>
        <pattern id={`dots-${uid}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="1" fill="#CBD5E1" opacity="0.55" />
        </pattern>
      </defs>
      <rect width={w} height={h + FH} fill={BG} />
      <rect width={w} height={h} fill={`url(#dots-${uid})`} />

      {children}

      {/* Caption strip */}
      <rect y={h} width={w} height={FH} fill={CARD} />
      <line x1={0} x2={w} y1={h} y2={h} stroke={LINE} />
      {beats.map((b, i) => {
        const end = i < beats.length - 1 ? beats[i + 1].at : 1;
        return (
          <g key={i} opacity={0}>
            {an(T, 'opacity', win(b.at <= 0 ? 0 : b.at + 0.012, end >= 1 ? 1 : end - 0.012, 0.012))}
            {mv(T, [
              [b.at, 0, 4],
              [b.at + 0.03, 0, 0],
            ])}
            <circle cx={22} cy={h + (small ? 17 : 19)} r={small ? 8.5 : 10} fill={accent} />
            <text x={22} y={h + (small ? 20.5 : 23)} textAnchor="middle" fontSize={small ? 10 : 11.5} fontWeight={800} fill="#FFFFFF">
              {i + 1}
            </text>
            <text x={small ? 37 : 40} y={h + (small ? 21 : 23.5)} fontSize={fs} fontWeight={700} fill={INK}>
              {b.text}
            </text>
          </g>
        );
      })}
      {/* Timeline scrubber */}
      <rect x={14} y={h + FH - 9} width={barW} height={3} rx={1.5} fill={LINE} />
      <rect x={14} y={h + FH - 9} width={0} height={3} rx={1.5} fill={accent}>
        {an(T, 'width', [
          [0, 0],
          [1, barW],
        ], true)}
      </rect>
      {beats.map((b, i) => (
        <circle key={i} cx={14 + b.at * barW} cy={h + FH - 7.5} r={2.6} fill={CARD} stroke={accent} strokeWidth={1.4} />
      ))}
    </svg>
  );
}

/** Rounded container used for the wide, full-section illustrations. */
function Panel({ children }: { children: React.ReactNode }) {
  return <div className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">{children}</div>;
}

// ============================================================================
// 1. INTERACTIVE CLASSROOM (staffing ratios simulator)
// ============================================================================
interface ClassroomBlueprintSvgProps {
  studentCount: number;
  headSupervisors: number;
  invigilators: number;
  tierName?: string;
}

const SEAT_BLOCKS = [64, 300, 536];
const SEAT_DX = 42;
const AISLES = [266, 502, 37, 727];

export function ClassroomBlueprintSvg({ studentCount, headSupervisors, invigilators, tierName }: ClassroomBlueprintSvgProps) {
  const ref = useRef<SVGSVGElement>(null);
  useSmil(ref, 9, 0.3);
  const n = Math.max(0, Math.min(120, studentCount));
  const seats = Array.from({ length: 120 }, (_, i) => {
    const row = Math.floor(i / 12);
    const col = i % 12;
    const block = Math.floor(col / 4);
    return { x: SEAT_BLOCKS[block] + (col % 4) * SEAT_DX + 17, y: 116 + row * 22 };
  });
  const lastRowY = n > 0 ? seats[n - 1].y : 116;
  const patrolEnd = Math.max(160, lastRowY);
  const heads = Math.max(0, headSupervisors);
  const invs = Math.max(0, invigilators);
  const headX = (i: number) => 380 + (i - (heads - 1) / 2) * 64;

  return (
    <Panel>
      <svg
        ref={ref}
        viewBox="0 0 760 380"
        className="w-full h-auto block select-none"
        role="img"
        aria-label={`Exam room with ${n} students, ${heads} head supervisor(s) at the front and ${invs} invigilator(s) patrolling the aisles.`}
        style={{ fontFamily: 'inherit' }}
      >
        <style>{`
          @keyframes smSeatIn { from { opacity: 0; transform: translateY(-6px) scale(.5); } to { opacity: 1; transform: none; } }
          .sm-seat { animation: smSeatIn .38s cubic-bezier(.2,.9,.25,1.2) both; transform-box: fill-box; transform-origin: center; }
          @media (prefers-reduced-motion: reduce) { .sm-seat { animation: none; } }
        `}</style>
        <rect width="760" height="380" fill={BG} />
        <rect x="10" y="10" width="740" height="360" rx="18" fill={CARD} stroke={LINE} strokeWidth="1.5" />

        {/* Front board */}
        <rect x="250" y="22" width="260" height="14" rx="7" fill={NAVY} />
        <text x="380" y="32.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#FFFFFF" letterSpacing="2">
          FRONT OF ROOM
        </text>

        {/* Aisles */}
        {AISLES.map((x) => (
          <line key={x} x1={x} x2={x} y1={104} y2={330} stroke="#CBD5E1" strokeDasharray="3 5" />
        ))}

        {/* Empty capacity (faint) */}
        {seats.map((s, i) => (
          <rect key={`e${i}`} x={s.x - 14} y={s.y - 7} width={28} height={14} rx={4} fill="none" stroke="#E2E8F0" />
        ))}

        {/* Occupied seats — new ones pop in when the slider moves */}
        {seats.slice(0, n).map((s, i) => (
          <g key={`s${i}`} className="sm-seat" style={{ animationDelay: `${(i % 12) * 18}ms` }}>
            <rect x={s.x - 14} y={s.y - 7} width={28} height={14} rx={4} fill={INDIGO_SOFT} stroke="#C7D2FE" />
            <circle cx={s.x} cy={s.y} r={4.2} fill={INDIGO} />
          </g>
        ))}

        {/* Head supervisors at the front, scanning the room */}
        {Array.from({ length: heads }).map((_, i) => (
          <g key={`h${i}`} transform={`translate(${headX(i)} 66)`}>
            <circle r={14} fill="none" stroke={GOLD} strokeWidth={2}>
              <animate attributeName="r" values="14;30" dur="2.4s" begin={`${-i * 0.6}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.7;0" dur="2.4s" begin={`${-i * 0.6}s`} repeatCount="indefinite" />
            </circle>
            {person(14, NAVY, 'H', GOLD)}
          </g>
        ))}
        <text x="380" y="96" textAnchor="middle" fontSize="10.5" fontWeight="800" fill={MUTED}>
          {heads} head supervisor{heads === 1 ? '' : 's'} at the front
        </text>

        {/* Invigilators patrolling aisles */}
        {Array.from({ length: invs }).map((_, k) => {
          const x = AISLES[k % 4] + (Math.floor(k / 4) % 2 === 0 ? 0 : 14) * (k % 2 === 0 ? 1 : -1);
          const dur = 8 + (k % 3) * 1.3;
          return (
            <g key={`i${k}`}>
              <animateMotion path={`M${x} 112 L${x} ${patrolEnd} L${x} 112`} dur={`${dur}s`} begin={`${-k * 2.1}s`} repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keyPoints="0;0.5;1" keySplines={`${EASE};${EASE}`} />
              <circle r={22} fill={GOLD} opacity={0.14} />
              {person(12, GOLD, 'I')}
            </g>
          );
        })}

        {/* Summary */}
        <g transform="translate(380 352)">
          <rect x={-250} y={-13} width={500} height={26} rx={13} fill={NAVY} />
          <text y={4.5} textAnchor="middle" fontSize="12" fontWeight="800" fill="#FFFFFF">
            {n} students → {heads} head supervisor{heads === 1 ? '' : 's'} + {invs} invigilator{invs === 1 ? '' : 's'}
            {tierName ? `  ·  ${tierName}` : ''}
          </text>
        </g>
      </svg>
    </Panel>
  );
}

// ============================================================================
// 2. AVAILABILITY POLICIES
// ============================================================================

/** Strict off-days: the engine tries Sara's off-day and leave day and bounces. */
export function StrictOffDaysSvg({ active = false }: { active?: boolean }) {
  const T = 9;
  const days = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU'];
  const x0 = (i: number) => 14 + i * 59;
  const cx = (i: number) => x0(i) + 27.5;
  const exam = [true, false, false, true, true, true];
  const OFF = 3;
  const LEAVE = 5;
  const xa = cx(OFF);
  const xb = cx(LEAVE);
  const top = 22;
  const dip = 100;

  return (
    <Stage
      w={380}
      h={170}
      T={T}
      active={active}
      accent={BLUE}
      label="Strict off-days"
      beats={[
        { at: 0, text: 'Sara: Tue = weekly off-day, Thu = approved leave' },
        { at: 0.31, text: 'Engine tries Tue & Thu → blocked both times' },
        { at: 0.64, text: 'She only gets exams on her available days' },
      ]}
    >
      {days.map((d, i) => {
        const isOff = i === OFF;
        const isLeave = i === LEAVE;
        const fill = isOff ? AMBER_SOFT : isLeave ? RED_SOFT : CARD;
        const stroke = isOff ? AMBER : isLeave ? RED : LINE;
        const flashAt = isOff ? 0.37 : 0.555;
        return (
          <g key={d}>
            <rect x={x0(i)} y={42} width={55} height={122} rx={10} fill={fill} stroke={stroke} strokeWidth={1.4} />
            <text x={cx(i)} y={58} textAnchor="middle" fontSize={10.5} fontWeight={800} fill={INK}>
              {d}
            </text>
            {(isOff || isLeave) && (
              <text x={cx(i)} y={69} textAnchor="middle" fontSize={7.5} fontWeight={800} fill={isOff ? AMBER_DARK : RED_DARK}>
                {isOff ? 'OFF-DAY' : 'LEAVE'}
              </text>
            )}
            {exam[i] ? (
              pop(T, cx(i), 84, 0.05 + i * 0.025, 0.97, pill('EXAM', INDIGO_SOFT, INDIGO, 40))
            ) : (
              <text x={cx(i)} y={88} textAnchor="middle" fontSize={8.5} fontWeight={600} fill={SLATE}>
                no exam
              </text>
            )}
            {isOff && <g transform={`translate(${cx(i)} 116)`}>{lockGlyph(AMBER_DARK)}</g>}
            {isLeave && <g transform={`translate(${cx(i)} 116)`}>{shieldGlyph(RED)}</g>}
            {(isOff || isLeave) && (
              <rect x={x0(i)} y={42} width={55} height={122} rx={10} fill={RED} opacity={0}>
                {an(T, 'opacity', [
                  [flashAt - 0.015, 0],
                  [flashAt, 0.35],
                  [flashAt + 0.06, 0],
                ])}
              </rect>
            )}
          </g>
        );
      })}

      {/* Sara's final assignments */}
      {[0, 4].map((i, k) =>
        pop(
          T,
          cx(i),
          124,
          0.67 + k * 0.03,
          0.965,
          <>
            {person(13, GOLD, 'S')}
            <g transform="translate(11 -10)">{checkBadge(6)}</g>
          </>,
          `s${i}`,
        ),
      )}
      {/* A colleague covers the protected days */}
      {[OFF, LEAVE].map((i, k) => pop(T, cx(i), 147, 0.74 + k * 0.03, 0.965, person(9, NAVY, 'O'), `o${i}`))}

      {/* The engine trying to place Sara */}
      <g opacity={0}>
        {show(T, 0.04, 0.63)}
        {mv(T, [
          [0.04, 34, top],
          [0.3, 34, top],
          [0.33, xa, top],
          [0.37, xa, dip],
          [0.385, xa - 4, dip],
          [0.4, xa + 4, dip],
          [0.415, xa - 3, dip],
          [0.43, xa, dip],
          [0.46, xa, top],
          [0.5, xb, top],
          [0.535, xb, dip],
          [0.55, xb - 4, dip],
          [0.565, xb + 4, dip],
          [0.58, xb - 3, dip],
          [0.59, xb, dip],
          [0.62, xb, top],
        ])}
        {person(11, GOLD, 'S')}
        <text x={16} y={4} fontSize={10} fontWeight={800} fill={INK}>
          {show(T, 0.04, 0.29)}
          Sara
        </text>
      </g>
    </Stage>
  );
}

/** Flexible: off-days unlock, but active days stop at the weekly cap. */
export function FlexibleCapDaysSvg({ active = false, customDays = 5 }: { active?: boolean; customDays?: number }) {
  const T = 10;
  const N = Math.max(1, Math.min(7, customDays));
  const days = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI'];
  const offDays = [3, 6];
  const x0 = (i: number) => 12 + i * 51;
  const cx = (i: number) => x0(i) + 23.5;
  const step = 0.3 / N;
  const fillAt = (k: number) => 0.58 + k * step;
  const stopAt = fillAt(N);

  return (
    <Stage
      w={380}
      h={170}
      T={T}
      active={active}
      accent={AMBER}
      label="Flexible availability with a weekly cap"
      beats={[
        { at: 0, text: "Normally Tue & Fri are Sara's off-days" },
        { at: 0.31, text: 'Flexible mode unlocks them for exam coverage' },
        { at: 0.54, text: `…but caps her at ${N} active day${N > 1 ? 's' : ''} per week` },
      ]}
    >
      <text x={14} y={27} fontSize={10} fontWeight={800} fill={MUTED}>
        ACTIVE DAYS THIS WEEK
      </text>
      {Array.from({ length: N + 1 }).map((_, k) => {
        const a = k === 0 ? 0 : fillAt(k - 1) + 0.01;
        const b = k === N ? 0.965 : fillAt(k) + 0.01;
        return (
          <text key={k} x={366} y={28} textAnchor="end" fontSize={13} fontWeight={900} fill={k === N ? RED : AMBER_DARK} opacity={0}>
            {an(T, 'opacity', win(a, b, 0.008))}
            {k} / {N}
          </text>
        );
      })}

      {days.map((d, i) => {
        const isOff = offDays.includes(i);
        return (
          <g key={d}>
            <rect x={x0(i)} y={40} width={47} height={124} rx={9} fill={isOff ? AMBER_SOFT : CARD} stroke={isOff ? AMBER : LINE} strokeWidth={1.3} />
            {isOff && (
              <rect x={x0(i)} y={40} width={47} height={124} rx={9} fill="none" stroke={AMBER} strokeWidth={2} strokeDasharray="5 4" opacity={0}>
                {show(T, 0.37, 0.965)}
              </rect>
            )}
            <text x={cx(i)} y={56} textAnchor="middle" fontSize={10} fontWeight={800} fill={INK}>
              {d}
            </text>
            {isOff && (
              <g transform={`translate(${cx(i)} 82)`}>
                {lockGlyph(AMBER_DARK, { T, openAt: 0.38 + (i === 6 ? 0.03 : 0), openColor: AMBER })}
              </g>
            )}
          </g>
        );
      })}

      {/* Days fill one by one until the cap */}
      {days.slice(0, N).map((_, k) =>
        pop(
          T,
          cx(k),
          124,
          fillAt(k),
          0.965,
          <>
            <rect x={-17} y={-16} width={34} height={32} rx={7} fill={GOLD} />
            <text y={-2} textAnchor="middle" fontSize={8} fontWeight={800} fill={NAVY}>
              DAY
            </text>
            <text y={10} textAnchor="middle" fontSize={11} fontWeight={900} fill={NAVY}>
              {k + 1}
            </text>
          </>,
          `f${k}`,
        ),
      )}
      {/* Cap reached */}
      {N < 7 && (
        <>
          <rect x={x0(N) - 2} y={38} width={4} height={128} rx={2} fill={RED} opacity={0}>
            {show(T, stopAt, 0.965)}
          </rect>
          {days.slice(N).map((_, j) =>
            pop(
              T,
              cx(N + j),
              124,
              stopAt + 0.02 + j * 0.015,
              0.965,
              <>
                <rect x={-17} y={-16} width={34} height={32} rx={7} fill="#F1F5F9" stroke={SLATE} strokeDasharray="3 3" />
                <text y={4} textAnchor="middle" fontSize={8.5} fontWeight={800} fill={MUTED}>
                  REST
                </text>
              </>,
              `r${j}`,
            ),
          )}
        </>
      )}
    </Stage>
  );
}

/** Smart dates: an explicit leave date beats the generic weekly off-day rule. */
export function SmartDatesPrioritySvg({ active = false }: { active?: boolean }) {
  const T = 10;
  const cw = 30;
  const gx = 146;
  const cellX = (c: number) => gx + c * 32;
  const rowY = [44, 78, 112];
  const letters = ['S', 'S', 'M', 'T', 'W', 'T', 'F'];
  const LEAVE_ROW = 1;
  const LEAVE_COL = 5; // the 20th

  return (
    <Stage
      w={380}
      h={170}
      T={T}
      active={active}
      accent={INDIGO}
      label="Smart dates priority"
      beats={[
        { at: 0, text: "Sara's weekly rule: every Tuesday off" },
        { at: 0.33, text: 'She also logs one exact leave date: the 20th' },
        { at: 0.62, text: 'Tuesdays open for exams; only the 20th is blocked' },
      ]}
    >
      {/* Weekly rule card */}
      <rect x={12} y={30} width={122} height={58} rx={10} fill={CARD} stroke={AMBER} strokeWidth={1.4} />
      <text x={22} y={46} fontSize={8} fontWeight={800} fill={MUTED} letterSpacing={0.6}>
        WEEKLY RULE
      </text>
      <text x={22} y={63} fontSize={12} fontWeight={900} fill={INK}>
        Every Tuesday
      </text>
      <line x1={20} x2={124} y1={59} y2={59} stroke={RED} strokeWidth={2.2} strokeDasharray="110" strokeDashoffset={110}>
        {an(T, 'stroke-dashoffset', [
          [0.62, 110],
          [0.67, 0],
          [0.965, 0],
          [0.99, 110],
        ])}
      </line>
      <g transform="translate(40 77)">
        <g>
          {show(T, 0, 0.64)}
          {pill('OFF', AMBER_SOFT, AMBER_DARK, 34, 14, 8)}
        </g>
      </g>
      <text x={22} y={80} fontSize={8.5} fontWeight={800} fill={GREEN_DARK} opacity={0}>
        {show(T, 0.68, 0.965)}
        yields to exams
      </text>

      {/* Exact leave card */}
      <g opacity={0}>
        {show(T, 0.35, 0.965)}
        {mv(T, [
          [0.33, -10, 0],
          [0.37, 0, 0],
        ])}
        <rect x={12} y={96} width={122} height={56} rx={10} fill={RED_SOFT} stroke={RED} strokeWidth={1.4} />
        <text x={22} y={112} fontSize={8} fontWeight={800} fill={RED_DARK} letterSpacing={0.6}>
          EXACT LEAVE
        </text>
        <text x={22} y={132} fontSize={14} fontWeight={900} fill={RED_DARK}>
          20 June
        </text>
        <g transform="translate(114 126)">{lockGlyph(RED)}</g>
      </g>

      {/* Calendar */}
      {letters.map((l, c) => (
        <text key={c} x={cellX(c) + cw / 2} y={37} textAnchor="middle" fontSize={8.5} fontWeight={800} fill={c === 3 ? AMBER_DARK : MUTED}>
          {l}
        </text>
      ))}
      {rowY.map((y, r) =>
        letters.map((_, c) => {
          const date = 8 + r * 7 + c;
          const isTue = c === 3;
          const isLeave = r === LEAVE_ROW && c === LEAVE_COL;
          const x = cellX(c);
          return (
            <g key={`${r}-${c}`}>
              <rect x={x} y={y} width={cw} height={30} rx={6} fill={CARD} stroke={LINE} />
              {isTue && (
                <rect x={x} y={y} width={cw} height={30} rx={6} fill={AMBER_SOFT} stroke={AMBER}>
                  {show(T, 0, 0.62 + r * 0.02)}
                </rect>
              )}
              {isLeave && (
                <rect x={x} y={y} width={cw} height={30} rx={6} fill={RED_SOFT} stroke={RED} strokeWidth={1.5} opacity={0}>
                  {show(T, 0.4, 0.965)}
                </rect>
              )}
              <text x={x + 4} y={y + 11} fontSize={8.5} fontWeight={800} fill={isLeave ? RED_DARK : INK}>
                {date}
              </text>
              {c !== 6 && !isLeave && <circle cx={x + cw - 7} cy={y + 22} r={2.6} fill={INDIGO} opacity={0.55} />}
              {isTue && pop(T, x + cw / 2 + 2, y + 21, 0.68 + r * 0.03, 0.965, checkBadge(5.5), `c${r}`)}
            </g>
          );
        }),
      )}
      {/* Pin drop on the 20th */}
      <g opacity={0}>
        {show(T, 0.36, 0.965)}
        {mv(T, [
          [0.34, cellX(LEAVE_COL) + cw / 2, rowY[LEAVE_ROW] - 26],
          [0.4, cellX(LEAVE_COL) + cw / 2, rowY[LEAVE_ROW] + 14],
        ])}
        <path d="M0 6 C-6 -1 -7 -4 -7 -7 a7 7 0 0 1 14 0 c0 3 -1 6 -7 13 Z" fill={RED} stroke="#FFFFFF" strokeWidth={1.5} />
        <circle cy={-7} r={2.6} fill="#FFFFFF" />
      </g>
    </Stage>
  );
}

// ============================================================================
// 3. CONSECUTIVE SHIFTS (Period 1 → Period 2 on the same day)
// ============================================================================
const C_P1 = 183;
const C_P2 = 318;
const C_SEAT = 112;
const C_GATE = 252;
const POOL = { S: [30, 76], O: [30, 112], M: [30, 148] } as const;

function ConsecutiveScene({ T, children }: { T: number; children: React.ReactNode }) {
  return (
    <>
      <rect x={12} y={36} width={102} height={136} rx={10} fill={CARD} stroke={LINE} />
      <text x={22} y={53} fontSize={8.5} fontWeight={800} fill={MUTED} letterSpacing={0.6}>
        FREE STAFF
      </text>
      {[
        { k: 'O' as const, name: 'Omar' },
        { k: 'M' as const, name: 'Mona' },
      ].map(({ k, name }) => (
        <text key={k} x={POOL[k][0] + 18} y={POOL[k][1] + 4} fontSize={10} fontWeight={700} fill={INK}>
          {name}
        </text>
      ))}
      <text x={POOL.S[0] + 18} y={POOL.S[1] + 4} fontSize={10} fontWeight={800} fill={INK}>
        Sara
      </text>
      <g transform={`translate(${POOL.M[0]} ${POOL.M[1]})`}>{person(10, NAVY, 'M')}</g>

      {[
        { x: 128, cx: C_P1, t: 'PERIOD 1', s: '09:00' },
        { x: 264, cx: C_P2, t: 'PERIOD 2', s: '12:30' },
      ].map((p) => (
        <g key={p.t}>
          <rect x={p.x} y={36} width={110} height={136} rx={10} fill={CARD} stroke={LINE} />
          <rect x={p.x} y={36} width={110} height={26} rx={10} fill={NAVY} />
          <rect x={p.x} y={52} width={110} height={10} fill={NAVY} />
          <text x={p.cx} y={53} textAnchor="middle" fontSize={9.5} fontWeight={800} fill="#FFFFFF">
            {p.t} · {p.s}
          </text>
          <circle cx={p.cx} cy={C_SEAT} r={17} fill="none" stroke="#CBD5E1" strokeWidth={1.5} strokeDasharray="4 3" />
          <text x={p.cx} y={150} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={SLATE}>
            exam room seat
          </text>
        </g>
      ))}
      {/* Sara takes Period 1 */}
      <g opacity={0}>
        {show(T, 0.03, 0.96)}
        {mv(T, [
          [0.05, POOL.S[0], POOL.S[1]],
          [0.16, C_P1, C_SEAT],
        ])}
        {person(13, GOLD, 'S')}
      </g>
      {children}
    </>
  );
}

/** Pool colleagues greyed as "busy" for the shortage scenario. */
function busyOverlay(T: number, at: number) {
  return (
    <g opacity={0}>
      {show(T, at, 0.965)}
      <text x={14} y={24} fontSize={9.5} fontWeight={800} fill={RED_DARK}>
        What if everyone else is busy?
      </text>
      {(['O', 'M'] as const).map((k) => (
        <g key={k} transform={`translate(${POOL[k][0]} ${POOL[k][1]})`}>
          <circle r={11} fill="#CBD5E1" stroke="#FFFFFF" strokeWidth={2} />
          <g transform="translate(66 0)">{pill('busy', RED_SOFT, RED_DARK, 30, 13, 8)}</g>
        </g>
      ))}
    </g>
  );
}

function omarToP2(T: number, a: number, b: number, out: number) {
  return (
    <>
      <g transform={`translate(${POOL.O[0]} ${POOL.O[1]})`}>
        {show(T, 0, a)}
        {person(10, NAVY, 'O')}
      </g>
      <g opacity={0}>
        {show(T, a, out)}
        {mv(T, [
          [a, POOL.O[0], POOL.O[1]],
          [b, C_P2, C_SEAT],
        ])}
        {person(13, NAVY, 'O')}
      </g>
    </>
  );
}

/** Avoid (soft): Period 2 goes to a rested colleague, Sara only in a shortage. */
export function ConsecutiveAvoidSvg({ active = false }: { active?: boolean }) {
  const T = 10;
  return (
    <Stage
      w={380}
      h={180}
      T={T}
      active={active}
      accent={INDIGO}
      label="Avoid consecutive shifts (soft)"
      beats={[
        { at: 0, text: 'Sara takes Period 1' },
        { at: 0.3, text: 'Period 2 goes to a rested colleague (Omar)' },
        { at: 0.62, text: 'Only if nobody else is free does Sara cover P2' },
      ]}
    >
      <ConsecutiveScene T={T}>
        {/* Sara considered but penalised */}
        <g opacity={0}>
          {an(T, 'opacity', [
            [0.3, 0],
            [0.33, 0.55],
            [0.42, 0.55],
            [0.46, 0],
          ])}
          {mv(T, [
            [0.31, C_P1, C_SEAT],
            [0.38, C_GATE, C_SEAT - 30],
            [0.45, C_P1, C_SEAT],
          ])}
          <circle r={13} fill="none" stroke={GOLD} strokeWidth={2} strokeDasharray="3 3" />
          <g transform="translate(0 -22)">{pill('needs rest', AMBER_SOFT, AMBER_DARK, 54, 13, 7.5)}</g>
        </g>
        {omarToP2(T, 0.44, 0.54, 0.63)}
        {busyOverlay(T, 0.64)}
        {/* Shortage: Sara covers P2 as an exception */}
        <g opacity={0}>
          {show(T, 0.72, 0.96)}
          {mv(T, [
            [0.72, C_P1, C_SEAT],
            [0.82, C_P2, C_SEAT],
          ])}
          {person(13, GOLD, 'S')}
        </g>
        {pop(T, C_P2, C_SEAT + 26, 0.84, 0.96, pill('only if needed', AMBER_SOFT, AMBER_DARK, 70, 14, 8))}
      </ConsecutiveScene>
    </Stage>
  );
}

/** Strict: a hard gate between the periods — never crossed. */
export function ConsecutiveStrictSvg({ active = false }: { active?: boolean }) {
  const T = 10;
  return (
    <Stage
      w={380}
      h={180}
      T={T}
      active={active}
      accent={RED}
      label="Strictly prevent consecutive shifts"
      beats={[
        { at: 0, text: 'Sara takes Period 1' },
        { at: 0.3, text: 'Period 2 is locked for her — no exceptions' },
        { at: 0.62, text: 'Even in a shortage the lock holds; she rests' },
      ]}
    >
      <ConsecutiveScene T={T}>
        {/* Gate */}
        <g>
          <rect x={C_GATE - 4} y={80} width={8} height={66} rx={4} fill={RED}>
            {an(T, 'opacity', [
              [0.35, 0.85],
              [0.37, 1],
              [0.43, 0.85],
              [0.8, 0.85],
              [0.82, 1],
              [0.86, 0.85],
            ])}
          </rect>
          <rect x={C_GATE - 10} y={74} width={20} height={78} rx={8} fill={RED} opacity={0}>
            {an(T, 'opacity', [
              [0.355, 0],
              [0.37, 0.25],
              [0.44, 0],
            ])}
          </rect>
          <g transform={`translate(${C_GATE} 70)`}>{lockGlyph(RED_DARK)}</g>
        </g>
        {/* Sara bounces off the gate */}
        <g opacity={0}>
          {show(T, 0.3, 0.47)}
          {mv(T, [
            [0.3, C_P1, C_SEAT],
            [0.36, C_GATE - 18, C_SEAT],
            [0.375, C_GATE - 24, C_SEAT],
            [0.39, C_GATE - 18, C_SEAT],
            [0.405, C_GATE - 22, C_SEAT],
            [0.46, C_P1, C_SEAT],
          ])}
          <circle r={13} fill="none" stroke={GOLD} strokeWidth={2} strokeDasharray="3 3" />
        </g>
        {pop(T, C_GATE, 160, 0.37, 0.5, crossBadge(7))}
        {omarToP2(T, 0.46, 0.56, 0.63)}
        {busyOverlay(T, 0.64)}
        {/* P2 left for manual cover, Sara rests */}
        {pop(
          T,
          C_P2,
          C_SEAT,
          0.72,
          0.96,
          <>
            <circle r={17} fill={RED_SOFT} stroke={RED} strokeWidth={1.5} strokeDasharray="4 3" />
            <text y={5} textAnchor="middle" fontSize={15} fontWeight={900} fill={RED}>
              !
            </text>
          </>,
        )}
        {pop(T, C_P2, C_SEAT + 27, 0.76, 0.96, pill('flagged for you', RED_SOFT, RED_DARK, 74, 14, 8))}
        {pop(
          T,
          C_P1 + 22,
          C_SEAT - 20,
          0.8,
          0.96,
          <>
            <rect x={-6} y={-5} width={11} height={10} rx={2} fill={AMBER_SOFT} stroke={AMBER_DARK} strokeWidth={1.2} />
            <path d="M5 -2 c3 0 3 5 0 5" fill="none" stroke={AMBER_DARK} strokeWidth={1.2} />
            <text x={0} y={-9} textAnchor="middle" fontSize={7.5} fontWeight={800} fill={AMBER_DARK}>
              rest
            </text>
          </>,
        )}
      </ConsecutiveScene>
    </Stage>
  );
}

/** Allow freely: Sara flows straight from Period 1 into Period 2. */
export function ConsecutiveAllowSvg({ active = false }: { active?: boolean }) {
  const T = 10;
  const arc = `M${C_P1} ${C_SEAT - 18} Q ${C_GATE} ${C_SEAT - 70} ${C_P2} ${C_SEAT - 18}`;
  return (
    <Stage
      w={380}
      h={180}
      T={T}
      active={active}
      accent={GREEN}
      label="Allow consecutive shifts"
      beats={[
        { at: 0, text: 'Sara takes Period 1' },
        { at: 0.3, text: 'She can go straight into Period 2 as well' },
        { at: 0.62, text: 'No rest gap required — rooms filled fastest' },
      ]}
    >
      <ConsecutiveScene T={T}>
        <g transform={`translate(${POOL.O[0]} ${POOL.O[1]})`}>{person(10, NAVY, 'O')}</g>
        <path d={arc} fill="none" stroke={GREEN} strokeWidth={2.5} strokeDasharray="160" strokeDashoffset={160} strokeLinecap="round">
          {an(T, 'stroke-dashoffset', [
            [0.3, 160],
            [0.42, 0],
            [0.95, 0],
            [0.98, 160],
          ])}
        </path>
        <g opacity={0}>
          {show(T, 0.33, 0.96)}
          {along(T, `M${C_P1} ${C_SEAT} Q ${C_GATE} ${C_SEAT - 54} ${C_P2} ${C_SEAT}`, [
            [0.33, 0],
            [0.45, 1],
          ])}
          {person(13, GOLD, 'S')}
        </g>
        {pop(T, C_GATE, 24, 0.66, 0.96, pill('Sara: 2 shifts today', GREEN_SOFT, GREEN_DARK, 110, 18, 9.5))}
        {(['O', 'M'] as const).map((k, i) =>
          pop(T, POOL[k][0] + 66, POOL[k][1], 0.72 + i * 0.03, 0.96, pill('free', GREEN_SOFT, GREEN_DARK, 30, 13, 8), k),
        )}
      </ConsecutiveScene>
    </Stage>
  );
}

// ============================================================================
// 4. COMMITTEES (ROVING FLOOR) SUPERVISOR
// ============================================================================
interface BuildingFloorRoamerSvgProps {
  enabled: boolean;
  maxRooms: number;
  maxFloors: number;
}

const B_FLOOR_TOP = (fi: number) => 40 + (2 - fi) * 72; // fi 0 = ground floor
const B_ROOM_X = (j: number) => 60 + j * 112;
const B_STAIR_X = 572;

export function BuildingFloorRoamerSvg({ enabled, maxRooms, maxFloors }: BuildingFloorRoamerSvgProps) {
  const T = 11;
  const R = Math.max(1, maxRooms);
  const F = Math.max(1, maxFloors);

  const rooms: { fi: number; j: number; idx: number }[] = [];
  for (let fi = 0; fi < 3; fi++) for (let j = 0; j < 4; j++) rooms.push({ fi, j, idx: rooms.length });

  // Same grouping rule as the engine settings: ≤ R rooms and ≤ F floors per roamer.
  const roamers: (typeof rooms)[] = [];
  let cur: typeof rooms = [];
  let floors = new Set<number>();
  for (const r of rooms) {
    const newFloor = !floors.has(r.fi);
    if (cur.length && (cur.length >= R || (newFloor && floors.size >= F))) {
      roamers.push(cur);
      cur = [];
      floors = new Set();
    }
    cur.push(r);
    floors.add(r.fi);
  }
  if (cur.length) roamers.push(cur);
  const K = roamers.length;

  const door = (r: { fi: number; j: number }) => [B_ROOM_X(r.j) + 50, B_FLOOR_TOP(r.fi) + 57] as const;
  const route = (list: typeof rooms) => {
    if (list.length === 1) {
      const [x, y] = door(list[0]);
      return `M${x - 18} ${y} L${x + 18} ${y}`;
    }
    let d = '';
    list.forEach((r, i) => {
      const [x, y] = door(r);
      if (i === 0) d += `M${x} ${y}`;
      else {
        const prev = list[i - 1];
        if (prev.fi !== r.fi) {
          const [, py] = door(prev);
          d += ` L${B_STAIR_X} ${py} L${B_STAIR_X} ${y}`;
        }
        d += ` L${x} ${y}`;
      }
    });
    return d;
  };
  const zoneAt = (ri: number) => 0.32 + ri * Math.min(0.04, 0.22 / K);

  const beats = enabled
    ? [
        { at: 0, text: '12 exam rooms are running across 3 floors' },
        { at: 0.3, text: `Each roaming supervisor covers ≤ ${R} room${R > 1 ? 's' : ''} on ≤ ${F} floor${F > 1 ? 's' : ''}` },
        { at: 0.64, text: `Result: ${K} roaming supervisor${K > 1 ? 's' : ''} needed for this block` },
      ]
    : [
        { at: 0, text: '12 exam rooms are running across 3 floors' },
        { at: 0.3, text: 'Roaming supervisors are switched off' },
        { at: 0.64, text: 'Each room relies only on its own staff' },
      ];

  return (
    <Panel>
      <Stage w={640} h={262} T={T} accent={AMBER} label="Roaming committees supervisor" beats={beats}>
        <text x={16} y={24} fontSize={11} fontWeight={800} fill={MUTED} letterSpacing={0.8}>
          BUILDING CROSS-SECTION
        </text>
        {/* Stair shaft */}
        <rect x={528} y={40} width={90} height={210} rx={10} fill="#F1F5F9" stroke={LINE} />
        <text x={B_STAIR_X} y={34} textAnchor="middle" fontSize={9} fontWeight={800} fill={MUTED}>
          STAIRS
        </text>
        {[0, 1, 2].map((fi) => {
          const y = B_FLOOR_TOP(fi);
          return (
            <g key={fi}>
              <rect x={12} y={y} width={508} height={66} rx={10} fill={CARD} stroke={LINE} />
              <text x={34} y={y + 38} textAnchor="middle" fontSize={13} fontWeight={900} fill={INK}>
                F{fi + 1}
              </text>
              <line x1={56} x2={B_STAIR_X} y1={y + 57} y2={y + 57} stroke="#CBD5E1" strokeDasharray="3 5" />
              <path
                d={`M548 ${y + 54} h10 v-8 h10 v-8 h10 v-8 h10 v-8 h10`}
                fill="none"
                stroke={SLATE}
                strokeWidth={1.5}
              />
            </g>
          );
        })}
        {rooms.map((r) => {
          const x = B_ROOM_X(r.j);
          const y = B_FLOOR_TOP(r.fi) + 8;
          return (
            <g key={r.idx} opacity={0}>
              {show(T, 0.03 + r.idx * 0.014, 0.97)}
              <rect x={x} y={y} width={100} height={38} rx={7} fill={INDIGO_SOFT} stroke="#C7D2FE" />
              <text x={x + 10} y={y + 15} fontSize={9.5} fontWeight={800} fill={INDIGO}>
                Room {r.fi + 1}0{r.j + 1}
              </text>
              {[0, 1, 2, 3, 4].map((d) => (
                <circle key={d} cx={x + 14 + d * 10} cy={y + 27} r={2.6} fill={INDIGO} opacity={0.5} />
              ))}
              {!enabled && pop(T, x + 82, y + 22, 0.38 + r.idx * 0.015, 0.96, person(8, NAVY, ''), `p${r.idx}`)}
            </g>
          );
        })}

        {enabled &&
          roamers.map((list, ri) => {
            const color = ROAMER_COLORS[ri % ROAMER_COLORS.length];
            const a = zoneAt(ri);
            return (
              <g key={ri}>
                {list.map((r) => (
                  <rect
                    key={r.idx}
                    x={B_ROOM_X(r.j) - 3}
                    y={B_FLOOR_TOP(r.fi) + 5}
                    width={106}
                    height={44}
                    rx={9}
                    fill={color}
                    fillOpacity={0.1}
                    stroke={color}
                    strokeWidth={2}
                    opacity={0}
                  >
                    {show(T, a, 0.965)}
                  </rect>
                ))}
                <g opacity={0}>
                  {show(T, a + 0.02, 0.96)}
                  {along(T, route(list), [
                    [a + 0.02, 0],
                    [0.62, 1],
                    [0.93, 0],
                  ])}
                  {person(10, color, `${ri + 1}`)}
                </g>
              </g>
            );
          })}

        {pop(
          T,
          528,
          20,
          0.66,
          0.965,
          <>
            <rect x={-100} y={-12} width={200} height={24} rx={12} fill={enabled ? AMBER : SLATE} />
            <text y={4.5} textAnchor="middle" fontSize={11.5} fontWeight={900} fill={enabled ? NAVY : '#FFFFFF'}>
              {enabled ? `${K} roaming supervisor${K > 1 ? 's' : ''}` : 'Roaming supervision off'}
            </text>
          </>,
        )}
      </Stage>
    </Panel>
  );
}

// ============================================================================
// 5. STANDBY RESERVES
// ============================================================================
interface StandbyReservesSvgProps {
  supervisorsTarget: number;
  assistantsTarget: number;
  deprioritizeChemistsP2: boolean;
  maxWeeklyReserves: number;
}

export function StandbyReservesSvg({
  supervisorsTarget,
  assistantsTarget,
  deprioritizeChemistsP2,
  maxWeeklyReserves,
}: StandbyReservesSvgProps) {
  const T = 10;
  const S = Math.max(0, supervisorsTarget);
  const A = Math.max(0, assistantsTarget);
  const halls = [
    { name: 'Hall A', sub: '60 students', y: 36 },
    { name: 'Hall B', sub: '40 students', y: 104 },
    { name: 'Hall C', sub: '45 students', y: 172 },
  ];
  const absentX = 278;
  const absentY = 104 + 31;
  const chipX = (i: number) => 372 + i * 30;
  const chipsRow = (count: number, y: number, fill: string, label: string, skipFirst = false) => (
    <>
      {Array.from({ length: Math.min(count, 8) }).map((_, i) =>
        skipFirst && i === 0 ? (
          <circle key={i} cx={chipX(i)} cy={y} r={11} fill="none" stroke={SLATE} strokeDasharray="3 3" />
        ) : (
          <g key={i} transform={`translate(${chipX(i)} ${y})`}>
            {person(11, fill, label)}
          </g>
        ),
      )}
      {count > 8 && (
        <text x={chipX(8) - 6} y={y + 4} fontSize={11} fontWeight={800} fill={MUTED}>
          +{count - 8}
        </text>
      )}
      {count === 0 && (
        <text x={360} y={y + 4} fontSize={10.5} fontWeight={700} fill={SLATE}>
          none on standby
        </text>
      )}
    </>
  );

  return (
    <Panel>
      <Stage
        w={640}
        h={250}
        T={T}
        accent={GREEN}
        label="Standby reserve staff"
        beats={[
          { at: 0, text: `${S} head + ${A} invigilator reserves wait on standby each period` },
          { at: 0.3, text: 'An invigilator in Hall B does not show up' },
          { at: 0.55, text: A > 0 ? 'A reserve is dispatched to cover the seat instantly' : 'No invigilator reserves set — the seat stays empty' },
        ]}
      >
        <text x={14} y={24} fontSize={10.5} fontWeight={800} fill={MUTED} letterSpacing={0.8}>
          EXAM ROOMS · PERIOD 1
        </text>
        {halls.map((h, i) => (
          <g key={h.name}>
            <rect x={14} y={h.y} width={304} height={62} rx={10} fill={CARD} stroke={LINE} />
            {i === 1 && (
              <rect x={14} y={h.y} width={304} height={62} rx={10} fill="none" stroke={A > 0 ? GREEN : RED} strokeWidth={2.5} opacity={0}>
                {show(T, 0.7, 0.96)}
              </rect>
            )}
            <text x={30} y={h.y + 27} fontSize={12.5} fontWeight={900} fill={INK}>
              {h.name}
            </text>
            <text x={30} y={h.y + 45} fontSize={10} fontWeight={600} fill={MUTED}>
              {h.sub}
            </text>
            <g transform={`translate(200 ${h.y + 31})`}>{person(12, NAVY, 'H')}</g>
            <g transform={`translate(240 ${h.y + 31})`}>{person(12, GOLD, 'I')}</g>
            {i !== 1 && <g transform={`translate(${absentX} ${h.y + 31})`}>{person(12, GOLD, 'I')}</g>}
          </g>
        ))}
        {/* The absent invigilator */}
        <g transform={`translate(${absentX} ${absentY})`}>
          <g>
            {an(T, 'opacity', [
              [0.3, 1],
              [0.36, 0.12],
              [0.96, 0.12],
              [0.99, 1],
            ])}
            {person(12, GOLD, 'I')}
          </g>
          <circle r={14} fill="none" stroke={RED} strokeWidth={2} strokeDasharray="4 3" opacity={0}>
            {show(T, 0.35, A > 0 ? 0.69 : 0.96)}
          </circle>
          <circle r={14} fill="none" stroke={RED} strokeWidth={2} opacity={0}>
            {an(T, 'opacity', [
              [0.36, 0],
              [0.37, 0.8],
              [0.47, 0],
            ])}
            {an(T, 'r', [
              [0.36, 14],
              [0.47, 30],
            ])}
          </circle>
        </g>
        {pop(T, absentX, absentY - 22, 0.38, A > 0 ? 0.64 : 0.96, pill('absent', RED_SOFT, RED_DARK, 42, 14, 8))}

        {/* Standby bench */}
        <text x={340} y={24} fontSize={10.5} fontWeight={800} fill={GREEN_DARK} letterSpacing={0.8}>
          STANDBY BENCH · SAME PERIOD
        </text>
        <rect x={340} y={36} width={286} height={200} rx={12} fill="#F0FDF4" stroke="#A7F3D0" />
        <text x={356} y={56} fontSize={9.5} fontWeight={800} fill={MUTED}>
          HEAD SUPERVISORS
        </text>
        {chipsRow(S, 74, NAVY, 'H')}
        <text x={356} y={104} fontSize={9.5} fontWeight={800} fill={MUTED}>
          INVIGILATORS
        </text>
        {chipsRow(A, 122, GOLD, 'I', A > 0)}

        {/* Chemist afternoon rule */}
        <g transform="translate(356 150)">
          <rect width={254} height={40} rx={9} fill={CARD} stroke={deprioritizeChemistsP2 ? GREEN : LINE} />
          <g transform="translate(20 20)">
            <path d="M-4 -10 h8 v6 l7 12 a2 2 0 0 1 -2 3 h-18 a2 2 0 0 1 -2 -3 l7 -12 z" fill={deprioritizeChemistsP2 ? GREEN : SLATE} />
          </g>
          <text x={40} y={17} fontSize={10.5} fontWeight={800} fill={INK}>
            {deprioritizeChemistsP2 ? 'Chemists kept off P2 standby' : 'Chemists on standby any period'}
          </text>
          <text x={40} y={31} fontSize={9} fontWeight={600} fill={MUTED}>
            {deprioritizeChemistsP2 ? 'rested for afternoon lab work' : 'treated like everyone else'}
          </text>
        </g>
        {/* Weekly cap */}
        <text x={356} y={214} fontSize={10} fontWeight={800} fill={INK}>
          Max {maxWeeklyReserves} standby dut{maxWeeklyReserves === 1 ? 'y' : 'ies'} / person / week
        </text>
        {Array.from({ length: Math.min(maxWeeklyReserves, 10) }).map((_, i) => (
          <rect key={i} x={356 + i * 14} y={221} width={10} height={6} rx={3} fill={GREEN} />
        ))}

        {/* Dispatch */}
        {A > 0 && (
          <>
            <path
              d={`M${chipX(0)} 122 C 330 122, 320 ${absentY}, ${absentX + 14} ${absentY}`}
              fill="none"
              stroke={GREEN}
              strokeWidth={2}
              strokeDasharray="4 4"
              opacity={0}
            >
              {show(T, 0.56, 0.72)}
            </path>
            <g transform={`translate(${chipX(0)} 122)`}>
              <g>
                {an(T, 'opacity', [
                  [0.96, 1],
                  [0.985, 0],
                  [1, 1],
                ])}
                {mv(T, [
                  [0.58, 0, 0],
                  [0.7, absentX - chipX(0), absentY - 122],
                ])}
                {person(11, GOLD, 'I')}
              </g>
            </g>
            {pop(T, absentX + 13, absentY - 12, 0.72, 0.96, checkBadge(7))}
          </>
        )}
      </Stage>
    </Panel>
  );
}

// ============================================================================
// 6. WORKLOAD FAIRNESS CEILING
// ============================================================================
export function WorkloadFairnessSvg({ maxDelta }: { maxDelta: number }) {
  const T = 10;
  const D = Math.max(1, maxDelta);
  const avg = 5;
  const C = avg + D;
  const names = ['Sara', 'Omar', 'Mona', 'Ali', 'Hana', 'Yara'];
  const counts = [C, 5, 6, 3, 5, 4];
  const LOW = 3; // Ali
  const base = 196;
  const top = 34;
  const unit = (base - top) / (C + 2);
  const cx = (i: number) => 150 + i * 82;
  const yOf = (v: number) => base - v * unit;
  const ceilY = yOf(C);
  const avgY = yOf(avg);
  const blockAt = (k: number) => 0.03 + (k / C) * 0.3;
  const landY = yOf(counts[LOW] + 1) + unit / 2;

  return (
    <Panel>
      <Stage
        w={640}
        h={226}
        T={T}
        accent={RED}
        label="Workload fairness ceiling"
        beats={[
          { at: 0, text: 'Shifts are handed out — the team average is about 5' },
          { at: 0.36, text: `Sara reaches average + ${D} → she is locked from new shifts` },
          { at: 0.6, text: 'Her next shift goes to the least-loaded colleague instead' },
        ]}
      >
        <line x1={110} x2={624} y1={base} y2={base} stroke={SLATE} strokeWidth={1.5} />
        {/* Average and ceiling lines */}
        <line x1={110} x2={624} y1={avgY} y2={avgY} stroke={BLUE} strokeWidth={1.5} strokeDasharray="6 5" />
        <text x={14} y={avgY + 4} fontSize={10.5} fontWeight={800} fill={BLUE}>
          team avg 5
        </text>
        <line x1={110} x2={624} y1={ceilY} y2={ceilY} stroke={RED} strokeWidth={2}>
          {an(T, 'stroke-width', [
            [0.36, 2],
            [0.39, 5],
            [0.45, 2],
          ])}
        </line>
        <text x={14} y={ceilY + 4} fontSize={10.5} fontWeight={800} fill={RED}>
          ceiling {C} (+{D})
        </text>

        {names.map((n, i) => (
          <g key={n}>
            {Array.from({ length: counts[i] }).map((_, k) => (
              <g key={k} opacity={0}>
                {show(T, blockAt(k), 0.965)}
                {mv(T, [
                  [blockAt(k) - 0.02, 0, -10],
                  [blockAt(k), 0, 0],
                ])}
                <rect
                  x={cx(i) - 22}
                  y={yOf(k + 1) + 1}
                  width={44}
                  height={Math.max(1.5, unit - 2)}
                  rx={Math.min(3, unit / 3)}
                  fill={i === 0 ? GOLD : '#818CF8'}
                />
              </g>
            ))}
            <text x={cx(i)} y={base + 16} textAnchor="middle" fontSize={11} fontWeight={800} fill={i === 0 ? AMBER_DARK : INK}>
              {n}
            </text>
          </g>
        ))}
        {pop(T, cx(0), ceilY - 16, 0.4, 0.965, lockGlyph(RED_DARK))}

        {/* The next shift tries Sara, then goes to Ali */}
        <g opacity={0}>
          {show(T, 0.6, 0.965)}
          {along(
            T,
            `M${cx(0)} ${ceilY - 46} L${cx(0)} ${ceilY - 34} Q ${(cx(0) + cx(LOW)) / 2} ${Math.min(ceilY, landY) - 70} ${cx(LOW)} ${landY}`,
            [
              [0.6, 0],
              [0.64, 0.06],
              [0.66, 0.06],
              [0.8, 1],
            ],
          )}
          <rect x={-22} y={-Math.max(1.5, unit - 2) / 2} width={44} height={Math.max(1.5, unit - 2)} rx={Math.min(3, unit / 3)} fill={GREEN} />
        </g>
        {pop(T, cx(0) + 26, ceilY - 40, 0.645, 0.7, crossBadge(6))}
        {pop(T, cx(LOW), landY - unit / 2 - 14, 0.82, 0.965, checkBadge(7))}
      </Stage>
    </Panel>
  );
}

// ============================================================================
// 7. ORAL EXAM PIPELINE
// ============================================================================
function docToken() {
  return (
    <g>
      <rect x={-7} y={-8} width={14} height={16} rx={2} fill={NAVY} />
      <path d="M-4 -3 h8 M-4 1 h8 M-4 5 h5" stroke="#FFFFFF" strokeWidth={1.2} />
    </g>
  );
}
function micToken() {
  return (
    <g>
      <circle r={8} fill={GOLD} />
      <rect x={-2.5} y={-5} width={5} height={7} rx={2.5} fill={NAVY} />
      <path d="M-4 0 a4 4 0 0 0 8 0 M0 4 v2" fill="none" stroke={NAVY} strokeWidth={1.2} />
    </g>
  );
}

function stream(path: string, token: React.ReactNode, n: number, D: number) {
  return Array.from({ length: n }).map((_, k) => (
    <g key={k} opacity={0}>
      <animateMotion path={path} dur={`${D}s`} begin={`${-(k * D) / n}s`} repeatCount="indefinite" />
      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.08;0.9;1" dur={`${D}s`} begin={`${-(k * D) / n}s`} repeatCount="indefinite" />
      {token}
    </g>
  ));
}

function box(x: number, y: number, w: number, h: number, title: string, sub: string, color: string, fill = CARD) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10} fill={fill} stroke={color} strokeWidth={1.6} />
      <text x={x + w / 2} y={y + h / 2 - 2} textAnchor="middle" fontSize={11.5} fontWeight={900} fill={INK}>
        {title}
      </text>
      <text x={x + w / 2} y={y + h / 2 + 13} textAnchor="middle" fontSize={9} fontWeight={600} fill={MUTED}>
        {sub}
      </text>
    </g>
  );
}

function outputRow(T: number, x: number, y: number, color: string, label: string, a: number, b: number) {
  return (
    <g>
      <text x={x} y={y - 4} fontSize={9} fontWeight={800} fill={MUTED}>
        {label}
      </text>
      <rect x={x} y={y} width={112} height={8} rx={4} fill={LINE} />
      <rect x={x} y={y} width={0} height={8} rx={4} fill={color}>
        {an(T, 'width', [
          [a, 0],
          [b, 112],
          [0.965, 112],
          [0.99, 0],
        ])}
      </rect>
    </g>
  );
}

export function OralPipelineSvg({ mode }: { mode: 'combined' | 'separate' | 'skip' }) {
  const T = 10;
  const sources = (
    <>
      <rect x={14} y={30} width={120} height={46} rx={10} fill={CARD} stroke={NAVY} strokeWidth={1.4} />
      <g transform="translate(34 53)">{docToken()}</g>
      <text x={50} y={57} fontSize={11} fontWeight={800} fill={INK}>
        Written exams
      </text>
      <rect x={14} y={104} width={120} height={46} rx={10} fill={CARD} stroke={GOLD} strokeWidth={1.4} />
      <g transform="translate(34 127)">{micToken()}</g>
      <text x={50} y={131} fontSize={11} fontWeight={800} fill={INK}>
        Oral exams
      </text>
    </>
  );

  if (mode === 'combined') {
    return (
      <Panel>
        <Stage
          w={640}
          h={180}
          T={T}
          accent={BLUE}
          label="Oral exams combined with written"
          beats={[
            { at: 0, text: 'Written and oral sessions enter the same run' },
            { at: 0.33, text: 'The engine staffs both formats together' },
            { at: 0.66, text: 'One schedule — rest gaps checked across both' },
          ]}
        >
          {sources}
          {stream('M134 53 C 190 53, 200 78, 250 78 L 480 78', docToken(), 4, 4)}
          {stream('M134 127 C 190 127, 200 102, 250 102 L 480 102', micToken(), 4, 4)}
          {box(250, 52, 140, 76, 'Single run', 'written + oral', BLUE, '#EFF6FF')}
          <rect x={486} y={36} width={140} height={108} rx={10} fill={CARD} stroke={LINE} />
          <text x={500} y={56} fontSize={11} fontWeight={900} fill={INK}>
            Schedule
          </text>
          {outputRow(T, 500, 82, NAVY, 'written', 0.1, 0.8)}
          {outputRow(T, 500, 118, GOLD, 'oral', 0.1, 0.8)}
        </Stage>
      </Panel>
    );
  }

  if (mode === 'separate') {
    const path = 'M134 127 C 190 127, 200 131, 250 131 L 480 118';
    return (
      <Panel>
        <Stage
          w={640}
          h={180}
          T={T}
          accent={BLUE}
          label="Dedicated oral runs"
          beats={[
            { at: 0, text: 'The standard run staffs written exams only' },
            { at: 0.3, text: 'Oral sessions wait in their own queue' },
            { at: 0.62, text: 'Launching the oral run staffs them separately' },
          ]}
        >
          {sources}
          {stream('M134 53 C 190 53, 200 49, 250 49 L 480 70', docToken(), 4, 4)}
          {[0, 1, 2].map((k) => {
            const q = 0.2 - k * 0.055;
            const go = 0.64 + k * 0.05;
            return (
              <g key={k} opacity={0}>
                {an(T, 'opacity', [
                  [0.03 + k * 0.04, 0],
                  [0.06 + k * 0.04, 1],
                  [go + 0.18, 1],
                  [go + 0.2, 0],
                ])}
                {along(T, path, [
                  [0.04 + k * 0.04, 0],
                  [0.18 + k * 0.04, q],
                  [go, q],
                  [go + 0.18, 1],
                ])}
                {micToken()}
              </g>
            );
          })}
          {/* Gate before the oral run */}
          <g>
            {rot(T, [
              [0.6, '0 214 112'],
              [0.64, '-80 214 112'],
              [0.95, '-80 214 112'],
              [0.98, '0 214 112'],
            ])}
            <rect x={210} y={112} width={8} height={40} rx={4} fill={RED}>
              {an(
                T,
                'fill',
                [
                  [0.6, RED],
                  [0.64, GREEN],
                  [0.95, GREEN],
                  [0.98, RED],
                ],
                true,
              )}
            </rect>
          </g>
          {box(250, 24, 140, 50, 'Run 1 · written', 'every standard run', BLUE, '#EFF6FF')}
          <g>
            {an(T, 'opacity', [
              [0.6, 0.45],
              [0.64, 1],
              [0.95, 1],
              [0.98, 0.45],
            ])}
            {box(250, 106, 140, 50, 'Run 2 · oral', 'launched on demand', GOLD, GOLD_SOFT)}
          </g>
          <rect x={486} y={36} width={140} height={108} rx={10} fill={CARD} stroke={LINE} />
          <text x={500} y={56} fontSize={11} fontWeight={900} fill={INK}>
            Schedule
          </text>
          {outputRow(T, 500, 82, NAVY, 'written', 0.06, 0.5)}
          {outputRow(T, 500, 118, GOLD, 'oral', 0.68, 0.9)}
        </Stage>
      </Panel>
    );
  }

  return (
    <Panel>
      <Stage
        w={640}
        h={180}
        T={T}
        accent={BLUE}
        label="Skip oral exams"
        beats={[
          { at: 0, text: 'Written exams flow into auto-assignment' },
          { at: 0.33, text: 'Oral sessions bypass the engine entirely' },
          { at: 0.66, text: 'Department coordinators staff them manually' },
        ]}
      >
        {sources}
        {stream('M134 53 C 190 53, 200 53, 250 53 L 480 60', docToken(), 4, 4)}
        {stream('M134 127 C 220 127, 300 160, 480 150', micToken(), 3, 4.5)}
        {box(250, 26, 140, 56, 'Auto-assign', 'written only', BLUE, '#EFF6FF')}
        <rect x={486} y={22} width={140} height={74} rx={10} fill={CARD} stroke={LINE} />
        <text x={500} y={42} fontSize={11} fontWeight={900} fill={INK}>
          Schedule
        </text>
        {outputRow(T, 500, 70, NAVY, 'written', 0.08, 0.85)}
        <rect x={486} y={110} width={140} height={58} rx={10} fill="#F1F5F9" stroke={SLATE} strokeDasharray="4 3" />
        <text x={556} y={134} textAnchor="middle" fontSize={11} fontWeight={900} fill={INK}>
          Departments
        </text>
        <text x={556} y={150} textAnchor="middle" fontSize={9} fontWeight={600} fill={MUTED}>
          manual oral staffing
        </text>
      </Stage>
    </Panel>
  );
}

// ============================================================================
// 8. STRICT ROLE MATCHING
// ============================================================================
export function RoleMatchingGateSvg({ enabled }: { enabled: boolean }) {
  const T = 10;
  const SRC = 168;
  const GATE = 290;
  const head = [430, 56] as const;
  const invA = [430, 124] as const;
  const invB = [480, 124] as const;
  const diag = `M${SRC} 56 C ${GATE - 40} 56, ${GATE + 30} 124, ${invB[0]} ${invB[1]}`;

  return (
    <Panel>
      <Stage
        w={560}
        h={170}
        T={T}
        accent={enabled ? INDIGO : AMBER}
        label="Role matching"
        beats={
          enabled
            ? [
                { at: 0, text: 'Teaching assistants → Head supervisor only' },
                { at: 0.3, text: 'Demonstrators & chemists → Invigilator only' },
                { at: 0.6, text: 'A TA trying to fill an invigilator seat is blocked' },
              ]
            : [
                { at: 0, text: 'Teaching assistants usually take Head supervisor' },
                { at: 0.3, text: 'Demonstrators & chemists usually invigilate' },
                { at: 0.6, text: 'When short, a TA can cover an invigilator seat' },
              ]
        }
      >
        <rect x={14} y={30} width={142} height={52} rx={10} fill={CARD} stroke={NAVY} strokeWidth={1.4} />
        <text x={26} y={52} fontSize={11} fontWeight={900} fill={INK}>
          Teaching
        </text>
        <text x={26} y={67} fontSize={11} fontWeight={900} fill={INK}>
          assistants
        </text>
        <g transform="translate(130 56)">{person(12, NAVY, 'TA')}</g>
        <rect x={14} y={98} width={142} height={52} rx={10} fill={CARD} stroke={GOLD} strokeWidth={1.4} />
        <text x={26} y={120} fontSize={11} fontWeight={900} fill={INK}>
          Demonstrators
        </text>
        <text x={26} y={135} fontSize={11} fontWeight={900} fill={INK}>
          & chemists
        </text>
        <g transform="translate(130 124)">{person(12, GOLD, 'DM')}</g>

        <rect x={404} y={30} width={142} height={52} rx={10} fill={INDIGO_SOFT} stroke={INDIGO} strokeWidth={1.4} />
        <text x={460} y={52} fontSize={11} fontWeight={900} fill={INK}>
          Head
        </text>
        <text x={460} y={67} fontSize={11} fontWeight={900} fill={INK}>
          supervisor
        </text>
        <circle cx={head[0]} cy={head[1]} r={14} fill="none" stroke={INDIGO} strokeDasharray="3 3" />
        <rect x={404} y={98} width={142} height={52} rx={10} fill={GOLD_SOFT} stroke={GOLD} strokeWidth={1.4} />
        <text x={500} y={120} fontSize={11} fontWeight={900} fill={INK}>
          Invig-
        </text>
        <text x={500} y={135} fontSize={11} fontWeight={900} fill={INK}>
          ilator
        </text>
        <circle cx={invA[0]} cy={invA[1]} r={14} fill="none" stroke={GOLD} strokeDasharray="3 3" />
        <circle cx={invB[0]} cy={invB[1]} r={14} fill="none" stroke={GOLD} strokeDasharray="3 3" />

        {/* Lanes */}
        <path d={`M${SRC} 56 L${head[0]} 56`} stroke={NAVY} strokeWidth={1.5} strokeDasharray="4 5" opacity={0.4} />
        <path d={`M${SRC} 124 L${invA[0]} 124`} stroke={GOLD} strokeWidth={1.5} strokeDasharray="4 5" opacity={0.5} />
        <path d={diag} fill="none" stroke={enabled ? RED : AMBER} strokeWidth={1.5} strokeDasharray="4 5" opacity={0.45} />

        {/* Gate on the cross-role path */}
        {enabled ? (
          <g transform={`translate(${GATE} 90)`}>
            <rect x={-4} y={-18} width={8} height={36} rx={4} fill={RED} />
            <circle r={16} fill={RED} opacity={0}>
              {an(T, 'opacity', [
                [0.7, 0],
                [0.72, 0.3],
                [0.8, 0],
              ])}
            </circle>
            <g transform="translate(0 -28)">{lockGlyph(RED_DARK)}</g>
          </g>
        ) : (
          <g transform={`translate(${GATE} 90)`}>
            <rect x={-4} y={-18} width={8} height={36} rx={4} fill="none" stroke={SLATE} strokeDasharray="3 3" />
          </g>
        )}

        {/* TA → head */}
        <g opacity={0}>
          {show(T, 0.04, 0.965)}
          {mv(T, [
            [0.05, SRC, 56],
            [0.2, head[0], head[1]],
          ])}
          {person(12, NAVY, 'TA')}
        </g>
        {pop(T, head[0] + 14, head[1] - 12, 0.22, 0.965, checkBadge(6))}
        {/* DM → invigilator */}
        <g opacity={0}>
          {show(T, 0.32, 0.965)}
          {mv(T, [
            [0.33, SRC, 124],
            [0.48, invA[0], invA[1]],
          ])}
          {person(12, GOLD, 'DM')}
        </g>
        {pop(T, invA[0] + 14, invA[1] - 12, 0.5, 0.965, checkBadge(6))}
        {/* TA → invigilator (cross-role) */}
        {enabled ? (
          <>
            <g opacity={0}>
              {show(T, 0.62, 0.86)}
              {along(T, diag, [
                [0.62, 0],
                [0.71, 0.4],
                [0.725, 0.36],
                [0.74, 0.4],
                [0.84, 0],
              ])}
              {person(12, NAVY, 'TA')}
            </g>
            {pop(T, GATE + 22, 112, 0.72, 0.9, crossBadge(7))}
          </>
        ) : (
          <>
            <g opacity={0}>
              {show(T, 0.62, 0.965)}
              {along(T, diag, [
                [0.62, 0],
                [0.8, 1],
              ])}
              {person(12, NAVY, 'TA')}
            </g>
            {pop(T, invB[0], invB[1] + 24, 0.82, 0.965, pill('covering', AMBER_SOFT, AMBER_DARK, 48, 13, 7.5))}
          </>
        )}
      </Stage>
    </Panel>
  );
}

// ============================================================================
// 9. WEEKLY HOURS BY CONTRACT
// ============================================================================
interface WeeklyHoursBarComparisonSvgProps {
  ftHours: number;
  ptHours: number;
  chemistHours: number;
}

export function WeeklyHoursBarComparisonSvg({ ftHours, ptHours, chemistHours }: WeeklyHoursBarComparisonSvgProps) {
  const T = 10;
  const rows = [
    { name: 'Full-time', tag: 'FT', h: Math.max(0, ftHours), color: BLUE, y: 30 },
    { name: 'Part-time', tag: 'PT', h: Math.max(0, ptHours), color: AMBER, y: 74 },
    { name: 'Chemists', tag: 'Lab', h: Math.max(0, chemistHours), color: GREEN, y: 118 },
  ];
  const maxScale = Math.max(40, Math.ceil(Math.max(...rows.map((r) => r.h)) / 10) * 10);
  const X0 = 132;
  const TW = 290;
  const px = TW / maxScale;
  const maxBlocks = Math.max(1, ...rows.map((r) => Math.ceil(r.h / 2)));
  const blockAt = (k: number) => 0.06 + (k / maxBlocks) * 0.56;

  return (
    <Panel>
      <Stage
        w={560}
        h={160}
        T={T}
        accent={BLUE}
        label="Weekly hours by contract"
        beats={[
          { at: 0, text: 'Each exam shift uses about 2 h of the weekly budget' },
          { at: 0.25, text: 'Shifts stack up through the week' },
          { at: 0.68, text: 'At the cap, the engine stops assigning that person' },
        ]}
      >
        {rows.map((r) => {
          const nb = Math.ceil(r.h / 2);
          const capX = X0 + r.h * px;
          const doneAt = blockAt(Math.max(0, nb - 1)) + 0.05;
          return (
            <g key={r.tag}>
              <text x={14} y={r.y + 15} fontSize={12} fontWeight={900} fill={INK}>
                {r.name}
              </text>
              <g transform={`translate(${108} ${r.y + 11})`}>{pill(r.tag, r.color, '#FFFFFF', 26, 14, 8)}</g>
              <rect x={X0} y={r.y} width={TW} height={22} rx={6} fill="#F1F5F9" />
              {Array.from({ length: nb }).map((_, k) => {
                const hrs = Math.min(2, r.h - k * 2);
                return (
                  <rect key={k} x={X0 + k * 2 * px + 1} y={r.y + 2} width={Math.max(1, hrs * px - 2)} height={18} rx={3} fill={r.color} opacity={0}>
                    {show(T, blockAt(k), 0.965, 0.015)}
                  </rect>
                );
              })}
              <line x1={capX} x2={capX} y1={r.y - 4} y2={r.y + 26} stroke={RED} strokeWidth={2} />
              {pop(T, Math.min(capX + 16, X0 + TW + 2), r.y + 11, doneAt, 0.965, lockGlyph(RED_DARK))}
              <text x={448} y={r.y + 15} fontSize={11.5} fontWeight={900} fill={INK}>
                {r.h} h
              </text>
              <text x={482} y={r.y + 15} fontSize={10} fontWeight={600} fill={MUTED}>
                ≈ {Math.floor(r.h / 2)} shifts
              </text>
            </g>
          );
        })}
      </Stage>
    </Panel>
  );
}

// ============================================================================
// 10. CALENDAR RULE (date-window overrides)
// ============================================================================
export function CalendarRuleVisualSvg({
  startDate,
  endDate,
  isUniversalWorkingDay,
  applyCustomRatios,
}: {
  startDate?: string;
  endDate?: string;
  isUniversalWorkingDay?: boolean;
  applyCustomRatios?: boolean;
}) {
  const T = 10;
  const X0 = 20;
  const CW = 37;
  const WIN_A = 4;
  const WIN_B = 9;
  const cx = (i: number) => X0 + i * CW + 17;
  const offs = [1, 5, 8, 12];
  const inWin = (i: number) => i >= WIN_A && i <= WIN_B;
  const winX = X0 + WIN_A * CW - 3;
  const winW = (WIN_B - WIN_A + 1) * CW + 5;
  const label = startDate ? `${startDate} → ${endDate || startDate}` : 'Selected exam dates';
  const U = !!isUniversalWorkingDay;
  const Rt = !!applyCustomRatios;

  return (
    <Panel>
      <Stage
        w={560}
        h={150}
        T={T}
        accent={INDIGO}
        label="Calendar rule"
        beats={[
          { at: 0, text: 'This rule applies only inside its date window' },
          { at: 0.33, text: U ? 'Inside it, every staff member is available' : 'Normal off-days still apply inside the window' },
          { at: 0.66, text: Rt ? 'Rooms switch to the custom staffing ratios' : 'Rooms keep the standard staffing ratios' },
        ]}
      >
        <rect x={winX} y={22} width={0} height={74} rx={10} fill={INDIGO_SOFT} stroke={INDIGO} strokeWidth={1.6}>
          {an(T, 'width', [
            [0.04, 0],
            [0.18, winW],
            [0.965, winW],
            [0.99, 0],
          ])}
        </rect>
        <text x={winX + 8} y={35} fontSize={9.5} fontWeight={900} fill={INDIGO} opacity={0}>
          {show(T, 0.18, 0.965)}
          {label}
        </text>
        {Array.from({ length: 14 }).map((_, i) => (
          <g key={i}>
            <rect x={X0 + i * CW} y={44} width={34} height={46} rx={7} fill={CARD} stroke={LINE} />
            <text x={cx(i)} y={58} textAnchor="middle" fontSize={9} fontWeight={800} fill={MUTED}>
              {i + 1}
            </text>
            {offs.includes(i) && (
              <g transform={`translate(${cx(i)} 75)`}>
                {inWin(i) && U
                  ? lockGlyph(AMBER_DARK, { T, openAt: 0.4 + (i - WIN_A) * 0.015, openColor: GREEN })
                  : lockGlyph(AMBER_DARK)}
              </g>
            )}
          </g>
        ))}
        {/* Effect chips */}
        {pop(
          T,
          145,
          120,
          0.38,
          0.965,
          <>
            <rect x={-125} y={-14} width={250} height={28} rx={14} fill={U ? GREEN_SOFT : '#F1F5F9'} stroke={U ? GREEN : SLATE} />
            <text y={4.5} textAnchor="middle" fontSize={11} fontWeight={800} fill={U ? GREEN_DARK : MUTED}>
              {U ? 'Availability: everyone mobilised' : 'Availability: normal staff days'}
            </text>
          </>,
        )}
        {pop(
          T,
          415,
          120,
          0.7,
          0.965,
          <>
            <rect x={-125} y={-14} width={250} height={28} rx={14} fill={Rt ? GOLD_SOFT : '#F1F5F9'} stroke={Rt ? GOLD : SLATE} />
            <text x={-14} y={4.5} textAnchor="middle" fontSize={11} fontWeight={800} fill={Rt ? AMBER_DARK : MUTED}>
              {Rt ? 'Ratios: custom for this window' : 'Ratios: standard tiers'}
            </text>
            {[0, 1].map((k) => (
              <g key={k} transform={`translate(${86 + k * 12} 0)`}>
                {person(5.5, NAVY)}
              </g>
            ))}
            {Rt && pop(T, 110, 0, 0.78, 0.965, person(5.5, GOLD))}
          </>,
        )}
      </Stage>
    </Panel>
  );
}
