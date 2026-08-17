-- Feedback queue (2026-08-12, Carter): a jot-it-down inbox in the sidebar so
-- feature requests and bugs pile up while you're using the app, instead of
-- interrupting the session one at a time. Nothing reads this at runtime —
-- it's a work queue drained in batches by `node scripts/feedback.mjs`.
--
-- No kind/priority/tags columns on purpose: the body text already says
-- whether it's a bug or a request, and a triage schema nobody fills in is
-- worse than none. Add columns when sorting by them is a real chore.

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now(),
  -- default auth.uid() so the insert is literally `{ body }` — no getUser()
  -- round trip in the browser just to satisfy the RLS check below.
  created_by uuid not null references public.profiles (id) default auth.uid(),
  resolved_at timestamptz
);

-- The only query that matters: "what's still open, oldest first".
create index feedback_open_idx on public.feedback (created_at) where resolved_at is null;

alter table public.feedback enable row level security;
revoke all on public.feedback from anon;

-- Your own notes only. Unlike companies/facts (shared research everyone
-- reads), one user's half-formed bug reports are noise in another's panel.
-- The maintainer sees every row through the service-role script, which
-- bypasses RLS — that's the intended split, not an oversight.
create policy "own feedback read" on public.feedback for select to authenticated
  using (created_by = (select auth.uid()));
create policy "own feedback insert" on public.feedback for insert to authenticated
  with check (created_by = (select auth.uid()));

-- No update/delete policy: resolving is a maintainer action, done by the
-- script under the service role. Users add and read; they don't tick items
-- off, so a stray click can't erase a report before it's been drained.
