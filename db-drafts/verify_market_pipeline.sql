-- Verification for db-drafts/20260805120000_market_pipeline.sql.
--
-- Run against a disposable local Docker stack (`supabase start`), never
-- against the hosted project:
--
--   1. BEFORE applying the draft migration -> expect this to ERROR (red).
--      public.markets / market_id don't exist yet, so the setup inserts
--      below fail outright. That error IS the expected pre-migration state.
--   2. supabase db query --local --file db-drafts/20260805120000_market_pipeline.sql
--   3. AFTER applying it -> rerun this file -> expect every assertion to
--      print a `PASS:` notice and the script to finish with `ALL PASS`
--      (green). Any `FAIL:` line, or any *unexpected* error, means the
--      migration doesn't hold the invariants it's supposed to.
--
-- Zero side effects either way: everything happens inside one transaction
-- that rolls back at the end, so this file is safe to rerun as many times
-- as you like.

begin;

do $$
declare
  v_company_id uuid;
  v_market_id uuid;
begin
  insert into public.companies (name, domain) values ('Verify Co', 'verify.example')
    returning id into v_company_id;
  insert into public.markets (name) values ('Verify Market')
    returning id into v_market_id;

  -- 1. facts_one_parent: both parents set -> rejected
  begin
    insert into public.facts (company_id, market_id, section, text)
    values (v_company_id, v_market_id, 'leadership', 'both parents set');
    raise exception 'FAIL: fact with both company_id and market_id was accepted';
  exception
    when check_violation then
      raise notice 'PASS: fact with both parents rejected';
  end;

  -- 2. facts_one_parent: neither parent set -> rejected
  begin
    insert into public.facts (company_id, market_id, section, text)
    values (null, null, 'leadership', 'no parent set');
    raise exception 'FAIL: fact with neither company_id nor market_id was accepted';
  exception
    when check_violation then
      raise notice 'PASS: fact with neither parent rejected';
  end;

  -- 3. facts_section_valid: market-parented fact, company-only slug -> rejected
  begin
    insert into public.facts (market_id, section, text)
    values (v_market_id, 'leadership', 'company slug on a market fact');
    raise exception 'FAIL: market fact accepted a company-only section (leadership)';
  exception
    when check_violation then
      raise notice 'PASS: market fact rejected company-only section (leadership)';
  end;

  -- 4. facts_section_valid: company-parented fact, market-only slug -> rejected
  begin
    insert into public.facts (company_id, section, text)
    values (v_company_id, 'vendors', 'market slug on a company fact');
    raise exception 'FAIL: company fact accepted a market-only section (vendors)';
  exception
    when check_violation then
      raise notice 'PASS: company fact rejected market-only section (vendors)';
  end;

  -- 5. sanity: each parent's OWN slug still inserts cleanly
  insert into public.facts (company_id, section, text) values (v_company_id, 'leadership', 'valid company fact');
  insert into public.facts (market_id, section, text) values (v_market_id, 'vendors', 'valid market fact');
  raise notice 'PASS: valid company fact and valid market fact insert cleanly';

  -- 6. one active job per parent, both parents concurrently -> both accepted
  insert into public.enrichment_jobs (company_id, status) values (v_company_id, 'queued');
  insert into public.enrichment_jobs (market_id, status) values (v_market_id, 'queued');
  raise notice 'PASS: one active company job + one active market job coexist';

  -- 7. a second active job for the SAME market -> rejected
  begin
    insert into public.enrichment_jobs (market_id, status) values (v_market_id, 'queued');
    raise exception 'FAIL: a second active job for the same market was accepted';
  exception
    when unique_violation then
      raise notice 'PASS: second active market job rejected';
  end;

  -- 8. a second active job for the SAME company -> rejected (index parity check)
  begin
    insert into public.enrichment_jobs (company_id, status) values (v_company_id, 'queued');
    raise exception 'FAIL: a second active job for the same company was accepted';
  exception
    when unique_violation then
      raise notice 'PASS: second active company job rejected';
  end;

  raise notice 'ALL PASS: market pipeline verification';
end $$;

rollback;
