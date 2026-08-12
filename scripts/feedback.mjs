#!/usr/bin/env node
// Drain the sidebar feedback queue.
//
//   npm run feedback            list open items, oldest first
//   npm run feedback -- --all   include the resolved ones
//   npm run feedback -- done 3f2a9c11 8b04           mark those resolved
//
// Runs under the service role because the table's RLS scopes reads to the
// author — the maintainer view is exactly the one that has to bypass it.
// ids are matched on any unique leading chunk, so you can copy the short
// form the list prints.
import { createClient } from "@supabase/supabase-js";
import path from "node:path";

const ENV = path.join(import.meta.dirname, "..", ".env.local");
try {
  process.loadEnvFile(ENV);
} catch {
  console.error(`No ${ENV} — run this from a checkout that has it (worktrees don't).`);
  process.exit(1);
}

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing from .env.local");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

const [cmd, ...rest] = process.argv.slice(2);

async function load(includeResolved) {
  let q = db.from("feedback").select("id, body, created_at, resolved_at").order("created_at");
  if (!includeResolved) q = q.is("resolved_at", null);
  const { data, error } = await q;
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  return data;
}

if (cmd === "done") {
  if (!rest.length) {
    console.error("Usage: npm run feedback -- done <id> [id...]");
    process.exit(1);
  }
  const open = await load(false);
  const ids = [];
  for (const prefix of rest) {
    const hits = open.filter((i) => i.id.startsWith(prefix));
    if (hits.length !== 1) {
      // Ambiguous or unknown is a stop, not a skip: silently resolving the
      // wrong item loses a report with no way to notice.
      console.error(`"${prefix}" matches ${hits.length} open items — be more specific.`);
      process.exit(1);
    }
    ids.push(hits[0].id);
  }
  const { error } = await db
    .from("feedback")
    .update({ resolved_at: new Date().toISOString() })
    .in("id", ids);
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`Resolved ${ids.length} item${ids.length === 1 ? "" : "s"}.`);
} else {
  const all = cmd === "--all";
  const items = await load(all);
  if (!items.length) {
    console.log(all ? "Queue is empty." : "Nothing open.");
  }
  for (const i of items) {
    const when = i.created_at.slice(0, 10);
    const mark = i.resolved_at ? "x" : " ";
    console.log(`- [${mark}] ${i.id.slice(0, 8)}  ${when}  ${i.body.replace(/\n+/g, " / ")}`);
  }
}
