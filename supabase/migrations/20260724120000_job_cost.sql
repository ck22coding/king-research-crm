-- Per-job cost telemetry. The runner writes one object here when a job
-- reaches a terminal state:
--
--   { "usd": 3.11, "unpriced": 1, "nodes": [ { "node": "topic financials",
--     "model": "claude-sonnet-4-6", "usd": 0.93, "ms": 312000, "in": 41000,
--     "out": 3100, "cache_read": 180000, "cache_write": 22000, "web": 9,
--     "error": null }, ... ] }
--
-- jsonb rather than a job_costs table: the node list is only ever read back
-- with its parent job, so a separate table would buy a join and nothing else.
-- Postgres can still aggregate across jobs via jsonb_array_elements when we
-- want to know which stage is consistently expensive (query in runner README).
--
-- Nullable with no default: rows written before this column existed, and jobs
-- that die before any claude call reports, legitimately have no cost. NULL
-- means "not recorded", which is not the same as zero.
--
-- No new RLS policy needed. enrichment_jobs already carries an "authenticated
-- read" policy over the whole row, and cost rides along with it.
alter table public.enrichment_jobs
  add column if not exists cost jsonb;

comment on column public.enrichment_jobs.cost is
  'Per-stage claude cost/token telemetry for this job, written by the runner. See the runner README for the cross-job aggregate query.';
