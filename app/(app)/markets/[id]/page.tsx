import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  Avatar,
  StatusPill,
  STATUS_LABEL,
  effectiveStatus,
  fmtDate,
  money,
  isDated,
  Attr,
  SrcChip,
  EmptyState,
} from "@/lib/format";
import { markets, primaryTam, collectSources, type MarketFact, type MarketSource } from "@/lib/markets-data";
import RealtimeRefresh from "@/lib/realtime";
import type { FactSection, FactStatus } from "@/lib/supabase/database.types";
import { lastFactEvent, narrativeIsFresh } from "@/lib/pdf/report";
import { setFactStatus, approveFact, denyFact, researchMarket, generateDeck, addVendorAsCompany } from "./actions";

// UUID dispatch (2026-08-05 market pipeline, PLAN.json task 1 scope note):
// the spec explicitly defers a `/markets` LIST rewrite, so the 3 existing
// static-data slugs (denials-management etc.) keep rendering the unchanged
// StaticMarketPage below — a real market only exists once one is actually
// created (seed/SQL for now). A UUID id queries the new `markets` table.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MarketPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return <StaticMarketPage id={id} />;

  const { view: viewParam } = await searchParams;
  const view: View = viewParam === "source" || viewParam === "history" ? viewParam : "deck";
  return <DbMarketPage id={id} view={view} />;
}

// ================================================================
// DB-backed record page — modeled on app/(app)/companies/[id]/page.tsx.
// Views: Deck / Source / History (spec §8), keyed off the market's 9
// sections (spec §4) instead of REPORT_SECTIONS.
// ================================================================

type View = "deck" | "source" | "history";

type MarketSectionSlug =
  | "definition"
  | "market_size"
  | "segmentation"
  | "vendors"
  | "deals"
  | "challenges"
  | "personas"
  | "processes"
  | "regulatory";

const MARKET_SECTIONS: { slug: MarketSectionSlug; title: string; whatIfEmpty: string }[] = [
  { slug: "definition", title: "Market Definition & Scope", whatIfEmpty: "the market's scope and boundaries" },
  { slug: "market_size", title: "Market Size", whatIfEmpty: "market sizing estimates" },
  { slug: "segmentation", title: "Segmentation", whatIfEmpty: "segmentation data" },
  { slug: "vendors", title: "Competitive Landscape", whatIfEmpty: "vendors and competitors" },
  { slug: "deals", title: "Recent Deals", whatIfEmpty: "recent M&A and funding deals" },
  { slug: "challenges", title: "Challenges", whatIfEmpty: "market challenges" },
  { slug: "personas", title: "Buyer Personas", whatIfEmpty: "buyer personas" },
  { slug: "processes", title: "Key Processes", whatIfEmpty: "key buying/operational processes" },
  { slug: "regulatory", title: "Regulatory Snapshot", whatIfEmpty: "regulation shaping this market" },
];

function marketSectionLabel(slug: string) {
  return MARKET_SECTIONS.find((s) => s.slug === slug)?.title ?? slug;
}

// Shape the runner writes on a vendors/'player' fact (spec §8, last bullet).
// Only the fields the "Add to company queue" button needs; anything else in
// stats (e.g. a non-player 'trend' fact's own shape) is untyped here.
type VendorPlayerStats = { type?: string; name?: string; domain?: string; tier?: string; why?: string };

type MarketFactRow = {
  id: string;
  section: FactSection;
  text: string;
  fact_date: string | null;
  status: FactStatus;
  reviewed_at: string | null;
  created_at: string;
  stats: VendorPlayerStats | null;
  sources: { publisher: string; title: string | null; url: string; year: number | null }[];
};

async function DbMarketPage({ id, view }: { id: string; view: View }) {
  const supabase = await createClient();

  const [{ data: market }, { data: facts }, { data: jobs }] = await Promise.all([
    supabase.from("markets").select("*").eq("id", id).maybeSingle(),
    // Unfiltered by status — History needs every fact ever found. No
    // section filter needed either: facts_section_valid guarantees every
    // market-parented row is already one of the 9 spec §4 slugs.
    supabase
      .from("facts")
      .select("id, section, text, fact_date, status, reviewed_at, created_at, stats, sources(publisher, title, url, year)")
      .eq("market_id", id)
      .order("created_at"),
    // Latest job (any kind/status) drives the pill, same as the company page.
    supabase
      .from("enrichment_jobs")
      .select("status, error")
      .eq("market_id", id)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  if (!market) notFound();

  const latestJob = (jobs ?? [])[0] ?? null;
  const jobFailed = latestJob?.status === "failed";
  const jobActive = latestJob?.status === "queued" || latestJob?.status === "running";
  // Unlike the company page, "partial" isn't parsed out of a job's error
  // string — the migration gives markets their own `partial_sections`
  // column (spec §3.3), written directly by the runner on the market row.
  const isPartial = !jobActive && !jobFailed && (market.partial_sections?.length ?? 0) > 0;
  const pillStatus = jobFailed
    ? "failed"
    : jobActive
      ? "in_progress"
      : isPartial
        ? "partial"
        : effectiveStatus(market.status, false);

  // The scout writes `categories` once vocabulary is fixed (spec §3.1) — the
  // closest DB-column equivalent to the company page's `tldr` as a "has this
  // ever completed a research pass" signal. Still false while a
  // scope_question is outstanding (the scout stopped before fixing
  // vocabulary), which is correct: Download/Generate must stay locked until
  // an actual research pass lands facts.
  const hasBeenResearched = Boolean(market.categories?.length);

  let pendingReview = 0;
  const bySection = new Map<MarketSectionSlug, MarketFactRow[]>();
  const historyBySection = new Map<MarketSectionSlug, MarketFactRow[]>();
  for (const fact of (facts ?? []) as unknown as MarketFactRow[]) {
    const slug = fact.section as MarketSectionSlug; // DB constraint guarantees one of the 9 market slugs
    const hist = historyBySection.get(slug) ?? [];
    hist.push(fact);
    historyBySection.set(slug, hist);
    if (fact.status !== "removed") {
      if (!fact.reviewed_at) pendingReview += 1;
      const included = bySection.get(slug) ?? [];
      included.push(fact);
      bySection.set(slug, included);
    }
  }

  // Deck-freshness watermark — same shared definition as the company PDF's
  // narrativeFresh (lib/pdf/report.ts): the deck is a generated artifact,
  // current iff deck_spec.generated_at is at/after the latest fact event.
  const deckSpec = market.deck_spec as { generated_at?: string } | null;
  const allFacts = [...historyBySection.values()].flat();
  const deckFresh = narrativeIsFresh(deckSpec?.generated_at, lastFactEvent(allFacts));

  return (
    <>
      <RealtimeRefresh marketId={market.id} />
      <div className="toolbar">
        <span className="crumbs">
          <button data-href="/markets">Markets</button> <span>/</span>{" "}
          <span style={{ color: "var(--ink)" }}>{market.name}</span>
        </span>
        <span className="spacer"></span>
        <form>
          <button
            type="submit"
            className={hasBeenResearched ? "btn" : "btn primary"}
            formAction={researchMarket.bind(null, market.id)}
          >
            Research
          </button>
        </form>
        {!hasBeenResearched ? (
          <button type="button" className="btn" disabled aria-disabled="true" title="Research this market first">
            Download deck
          </button>
        ) : pendingReview === 0 && deckFresh ? (
          // ponytail: deck_path / signed-URL wiring belongs to the runner-side
          // companion task (spec §7.5 — the 'market-decks' Storage bucket
          // doesn't exist yet). deck_path existing is the right signal, but
          // there's no route to point a real link at yet, so this stays a
          // disabled placeholder rather than a link to a 404.
          <button
            type="button"
            className="btn"
            disabled
            aria-disabled="true"
            title={
              market.deck_path
                ? "Deck ready — download ships with the runner-side task"
                : "Deck built — waiting on the runner to upload the file"
            }
          >
            Download deck
          </button>
        ) : pendingReview === 0 ? (
          <>
            <form>
              <button
                type="submit"
                className="btn primary"
                formAction={generateDeck.bind(null, market.id)}
                disabled={jobActive}
              >
                {jobActive ? "Working…" : "Generate deck"}
              </button>
            </form>
            <button type="button" className="btn" disabled aria-disabled="true" title="Generate the deck first">
              Download deck
            </button>
          </>
        ) : (
          // Review gate popup — native Popover API, same pattern as the
          // company page (spec §2: "identical" review gate).
          <>
            <button type="button" className="btn primary" popoverTarget="review-gate-pop">
              Download deck
            </button>
            <div popover="auto" id="review-gate-pop" className="gate-dialog">
              <h3>Review suggested sources first</h3>
              <p>
                Research found {pendingReview} suggested source{pendingReview === 1 ? "" : "s"} that{" "}
                {pendingReview === 1 ? "hasn't" : "haven't"} been reviewed yet. Approve or deny each one in
                the Source view, then generate the deck — it only uses sources you approve.
              </p>
              <div className="gate-actions">
                <button type="button" className="btn" popoverTarget="review-gate-pop" popoverTargetAction="hide">
                  Close
                </button>
                <a className="btn primary" href={`/markets/${market.id}?view=source`}>
                  Review sources
                </a>
              </div>
            </div>
          </>
        )}
        <StatusPill
          status={pillStatus}
          title={
            jobFailed
              ? latestJob?.error || "unknown error"
              : isPartial
                ? `${market.partial_sections!.join(", ")} failed; the rest of the assessment completed`
                : undefined
          }
        />
      </div>
      <div className="scroll">
        <div className="rec-head">
          <Avatar name={market.name} id={market.id} />
          <div>
            <h1>{market.name}</h1>
            <div className="sub">
              <span>{market.geography}</span>
              {market.categories?.map((c) => (
                <span key={c} className="pill">
                  {c}
                </span>
              ))}
            </div>
          </div>
          <ViewTabsDb marketId={market.id} view={view} />
        </div>
        <div className="rec-body">
          <div className="rail">
            <h4>Record details</h4>
            <Attr k="Geography" v={market.geography} />
            <Attr k="Categories" v={market.categories?.join(", ") || "—"} />
            <Attr k="Customer org type" v={market.customer_org_type || "—"} />
            <Attr k="Coverage outlook" v={market.coverage_outlook || "—"} />
            <Attr k="Assessment status" v={STATUS_LABEL[pillStatus]} />
            <Attr k="Last updated" v={fmtDate(market.updated_at)} />
          </div>
          <div className="content">
            {/* Scope check (spec §3.1): the scout stopped and asked instead
                of guessing. Renders above everything else, on every view. */}
            {market.scope_question && (
              <div className="note" data-testid="scope-question">
                <div>
                  <strong>Scope check:</strong> {market.scope_question}
                  <form style={{ marginTop: 8, display: "flex", gap: 8 }}>
                    <input
                      type="text"
                      name="scope"
                      placeholder="Refine the scope…"
                      style={{
                        flex: 1,
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        padding: "5px 8px",
                        background: "var(--bg)",
                      }}
                    />
                    <button type="submit" className="btn primary" formAction={researchMarket.bind(null, market.id)}>
                      Re-run Research
                    </button>
                  </form>
                </div>
              </div>
            )}
            {/* Loud failure (loud-failures rule): one topic node died but the
                other eight merged and the job completed (spec §3.3). Read
                directly off markets.partial_sections, not a parsed job.error
                string — the market row IS the record of what's missing. */}
            {isPartial && (
              <div className="empty" data-testid="partial-report">
                <strong>This assessment is incomplete.</strong>{" "}
                Research failed for{" "}
                <strong>{market.partial_sections!.map(marketSectionLabel).join(", ")}</strong>. Everything else
                completed normally. Re-run Research to try the missing{" "}
                {market.partial_sections!.length === 1 ? "section" : "sections"} again.
              </div>
            )}
            {view === "deck" && (
              <DeckPane
                marketId={market.id}
                hasBeenResearched={hasBeenResearched}
                pendingReview={pendingReview}
                deckFresh={deckFresh}
                jobActive={jobActive}
                coverageNote={market.coverage_note}
              />
            )}
            {(view === "history" || view === "source") && (
              <>
                {view === "history" && (
                  <div className="note">
                    Every fact ever found for this market — nothing is deleted. Items removed from the
                    deck are still shown here, marked below.
                  </div>
                )}
                {MARKET_SECTIONS.map((section) => (
                  <DeckSectionCard
                    key={section.slug}
                    marketId={market.id}
                    title={section.title}
                    items={(view === "history" ? historyBySection : bySection).get(section.slug) ?? []}
                    whatIfEmpty={section.whatIfEmpty}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function ViewTabsDb({ marketId, view }: { marketId: string; view: View }) {
  return (
    <div className="tag-row">
      <button className={`tag ${view === "deck" ? "on" : ""}`} data-href={`/markets/${marketId}`}>
        Deck
      </button>
      <button className={`tag ${view === "source" ? "on" : ""}`} data-href={`/markets/${marketId}?view=source`}>
        Source
      </button>
      <button className={`tag ${view === "history" ? "on" : ""}`} data-href={`/markets/${marketId}?view=history`}>
        History
      </button>
    </div>
  );
}

function DeckPane({
  marketId,
  hasBeenResearched,
  pendingReview,
  deckFresh,
  jobActive,
  coverageNote,
}: {
  marketId: string;
  hasBeenResearched: boolean;
  pendingReview: number;
  deckFresh: boolean;
  jobActive: boolean;
  coverageNote: string | null;
}) {
  return (
    <>
      {/* Persistent honesty banner (spec §8) — the Deck view specifically,
          not tucked into a tooltip, and not shown on Source/History. */}
      {coverageNote && (
        <div className="note" data-testid="coverage-note">
          ⚠ {coverageNote}
        </div>
      )}
      {!hasBeenResearched ? (
        <div className="empty">No deck yet — click Research to gather this market&rsquo;s data.</div>
      ) : pendingReview > 0 ? (
        <div className="empty">
          {pendingReview} suggested source{pendingReview === 1 ? "" : "s"} to review — approve or deny each in
          the <button className="tag" data-href={`/markets/${marketId}?view=source`}>Source</button> view, then
          generate the deck.
        </div>
      ) : !deckFresh ? (
        <div className="empty">
          {jobActive ? (
            <>Generating the deck — it will appear here when the runner finishes.</>
          ) : (
            <>
              Sources reviewed — generate the deck to build it from your approved sources.{" "}
              <form style={{ display: "inline-flex" }}>
                <button type="submit" className="btn primary" formAction={generateDeck.bind(null, marketId)}>
                  Generate deck
                </button>
              </form>
            </>
          )}
        </div>
      ) : (
        <div className="empty">Deck generated — the download link ships with the runner-side companion task.</div>
      )}
    </>
  );
}

function DeckSectionCard({
  marketId,
  title,
  items,
  whatIfEmpty,
}: {
  marketId: string;
  title: string;
  items: MarketFactRow[];
  whatIfEmpty: string;
}) {
  return (
    <div className="card">
      <h3>
        {title} <span className="count">{items.length || ""}</span>
      </h3>
      {items.length ? (
        items.map((item) => <DeckItemRow key={item.id} item={item} marketId={marketId} />)
      ) : (
        <EmptyState what={whatIfEmpty} />
      )}
    </div>
  );
}

function DeckItemRow({ item, marketId }: { item: MarketFactRow; marketId: string }) {
  const removed = item.status === "removed";
  // Vendor sourcing (spec §8, last bullet): a 'vendors' fact the runner
  // tagged stats.type='player' already carries a candidate company's
  // name/domain — surface an "Add to company queue" button right on it.
  // Not offered on a removed fact (curated out of the assessment).
  const vendor = item.section === "vendors" && !removed ? item.stats : null;
  const isPlayer = vendor?.type === "player" && vendor.name && vendor.domain;
  return (
    <div className={`item${removed ? " removed" : ""}`}>
      <div className="row">
        <div className="txt">{item.text}</div>
        {item.fact_date && <div className="date">{fmtDate(item.fact_date)}</div>}
      </div>
      {item.sources.length > 0 && (
        <div className="srcs">
          {item.sources.map((source, i) => (
            <SrcChip key={i} source={source} />
          ))}
        </div>
      )}
      {isPlayer && (
        <div className="sub" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span>
            <b>{vendor!.name}</b> · {vendor!.domain}
            {vendor!.tier ? ` · ${vendor!.tier}` : ""}
            {vendor!.why ? ` — ${vendor!.why}` : ""}
          </span>
          <form>
            <button type="submit" className="btn" formAction={addVendorAsCompany.bind(null, marketId, item.id)}>
              Add to company queue
            </button>
          </form>
        </div>
      )}
      {removed ? (
        <div className="fact-actions">
          <span className="removed-badge">Removed from deck</span>
          <DeckFactStatusButton factId={item.id} to="included" from="removed" label="Restore" />
        </div>
      ) : !item.reviewed_at ? (
        <div className="fact-actions">
          <span className="suggested-badge">Suggested</span>
          <form>
            <button type="submit" className="btn approve" formAction={approveFact.bind(null, item.id)}>
              Approve
            </button>
          </form>
          <form>
            <button type="submit" className="btn reject" formAction={denyFact.bind(null, item.id)}>
              Deny
            </button>
          </form>
        </div>
      ) : (
        <div className="fact-actions">
          <DeckFactStatusButton factId={item.id} to="removed" from="included" label="Remove from deck" />
        </div>
      )}
    </div>
  );
}

function DeckFactStatusButton({
  factId,
  to,
  from,
  label,
}: {
  factId: string;
  to: "included" | "removed";
  from: "included" | "removed";
  label: string;
}) {
  return (
    <form>
      <button
        type="submit"
        className={`btn ${to === "included" ? "approve" : "reject"}`}
        formAction={setFactStatus.bind(null, factId, to, from)}
      >
        {label}
      </button>
    </form>
  );
}

// ================================================================
// Static sample-data page — UNCHANGED from the pre-pipeline version, just
// moved into its own function so the UUID dispatch above can keep both
// paths in one file (PLAN.json task 1 scope note: the spec explicitly
// defers a `/markets` list rewrite, so lib/markets-data.ts's 3 sample slugs
// keep working exactly as before — this is what keeps tests/markets.spec.ts
// green with zero changes to its own expectations).
// ================================================================

const CAT = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)"];
const CAT_INK = ["#fff", "#17171c", "#17171c", "#fff", "#fff", "#fff"];
const MATURITY_STAGES = ["emerging", "growth", "mature", "consolidating"] as const;

async function StaticMarketPage({ id }: { id: string }) {
  const m = markets.find((x) => x.id === id);
  if (!m) notFound();

  const tam = primaryTam(m);
  const maxTam = Math.max(...m.tam_estimates.map((e) => e.value_usd_b));
  const samPct = m.sam ? Math.round((m.sam.value_usd_b / tam.value_usd_b) * 100) : null;
  const collected = collectSources(m);

  return (
    <>
      <div className="toolbar">
        <span className="crumbs">
          <button data-href="/markets">Markets</button> <span>/</span>{" "}
          <span style={{ color: "var(--ink)" }}>{m.name}</span>
        </span>
        <span className="spacer"></span>
        <StatusPill status={m.status} />
      </div>
      <div className="scroll">
        <div className="rec-head">
          <Avatar name={m.name} id={m.id} />
          <div>
            <h1>{m.name}</h1>
            <div className="sub">
              {m.tags.map((t) => (
                <span key={t} className="pill">
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="rec-body">
          <div className="rail">
            <h4>Record details</h4>
            <Attr k="Industry tags" v={m.tags.join(", ")} />
            <Attr k="Maturity" v={<span style={{ textTransform: "capitalize" }}>{m.dynamics.maturity}</span>} />
            <Attr
              k="Primary TAM"
              v={
                <>
                  {money(tam.value_usd_b)}{" "}
                  <span style={{ color: "var(--ink-3)" }}>
                    ({tam.publisher}, {tam.year})
                  </span>
                </>
              }
            />
            <Attr k="Growth" v={`${m.cagr.rate}% CAGR ${m.cagr.window}`} />
            <Attr k="Assessment status" v={STATUS_LABEL[m.status]} />
            <Attr k="Last updated" v={fmtDate(m.updated_at)} />
            <Attr k="Sources cited" v={String(collected.length)} />
          </div>
          <div className="content">
            {m.coverage_note && <div className="note">⚠ {m.coverage_note}</div>}

            <div className="kpis">
              <div className="card kpi">
                <div className="k">TAM</div>
                <div className="v">{money(tam.value_usd_b)}</div>
                <div className="sub">
                  per {tam.publisher}, {tam.year}
                  {isDated(tam.year) && <span className="dated">Dated</span>}
                </div>
                <SrcRow sources={[tam]} />
              </div>
              <div className="card kpi">
                <div className="k">Growth rate</div>
                <div className="v">
                  <span className="up">▲</span>
                  {m.cagr.rate}%
                </div>
                <div className="sub">
                  CAGR {m.cagr.window} per {m.cagr.publisher}
                </div>
                <SrcRow sources={[{ publisher: m.cagr.publisher, url: m.cagr.url, title: "CAGR source" }]} />
              </div>
              <div className="card kpi">
                <div className="k">SAM</div>
                {m.sam ? (
                  <>
                    <div className="v">{money(m.sam.value_usd_b)}</div>
                    <div className="sub">{m.sam.basis}</div>
                    <div className="meter" data-tip={`SAM is ~${samPct}% of the primary TAM estimate`}>
                      <i style={{ width: `${samPct}%` }}></i>
                    </div>
                    <div className="sub" style={{ margin: 0 }}>
                      ~{samPct}% of primary TAM
                    </div>
                    <SrcRow sources={[m.sam]} />
                  </>
                ) : (
                  <div className="sub" style={{ marginTop: 6 }}>
                    Not computed — SAM is only produced when the request comes from a specific
                    company&rsquo;s viewpoint.
                  </div>
                )}
              </div>
            </div>

            <div className="card">
              <h3>Market definition &amp; scope</h3>
              <div className="cols">
                <div>
                  <h5>Includes</h5>
                  <div>{m.definition.includes}</div>
                </div>
                <div>
                  <h5>Excludes</h5>
                  <div>{m.definition.excludes}</div>
                </div>
              </div>
            </div>

            <div className="card">
              <h3>
                Market size — estimates side by side <span className="count">{m.tam_estimates.length}</span>
              </h3>
              <div className="barchart">
                {m.tam_estimates.map((e, i) => (
                  <div className="barrow" key={i}>
                    <div className="lbl">
                      <b>{e.publisher}</b> · {e.year}
                      {isDated(e.year) && <span className="dated">Dated</span>}
                    </div>
                    <div className="track" data-tip={`${money(e.value_usd_b)} — ${e.publisher}, ${e.year}`}>
                      <i className="fill" style={{ width: `${Math.round((e.value_usd_b / maxTam) * 100)}%` }}></i>
                    </div>
                    <span className="val">{money(e.value_usd_b)}</span>
                    <SrcChip source={e} />
                  </div>
                ))}
              </div>
              <div className="axis-note">Sources disagree on scope; each estimate is cited rather than averaged.</div>
            </div>

            <div className="card">
              <h3>Growth</h3>
              <div className="cols">
                <div>
                  <h5>Drivers</h5>
                  {m.drivers.length ? (
                    m.drivers.map((it, i) => <ItemRow key={i} item={it} />)
                  ) : (
                    <EmptyState what="growth drivers" />
                  )}
                </div>
                <div>
                  <h5>Restraints</h5>
                  {m.restraints.length ? (
                    m.restraints.map((it, i) => <ItemRow key={i} item={it} />)
                  ) : (
                    <EmptyState what="restraints" />
                  )}
                </div>
              </div>
            </div>

            <div className="card">
              <h3>Segmentation</h3>
              {m.segmentation.map((dim, di) => (
                <div className="seg-dim" key={di}>
                  <div className="seg-head">
                    <span className="dim">{dim.dimension}</span>
                    <SrcChip source={{ ...dim.source, title: dim.dimension }} />
                  </div>
                  <div className="stack">
                    {dim.segments.map((s, i) => (
                      <i
                        key={i}
                        style={{ width: `${s.share}%`, background: CAT[i], color: CAT_INK[i] }}
                        data-tip={`${s.label} — ${s.share}%`}
                      >
                        {s.share >= 14 ? `${s.share}%` : ""}
                      </i>
                    ))}
                  </div>
                  <div className="legend">
                    {dim.segments.map((s, i) => (
                      <span key={i}>
                        <span className="sw" style={{ background: CAT[i] }}></span>
                        {s.label} <b>{s.share}%</b>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="card">
              <h3>Competitive landscape</h3>
              <div className="land">
                <ChipGroup label="Leaders" items={m.players.leaders} />
                <ChipGroup label="Challengers" items={m.players.challengers} />
                <ChipGroup label="Recent entrants" items={m.players.entrants} />
              </div>
              <h5>Recent M&amp;A &amp; funding</h5>
              {m.deals.length ? m.deals.map((d, i) => <ItemRow key={i} item={d} />) : <EmptyState what="recent deals" />}
            </div>

            <div className="card">
              <h3>Market dynamics</h3>
              <h5>Maturity stage</h5>
              <div className="steps">
                {MATURITY_STAGES.map((s) => (
                  <div
                    key={s}
                    className={`step ${s === m.dynamics.maturity ? "on" : ""}`}
                    style={{ textTransform: "capitalize" }}
                  >
                    {s}
                  </div>
                ))}
              </div>
              <div className="cols" style={{ marginTop: 12 }}>
                <div>
                  <h5>Pricing &amp; business models</h5>
                  <div className="chips">
                    {m.dynamics.pricing.map((p, i) => (
                      <span key={i} className="chip">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <h5>Adoption / penetration</h5>
                  <ItemRow item={{ text: m.dynamics.adoption.text, sources: [m.dynamics.adoption.source] }} />
                </div>
              </div>
            </div>

            <SectionCard title="Regulatory snapshot" items={m.regulatory} whatIfEmpty="regulation shaping this market" />

            <div className="card">
              <h3>
                Sources <span className="count">{collected.length}</span>
              </h3>
              <ol className="sources">
                {collected.map((s, i) => (
                  <li key={i}>
                    <span className="t">{s.publisher}</span> — {s.title || "source"}
                    {s.year ? ` (${s.year})` : ""}
                    <button className="link-chip" data-url={s.url} data-tip="Open in reading pane">
                      open ↗
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function ChipGroup({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <h5>{label}</h5>
      <div className="chips">
        {items.map((p) => (
          <span key={p} className="chip">
            {p}
          </span>
        ))}
      </div>
    </div>
  );
}

function SectionCard({ title, items, whatIfEmpty }: { title: string; items: MarketFact[]; whatIfEmpty: string }) {
  return (
    <div className="card">
      <h3>
        {title} <span className="count">{items.length || ""}</span>
      </h3>
      {items.length ? items.map((item, i) => <ItemRow key={i} item={item} />) : <EmptyState what={whatIfEmpty} />}
    </div>
  );
}

function ItemRow({ item }: { item: MarketFact }) {
  return (
    <div className="item">
      <div className="row">
        <div className="txt">{item.text}</div>
        {item.date && <div className="date">{fmtDate(item.date)}</div>}
      </div>
      {item.sources.length > 0 && (
        <div className="srcs">
          {item.sources.map((source, i) => (
            <SrcChip key={i} source={source} />
          ))}
        </div>
      )}
    </div>
  );
}

function SrcRow({ sources }: { sources: MarketSource[] }) {
  if (!sources.length) return null;
  return (
    <div className="srcs">
      {sources.map((s, i) => (
        <SrcChip key={i} source={s} />
      ))}
    </div>
  );
}
