"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Client-fetched, not server-rendered: this badge lives in the shared
// layout, so a server-side read here (cookies() via the server Supabase
// client) would force every route nested under (app)/layout.tsx — including
// /markets, which has no data of its own — to render dynamically instead of
// prefetching. Fetching client-side (same browser client lib/realtime.tsx
// already uses) keeps the layout static; the count just pops in a moment
// after hydration instead of blocking the shell.
export default function CompaniesCount() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .from("companies")
      .select("*", { count: "exact", head: true })
      .then(({ count }) => {
        if (!cancelled) setCount(count ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <>{count ?? ""}</>;
}
