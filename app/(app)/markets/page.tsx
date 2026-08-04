import { Suspense } from "react";
import { markets } from "@/lib/markets-data";
import MarketsTable from "./markets-table";
import MarketsView from "./markets-view";

// Server component: the whole array is passed to the client filter
// component in one shot — no fetch, it's static sample data (BUILD.md,
// no markets table in v1). No searchParams read here (that forces dynamic,
// per-request rendering even for static data) — the ?view=deck swap moved
// to MarketsView, a client component that reads the URL with
// useSearchParams instead, so this page stays fully static and eligible
// for build-time prerendering + full-content prefetch. The Suspense
// fallback renders the default (table) view, which is also what a static
// build produces for a plain /markets visit — deck view only flashes the
// table briefly on hydration.
export default function MarketsPage() {
  return (
    <Suspense fallback={<MarketsTable markets={markets} />}>
      <MarketsView markets={markets} />
    </Suspense>
  );
}
