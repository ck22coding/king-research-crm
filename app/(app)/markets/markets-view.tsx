"use client";

import { useSearchParams } from "next/navigation";
import MarketsTable from "./markets-table";
import DeckView from "./deck-view";
import type { Market } from "@/lib/markets-data";

// Reads ?view=deck on the client instead of the page reading the server
// `searchParams` prop. A server-side searchParams read forces the whole
// route to render per-request (no static shell, no full-content prefetch)
// even though the underlying data is a static array — moving it here lets
// page.tsx stay a plain static component instead.
export default function MarketsView({ markets }: { markets: Market[] }) {
  const searchParams = useSearchParams();
  if (searchParams.get("view") === "deck") return <DeckView />;
  return <MarketsTable markets={markets} />;
}
