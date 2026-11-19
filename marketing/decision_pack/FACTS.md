# FACTS: Session Master, Exam Supervision Management System

Every claim in the film must appear here with its source. APP = the code; USER = Dr. Mo said it;
LOGIC = follows directly from the code. Anything not on this sheet is not said or shown.

## Product
| Claim | Source |
|---|---|
| Name: Session Master — Exam Supervision Management System, Horus University-Egypt | APP app/layout.tsx:19 |
| Designed & executed by Prof. Mahmoud Elkhoudary | APP app/layout.tsx:20 |
| Brand: navy #002147, gold #FFB81C, blue #1929B5 | APP tailwind.config.ts |
| Logo: public/images/session-master-logo*.png, session-master-mark.png | APP |
| Portals: Control portal, HOD portal, Staff portal, Analytics, Swaps, Reports, Settings | APP app/*/page.tsx |

## The problem (manual distribution)
| Claim | Source |
|---|---|
| Each exam needs a head supervisor plus 0–4 invigilators depending on student count | APP auto-assignment.ts:92-132 |
| Constraints to juggle: days off, double booking, adjacent shifts, health conditions, feeding mothers, part-time, oral exams, buildings | APP isStaffAvailable 496-895 |
| "3–5 working days by hand", "under 10 seconds", "99.8%", "95%" | **NOT VERIFIED** (only in EXECUTIVE_MANAGERIAL_OVERVIEW_AR.md). Do not use unless USER confirms |

## Fairness
| Claim | Source |
|---|---|
| Points: head supervisor +2, invigilator +1, reserve duty counts 0.25 | APP getEffectiveScore 901-910; MARKETING_CAMPAIGN_SPECS.md |
| Primary sort: lowest effective score first ("strict fairness & parity") | APP sortStaffByPriority 1052 |
| Peers compared within their own cohort (Chemist / TA / Demonstrator / Lecturer) | APP getPeerMinScores 917, equalizeWorkloadPass 2415 |
| Peer workload cap: a member far above the lowest peer is locked out "until peers catch up" | APP isStaffAvailable 884-887 |
| Equalize pass keeps max − min score inside a set spread (default 3) per cohort | APP equalizeWorkloadPass 2402-2412 |
| Overloaded teaching staff get proportionally fewer duties (overload %) | APP getEffectiveScore 905-907 |
| Tie-break is rotational, not alphabetical ("to prevent alphabetical bias") | APP 1075 |
| Weekly day balance: fewer assigned days this week comes first | APP 1045-1047 |

## Health and personal circumstances
| Claim | Source |
|---|---|
| Staff with a health condition are restricted to allowed buildings; default M (Medicine) and P (Pharmacy) | APP staff-medical-buildings.ts:4, auto-assignment.ts:168-189, 862 (hard rule) |
| Allowed buildings can be set per person | APP saveStaffAllowedBuildings |
| Feeding mothers: early-leave allocation tracked (FT 2 days × 2 h or 4 days × 1 h; PT half) | APP 406-413, 849 |
| Personal days off and fixed off-weekdays respected (hard) | APP 543-569 |
| Maximum working days per week and maximum shifts per day (configurable) | APP 756, 784 |

## Buildings and movement
| Claim | Source |
|---|---|
| 8 campus buildings known (M, P, E, S, F, A, B, H) in 2 zones | APP staff-medical-buildings.ts:13-22 |
| Tight gap (≤ 15 min) between periods in a different building is avoided ("cross-campus sprint"); allowed only as a runner fallback so a room is not left unstaffed | APP getStaffRoomAffinity 371-381, isStaffAvailable 703-713 |
| Every zero-gap cross-building move is listed in the Staff Running monitor for manual resolution (14 in the current week) | APP staff-running-modal.tsx; p_running_monitor |
| Preference order: same room → same building → fresh colleague → other building with a comfortable gap | APP 305-312 |
| Days with tight cross-building transitions are scheduled first | APP computeDateDifficulty 224-299 |
| Shift packing: someone already on campus takes the second shift, so colleagues keep whole days off | APP 1036-1043 |

## Integrity and governance
| Claim | Source |
|---|---|
| No double booking in the same period; no adjacent shifts | APP 584-683 |
| Shared rooms: students summed, one committee supervisor shared | APP groupSessionsByRoom 1089-1096 |
| Oral exams: exactly 1 assistant, role/privilege checked | APP 99-102, 607-619 |
| Reserve staff allocated per period | APP allocateReserveStaff 2627 |
| Week/session locking, audit log of changes | APP is_locked / audit_log (assignments, reports, api/audit-logs) |
| Formal swap requests with approval | APP app/swaps |
| Personal PDF schedules, hall sheets, e-mail sending (SMTP / Outlook) | APP report-generators.ts, api/send-schedule |
| Analytics page: workload distribution | APP app/analytics |

## Roles and accounts
| Claim | Source |
|---|---|
| Roles: super admin (full system), control, head of department (hod), staff, admin_reports | APP middleware.ts:28-33, lib/config/super-admins.ts |
| Each role account is locked to its own portal (control → /control-portal, hod → /hod-portal, staff → /staff-portal, admin_reports → /admin-reports) | APP middleware.ts:58-92 |
| Roles live in app_metadata (only the service role can write them) | APP middleware.ts:24-29 |
| Privileged actions (auto-assign, backups, swap approval) are for super administrators only | APP super-admins.ts:1, api/assignments/approve-swap/route.ts:15 |
| Control portal: current-week reports, daily hall report, assigned reserves, swap requests log | APP app/control-portal/page.tsx |
| HOD portal: oral exams report, instant internal swap between rooms in the same oral session | APP app/hod-portal/page.tsx:174-246 |
| Staff portal: shift swap request, swap log, reserves | APP app/staff-portal/page.tsx:670-708 |

## Swaps
| Claim | Source |
|---|---|
| A swap request names date, period, room, original and replacement; status pending → approved / rejected | APP migrations/024_add_swap_requests.sql |
| Only a super administrator approves or rejects; on approval the swap is applied to the schedule | APP approve-swap/route.ts:15, 132-152 |
| Replacement must hold the same supervision role | APP staff-portal/page.tsx:862 |

## Reserves and running staff
| Claim | Source |
|---|---|
| Reserves per period are allocated automatically (count set in settings: 3 heads + 5 invigilators now) | APP allocateReserveStaff; settings x_reserves |
| A reserve duty counts 0.25 point | APP getEffectiveScore |
| Reserves can be edited per period from the schedule; reports list assigned vs free reserves | APP period-reserves-modal.tsx, report-generators |
| Running staff: a short room in a period is filled from colleagues who worked the previous period and are free now | APP add-running-staff-modal.tsx:337-378 |
| Runners: lowest score first, same zone first, health buildings respected, role must match | APP add-running-staff-modal.tsx:169, 378, 510-590 |
| A head supervisor of the previous period cannot head the next one (delivers papers to control first); may invigilate | APP add-running-staff-modal.tsx:157-199 |
| Staff Running monitor lists zero-gap cross-building transitions | APP staff-running-modal.tsx:41-43 |

## Analytics
| Claim | Source |
|---|---|
| Before assign: daily capacity vs requirement per role, shortage alerts ("All capacity checks passed") | APP app/analytics (p_an_before) |
| After assign: workload fairness distribution, reserve health, top loads | APP app/analytics (s05) |

## Real figures on screen (captured 2026-11-18, active period Fall 2027 Midterm)
| Claim | Source |
|---|---|
| 106 staff · 131 exam rooms · 566 period exams · 1835 assignments | APP home screen (s01_home) |
| Week Nov 14–19: 123 exams, 123 fully staffed, 0 conflicts, schedule health 100 % | APP schedule (s02, s16 audit) |
| Workload fairness ceiling set to 3 points above average | APP settings (x_fairness) |
| Standby per slot: 3 head supervisors + 5 invigilators | APP settings (x_reserves) |
| Max 5 working days/week full-time, 3 part-time | APP settings (x_availability) |
| "Prioritize same room & building for contiguous periods (no cross-campus transit)" is ON | APP settings (x_consecutive) |
| Caution: fairness report shows some cohorts "Exceeded" the ≤3 target in the current data | APP s04 — do not show readable |

## The one thing
Fairness you can prove: one rule for everyone, personal circumstances respected, every change on record.
