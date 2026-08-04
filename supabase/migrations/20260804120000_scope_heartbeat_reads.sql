-- runner_heartbeats' read policy was role-restricted but never row-scoped:
-- `using (true)` let any signed-in user read every other user's row, which
-- exposes last_seen_at and hostname (a real machine name) across accounts.
-- Insert/update were already row-owned, so read was the only gap.
--
-- Nothing needs the cross-user read, so scoping it costs no caller changes:
--   web/app/(app)/companies/page.tsx  — selects with .eq("user_id", user.id)
--   runner/index.mjs (beatOnce)       — upserts its own row only, no select
--   web/tests/runner-offline-banner.spec.ts — upserts its own row
--   runner/test/per-user.test.mjs     — selects its own row (signed in as it)
--
-- The runner's upsert keeps working: its conflict target is the primary key
-- user_id, which is by construction the caller's own row, so both the update
-- policy's USING and this new read policy admit it.
drop policy "authenticated read" on public.runner_heartbeats;
create policy "own heartbeat read" on public.runner_heartbeats
  for select to authenticated
  using (user_id = (select auth.uid()));
