-- Market assessment pipeline (2026-07-23 spec): markets get the same
-- Research -> suggested sources -> review -> Generate -> Download pipeline
-- companies already have, by reusing facts/sources/enrichment_jobs as a
-- second parent rather than forking a parallel market_facts tree. See
-- docs/specs/2026-07-23-market-assessment-pipeline.md §4.
--
-- DRAFT ONLY. supabase/migrations/ is write-blocked in this worktree; this
-- file lives in db-drafts/ until Carter copies it in by hand (see the `cp`
-- command at the end of this comment block, and PR/task notes).
--
--   cp db-drafts/20260805120000_market_pipeline.sql supabase/migrations/20260805120000_market_pipeline.sql
--
-- Always run `supabase migration list` (compares local vs. hosted) before any
-- real `supabase db push`. Never push straight from this worktree.

begin;

-- ============ markets ============
create table public.markets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  geography text not null default 'US',
  parent_market text,
  includes text,
  excludes text,
  categories text[], -- exactly 3; the shared vocabulary the scout fixes
  customer_org_type text,
  coverage_outlook text check (coverage_outlook in ('good', 'thin', 'very thin')),
  coverage_note text, -- rendered; what free sources could not supply
  scope_question text, -- set when the scout stopped to ask (spec §3.1)
  partial_sections text[], -- topic nodes that failed this run
  status text not null default 'queued' check (status in ('queued', 'in_progress', 'ready')),
  deck_spec jsonb, -- { tokens, per_slide, charts, logos, generated_at }
  deck_path text, -- Storage object key for the built .pptx (bucket: market-decks)
  updated_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

-- Reuse the existing trigger function (companies_updated_at) rather than
-- writing a second copy of the same three-line body.
create trigger markets_updated_at
  before update on public.markets
  for each row execute function public.set_updated_at();

-- ============ facts: second possible parent ============
alter table public.facts
  add column market_id uuid references public.markets (id) on delete cascade,
  alter column company_id drop not null;

alter table public.facts add constraint facts_one_parent
  check ((company_id is null) <> (market_id is null));

-- The section enum becomes parent-dependent. Company branch = the 8 slugs
-- actually live in facts_section_check today (20260720120000_pdf_pivot...);
-- 'money'/'regulatory' are NOT resurrected here — that migration retired
-- them and no row has used either since. Market branch = spec §4's 9 slugs
-- verbatim. Note 'segmentation' and 'regulatory' exist on BOTH sides with
-- different meanings — safe here because the parent column disambiguates,
-- but every query that buckets facts by section must also filter on
-- company_id/market_id (spec §4, §12.3).
alter table public.facts drop constraint facts_section_check;
alter table public.facts add constraint facts_section_valid check (
  (company_id is not null and section in (
     'leadership', 'acquisitions_partnerships', 'news', 'financials',
     'growth_signals', 'risk_flags', 'segmentation', 'market_sizing'))
  or (market_id is not null and section in (
     'definition', 'market_size', 'segmentation', 'vendors', 'deals',
     'challenges', 'personas', 'processes', 'regulatory'))
);

-- Index parity with the company side (facts_company_id_idx,
-- facts_company_section_date_idx).
create index facts_market_id_idx on public.facts (market_id);
create index facts_market_section_date_idx
  on public.facts (market_id, section, fact_date desc);

-- ============ enrichment_jobs: second possible parent ============
alter table public.enrichment_jobs
  add column market_id uuid references public.markets (id) on delete cascade,
  alter column company_id drop not null;

alter table public.enrichment_jobs add constraint enrichment_jobs_one_parent
  check ((company_id is null) <> (market_id is null));

-- The single active-job-per-company unique index (20260722120000) becomes
-- two partial indexes, one per parent column, so a company job and a market
-- job never contend for the same slot but each parent still gets at most one
-- active (queued|running) job of its own.
drop index if exists public.enrichment_jobs_one_active_per_company;

create unique index enrichment_jobs_one_active_per_company
  on public.enrichment_jobs (company_id)
  where status in ('queued', 'running') and company_id is not null;

create unique index enrichment_jobs_one_active_per_market
  on public.enrichment_jobs (market_id)
  where status in ('queued', 'running') and market_id is not null;

create index enrichment_jobs_market_id_idx on public.enrichment_jobs (market_id);

-- ============ RLS ============
-- Mirrors companies' original policies verbatim (authenticated read / insert
-- / enricher update) — NOT the per-user-runner "requester update" variant,
-- which is jobs-specific and untouched by this migration.
alter table public.markets enable row level security;
revoke all on public.markets from anon;

create policy "authenticated read" on public.markets for select to authenticated using (true);
create policy "authenticated insert" on public.markets for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "enricher update" on public.markets for update to authenticated
  using ((select can_enrich from public.profiles where id = (select auth.uid())));

-- No delete policy in v1, matching companies.
-- No new policies needed on facts/sources/enrichment_jobs: their existing
-- can_enrich-gated policies are parent-agnostic already (they never
-- reference company_id/market_id).

-- ============ Realtime ============
alter publication supabase_realtime add table public.markets;

commit;
