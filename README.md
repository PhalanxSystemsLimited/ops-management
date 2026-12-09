# TaskFlow: Internal Task & Workflow Management

An invite-only app for assigning, tracking and reviewing work. It has developer and admin dashboards, a live review loop, progress bars and achievement badges, and Super Admins who have global oversight and manage every account.

**Stack:** Astro 7 (SSR, `@astrojs/vercel`), React 19 islands, Tailwind CSS 4, and Supabase (Postgres, Auth, Storage, Realtime). Everything is written in strict TypeScript.

---

## 1. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   This creates the tables, RLS policies, triggers, workflow RPCs, badge seeds, the private `task-attachments` storage bucket, and the Realtime publication. You can safely run it again later.
3. Turn off public sign-up: go to **Authentication → Sign In / Providers** and switch off **Allow new users to sign up**. Admin invites keep working.
4. Go to **Authentication → URL Configuration**:
   - **Site URL:** `https://your-app.vercel.app`, or `http://localhost:4321` for local development.
   - **Redirect URLs:** add `http://localhost:4321/auth/accept-invite` and `https://your-app.vercel.app/auth/accept-invite`.
5. *(Recommended)* Go to **Authentication → Email Templates** and change the links so they work across browsers and devices:
   - **Invite user:** `<a href="{{ .SiteURL }}/auth/accept-invite?token_hash={{ .TokenHash }}&type=invite">Accept your invite</a>`
   - **Reset password:** `<a href="{{ .SiteURL }}/auth/accept-invite?token_hash={{ .TokenHash }}&type=recovery&mode=reset">Reset password</a>`

   The default templates also work, because the accept page handles both link formats.
6. For production, set up custom SMTP under **Project Settings → Auth → SMTP**. The built-in email sender is heavily rate-limited.

## 2. Set environment variables

Copy `.env.example` to `.env` and fill it in. The values are under **Project Settings → API**.

| Variable | Where it's used |
| --- | --- |
| `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY` | Browser and server |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server only.** Used for invites and super-admin user management. Never expose it. |
| `SUPER_ADMIN_EMAIL` | The seed script |
| `SUPER_ADMIN_PASSWORD` *(optional)* | The seed script. Creates the account directly instead of emailing an invite. |
| `PUBLIC_APP_NAME` *(optional)* | Brand name shown in the UI. Defaults to `TaskFlow`. |
| `PUBLIC_SITE_URL` *(optional)* | Base URL for invite links. Defaults to the request origin. |

## 3. Seed the first Super Admin

```bash
npm install
npm run seed:super-admin
```

The script reads `SUPER_ADMIN_EMAIL`:

- **With `SUPER_ADMIN_PASSWORD` set:** it creates the account, and you sign in at `/login`.
- **Without a password:** it emails an invite link.

If the email already belongs to an account, the script promotes that account. Running it again is safe. Public sign-up is never involved.

## 4. Run locally (VS Code)

```bash
npm run dev        # http://localhost:4321
npm run check      # type-check (astro check)
npm run build      # production build
```

The recommended extensions are listed in `.vscode/extensions.json`: Astro, Tailwind CSS IntelliSense and Supabase.

## 5. Deploy to Vercel

1. Push the repo to GitHub and import it into Vercel. It detects the framework as **Astro**, with no extra configuration.
2. Add the same environment variables to the Vercel project, then deploy.
3. Add the production URL to Supabase's **Site URL** and **Redirect URLs** (step 1.4).

`refrence designs/`, `scripts/` and `supabase/` are excluded from the deployment by `.vercelignore`.

### Uptime monitoring and database keep-alive

- **Health check:** `GET /api/health` (or `HEAD`) is public and returns `{"status":"ok"}`. It doesn't touch the database. Point UptimeRobot at `https://your-app.vercel.app/api/health`.
- **Daily job (keep-alive + reminders):** free Supabase projects pause after 7 days without activity. `vercel.json` schedules a Vercel cron that calls `/api/cron/daily` at 03:00 UTC (08:00 PKT). It runs one small database query, creates "due within 24 hours" and "overdue" reminders, and sends any notification emails still waiting. Set `CRON_SECRET` (any long random string) in the Vercel project's environment variables; Vercel sends it with each cron call and the route rejects requests without it. `/api/cron/keepalive` still works as a ping-only endpoint.

### Email notifications

Assignments, submissions for review, blockers, change requests, approvals and due-date reminders are emailed as well as shown in the bell. Comments stay in-app only. Each person can turn emails off under **My profile** (click your name in the sidebar).

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (and optionally `SMTP_FROM`) in Vercel. For Gmail use `smtp.gmail.com`, port `465` and a 16-character App Password. Without them, notifications stay in-app only.

### Database updates

New features ship with migrations in `supabase/migrations/`. Run each new file once in **Supabase → SQL Editor** (they are safe to run again). `supabase/schema.sql` always contains everything, for fresh installs. Until a migration is run, the features that need it switch themselves off and the rest of the app keeps working.

---

## Roles and routes

| Route | Who | Purpose |
| --- | --- | --- |
| `/` | everyone | Sends each user to the right place for their role |
| `/login` | public | Invite-only sign-in and password reset request |
| `/auth/accept-invite` | invited users | Set a password and activate the account (also used for password resets) |
| `/dev/dashboard` | dev | Assigned tasks, quick status changes, Mark as Complete, progress bar, badges |
| `/dev/tasks/[id]` | dev | Task brief, status controls, progress log, proof submission, review feedback |
| `/admin/dashboard` | admin, super | KPIs, review queue (approve / request changes), blocker alerts, team workload |
| `/admin/tasks` | admin, super | Full task list with search and filters; create and assign tasks |
| `/admin/tasks/[id]` | admin, super | Task inspection, review decision, edit and reassign, thread |
| `/admin/team` | admin, super | Team directory with progress and badges; invite teammates |
| `/admin/team/[devId]` | admin, super | Developer profile: progress bar, badges, task and revision history |
| `/super/dashboard` | super only | Global oversight, role and access management (including other super admins), audit trail |

`src/middleware.ts` checks the session on every request. It enforces these boundaries, signs out deactivated users, and sends invited users to the activation page.

## Task lifecycle

```
todo ──► in_progress ──► in_review ──► approved   (counter, streak and badges update)
  ▲  ◄──┘   │  ▲              │
  │         ▼  │              ▼
  └──── blocked (note required)    changes_requested (note required; optional new due date or reassign)
                                         └──► in_progress / in_review (resubmit)
```

- **Postgres enforces every transition.** The `tasks_before_update` trigger and the `dev_set_task_status`, `submit_task_for_review` and `review_task` RPCs apply the rules, so the API cannot be bypassed.
- **Developers cannot update tasks directly.** RLS has no update policy for them; every change goes through the RPCs.
- **Only the Super Admin can override a status**, for example to reopen an approved task. The developer's approved count is rolled back when that happens.

## Badges (awarded automatically on approval)

| Badge | Rule |
| --- | --- |
| First Delivery | 1 approved task |
| Consistent Contributor | 5 approved tasks |
| Sprint Machine | 15 approved tasks |
| Senior Finisher | 30 approved tasks |
| Zero-Revision Streak | 5 tasks in a row approved on the first submission |
| Speed Demon | A task approved ≥ 24 hours before its due date |

## Super Admins

- Super admins are visible to everyone like any other account. Their name appears on tasks, thread updates and notifications.
- Any super admin can promote a user to Super Admin, or demote or deactivate **another** super admin, from the **User & Access Matrix** on `/super/dashboard`. Super admins can also invite new super admins from `/admin/team`.
- Nobody can demote or deactivate themselves. That guarantees at least one super admin always remains. The database enforces this, not just the UI.
- Only super admins can read the audit trail (`audit_log`). Clients can't write to it.

## Project structure

```
src/
  middleware.ts            session + role guard
  layouts/                 AppLayout (sidebar, header, mobile nav, view transitions), AuthLayout
  pages/                   routes (see table) + api/** SSR endpoints
  components/
    islands/               page-level React islands with Realtime subscriptions
    features/              modals, thread, badges, progress, shared hooks
    ui/                    primitives (Modal, Pills, ProgressBar, Toaster…)
  lib/                     Supabase clients, typed queries, validation (zod), formatting
  styles/global.css        Tailwind v4 theme tokens + animations
supabase/schema.sql        full database setup
scripts/seed-super-admin.mjs
refrence designs/          visual reference only (excluded from builds)
```

If you change the schema, regenerate the database types:

```bash
npx supabase gen types typescript --project-id <ref> > src/lib/database.types.ts
```
