# Faculty Exam Supervision & Proctoring System (ESMS) - Project Summary

**Last updated**: November 2026

ESMS schedules exam supervisors (invigilators, head supervisors, reserves) for a faculty's exam sessions. An administrator loads staff, rooms and exams, runs an automatic assignment that distributes the workload fairly, adjusts the result by hand, and publishes schedules to staff.

## Stack

- Next.js 15 (App Router) with TypeScript and Tailwind CSS
- Supabase for the database and authentication
- Zustand and React Query for client state and data fetching
- Vitest for unit tests

## Who uses it

`middleware.ts` reads the account role and locks each role into its own area.

| Role | Area | Purpose |
|---|---|---|
| Administrator (no role) | `/`, `/dashboard`, `/staff`, `/rooms`, `/exams`, `/assignments`, `/reports`, `/settings`, `/swaps`, `/analytics` | Full scheduling |
| `staff` | `/staff-portal` | Own schedule and swap requests |
| `hod` | `/hod-portal` | Head of department view |
| `control` | `/control-portal` | Exam control view |
| `admin_reports` | `/admin-reports` | Reports only |

Roles are stored in the account's `app_metadata` (see migration 031). Privileged API routes are further limited to the super administrators listed in `SUPER_ADMIN_EMAILS` (`lib/config/super-admins.ts`).

## What is built

### Data management
- Staff, rooms and exam sessions: tables, forms, bulk edit and CSV import
- Exam periods that group sessions, with activation and per-period backups
- Settings: staffing ratios, date-specific ratio overrides, calendar rules and scheduling constraints

### Scheduling
- Auto-assignment engine in `lib/algorithms/auto-assignment.ts`: availability rules, score-based fairness, staffing ratios, building and medical restrictions, weekly day caps, workload equalisation and reserve allocation
- Weekly dashboard grid with drag-and-drop adjustment, bulk replace, free-invigilator assignment and running-staff handling
- Schedule health and fairness reports, conflict detection
- Swap requests from the staff portal with administrator approval, and internal oral-exam swaps
- Snapshots with undo, weekly backups and restore, and an audit log

### Output
- Reports and PDF generation (`lib/utils/report-generators.ts`)
- Schedule emails through Resend, SMTP or the local Outlook app (`app/api/send-schedule`)
- Online-user presence tracking

## API routes (`app/api`)

| Area | Routes |
|---|---|
| Assignments | `auto-assign`, `assign-free-invigilators`, `bulk-replace`, `reset-week`, `approve-swap`, `internal-oral-swap` |
| Exam periods | `exam-periods`, `activate`, `bundle-existing` |
| Backups and history | `backup/create`, `backup/restore`, `backup/weekly`, `history/snapshot`, `history/undo` |
| Other | `send-schedule`, `audit-logs`, `presence/heartbeat`, `admin/recalculate-scores`, `auth/signout` |

## Database (Supabase)

Tables: `staff`, `rooms`, `exam_sessions`, `assignments`, `system_settings`, `audit_log`, `swap_requests`, `period_free_staff`, `exam_periods`, `exam_period_backups`.

Migrations live in `supabase/migrations` and are applied by hand in the Supabase SQL editor. Migration 032 requires a signed-in user for all table access; run `node scripts/check_service_key.js` before applying it.

## Project structure

```
├── app/                 # Pages, portals and API routes
├── components/          # React components by area (dashboard, staff, exams, rooms, reports, settings...)
├── lib/
│   ├── algorithms/      # Auto-assignment engine and its tests
│   ├── config/          # Super administrators, HOD accounts
│   ├── hooks/           # Exam period context, presence
│   ├── stores/          # Zustand scheduling store
│   ├── supabase/        # Database clients
│   └── utils/           # Reports, conflicts, snapshots, audit, CSV helpers
├── scripts/             # Account creation and maintenance scripts
├── supabase/migrations/ # SQL migrations
└── types/               # TypeScript definitions
```

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run type-check` | TypeScript check |
| `npm test` | Unit tests |

## Server environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project and public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server key used by API routes |
| `SUPER_ADMIN_EMAILS` | Comma-separated administrators for privileged routes |
| `EMAIL_DRIVER`, `RESEND_API_KEY`, `SMTP_*` | Schedule email delivery |
| `ACCOUNT_DEFAULT_PASSWORD` | Initial password, required by the account creation scripts |

## Known gaps

- An account with no role is treated as a full administrator.
- Any signed-in user can still write to the tables directly; per-role database policies are not in place.
- Test coverage is limited to a few pure functions of the scheduler.
- `lib/algorithms/auto-assignment.ts` is a single file of about 2,600 lines.
- About 30 one-off maintenance scripts sit in the repository root.
- `supabase/migrations` has duplicate numbers (two 005, two 018).

See `SETUP_GUIDE.md` and `DEVELOPER_GUIDE.md` for installation and development details.
