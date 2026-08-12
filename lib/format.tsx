// Ports crm-ui/index.html's small render helpers (statusPill, avatar, fmtDate)
// as components — the prototype's string-template functions become JSX.
import type { ReactNode } from "react";
import type { CompanyStatus } from "./supabase/database.types";

// "failed" and "partial" are pill-only states derived from the latest
// enrichment job, not companies.status values — the runner restores the
// company's own status on failure, and the job row carries the detail.
type PillStatus = CompanyStatus | "failed" | "partial" | "cancelled";

export const STATUS_LABEL: Record<PillStatus, string> = {
  ready: "Ready",
  in_progress: "In progress",
  queued: "Queued",
  failed: "Failed",
  partial: "Partial",
  cancelled: "Cancelled",
};

// Cancelled runs, same error-prefix contract as `partial:` below and for the
// same reason — enrichment_jobs.status has no 'cancelled' value (its check
// constraint is queued/running/done/failed), so a cancel lands as 'failed'
// carrying a sentinel note. Without this a deliberate cancel renders as a loud
// red "Failed", which reads as "something broke" for something the user chose.
//
// The `cancelled:` prefix (with the colon) is the contract; `error` is
// free-text that also carries genuine failure messages, so nothing looser
// counts — "job cancelled by the scheduler" must still read as a failure.
export const CANCELLED_PREFIX = "cancelled:";

export function isCancelled(job?: { status: string; error: string | null } | null): boolean {
  return job?.status === "failed" && (job.error ?? "").trimStart().startsWith(CANCELLED_PREFIX);
}

// Partial reports (topic-graph enrichment, runner spec §10): when one topic
// node dies, the runner finishes the job 'done' with the surviving sections'
// facts written, and records what was lost as a note in enrichment_jobs.error.
// Without this the company reads a plain green "Ready" and a report with a
// hole in it is indistinguishable from a complete one.
//
// The runner writes: `partial: <sections> failed; the rest of the report completed`
//
// The `partial:` prefix (with the colon) is the contract, and nothing less
// counts: `error` is a free-text column that also carries genuine failure
// messages and test-cleanup strings, so a looser prefix test would read
// "partial cleanup failed" as a partial report. The section LIST is parsed
// leniently on top of that — if only the tail wording drifts we still show the
// raw note rather than silently swallowing it.
export function parsePartial(job?: { status: string; error: string | null } | null): {
  sections: string[];
  note: string;
} | null {
  if (job?.status !== "done" || !job.error) return null;
  const note = job.error.trim();
  if (!/^partial:/i.test(note)) return null;
  const listed = note.match(/^partial:\s*(.+?)\s+failed\b/i);
  return { sections: listed ? listed[1].split(/,\s*/).filter(Boolean) : [], note };
}

// Spinner state (Task 7): in_progress-looking pill whenever the company is
// mid-brief OR has a queued/running enrichment_jobs row, even if the
// company row itself hasn't flipped to in_progress yet.
export function effectiveStatus(status: CompanyStatus, hasActiveJob: boolean): CompanyStatus {
  return hasActiveJob || status === "in_progress" ? "in_progress" : status;
}

export function StatusPill({ status, title }: { status: PillStatus; title?: string }) {
  return (
    <span className={`status ${status}`} title={title}>
      <span className="dot"></span>
      {STATUS_LABEL[status]}
    </span>
  );
}

// The one derivation of "what state is this company's brief in", given its
// LATEST enrichment job: failed → loud red; queued/running → spinner (a fresh
// run supersedes an older partial); done-but-partial → amber; otherwise the
// company's own status. The record page's rail reads this too, so failure
// surfacing can't drift between the two views.
// `job` is the newest job of ANY kind (it decides failed/active); `enrichJob`
// is the newest kind='enrich' job, which is the only thing that can be
// partial. They are separate arguments on purpose: the normal flow is
// Enrich → Review → Generate → Download, so a clean generate job is routinely
// newer than a partial enrich. Reading partial off `job` would blank the
// warning precisely as the user goes to download the PDF.
export function deriveBriefStatus(
  status: CompanyStatus,
  job?: { status: string; error: string | null } | null,
  enrichJob?: { status: string; error: string | null } | null
): PillStatus {
  // Before the plain `failed` test: a cancel IS a failed row, distinguished
  // only by its note (see isCancelled).
  if (isCancelled(job)) return "cancelled";
  if (job?.status === "failed") return "failed";
  const active = job?.status === "queued" || job?.status === "running";
  if (active) return "in_progress";
  if (parsePartial(enrichJob)) return "partial";
  return effectiveStatus(status, false);
}

// Pill for a company given its latest job and its latest enrichment.
export function CompanyStatusPill({
  status,
  job,
  enrichJob,
}: {
  status: CompanyStatus;
  job?: { status: string; error: string | null } | null;
  enrichJob?: { status: string; error: string | null } | null;
}) {
  const pill = deriveBriefStatus(status, job, enrichJob);
  if (pill === "failed") {
    // `||` (not ??): an empty-string error must still show the pill's fallback.
    return <StatusPill status="failed" title={job?.error || "unknown error"} />;
  }
  if (pill === "partial") {
    return <StatusPill status="partial" title={parsePartial(enrichJob)!.note} />;
  }
  return <StatusPill status={pill} />;
}

const AVATAR_HUES = [
  "linear-gradient(135deg,#2a78d6,#7fb0e8)",
  "linear-gradient(135deg,#4a3aa7,#8f83d9)",
  "linear-gradient(135deg,#1a8f68,#5cc39e)",
  "linear-gradient(135deg,#c46a1b,#e8a35c)",
];

function avatarBg(id: string) {
  const sum = [...id].reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_HUES[sum % AVATAR_HUES.length];
}

export function Avatar({ name, id }: { name: string; id: string }) {
  return (
    <span className="avatar" style={{ background: avatarBg(id) }}>
      {name[0]}
    </span>
  );
}

export function fmtDate(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Ported 1:1 from crm-ui/index.html's money()/isDated() — used by the
// markets pages' KPI cards and bar chart.
export function money(v: number) {
  return "$" + (v >= 100 ? Math.round(v) : v.toFixed(1)) + "B";
}

export function isDated(year: number) {
  return new Date().getFullYear() - year >= 3;
}

// Shared atoms of the two record pages (companies/[id], markets/[id]) —
// previously defined verbatim in both. Structural SrcLike covers the DB's
// SourceRow (nullable title/year) and markets-data's MarketSource (optional).
export type SrcLike = { publisher: string; title?: string | null; url: string; year?: number | null };

export function Attr({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="attr">
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}

export function SrcChip({ source }: { source: SrcLike }) {
  const tip = `${source.title || "Source"} — ${source.publisher}${source.year ? `, ${source.year}` : ""}`;
  return (
    <button className="src" data-url={source.url} data-tip={tip}>
      <span className="src-dot">{source.publisher[0]}</span>
      {source.publisher}
    </button>
  );
}

export function EmptyState({ what }: { what: string }) {
  return (
    <div className="empty">
      Nothing found — &ldquo;{what}&rdquo; was checked and came back empty. That&rsquo;s a valid
      result, not an error.
    </div>
  );
}
