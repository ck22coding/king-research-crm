"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Item = { id: string; body: string; created_at: string; resolved_at: string | null };

// Sidebar jot-pad: type a bug or feature request, it queues, you keep working.
// Chat-shaped because that's the interaction — a running log you append to,
// not a form you fill in. Nothing here talks to an AI; "send" is an insert.
//
// Client-fetched for the same reason as companies-count.tsx: this mounts in
// the shared (app) layout, and a server-side read here (cookies() via the
// server Supabase client) would force every route nested under that layout to
// render dynamically instead of prefetching.
export default function FeedbackPanel() {
  const [items, setItems] = useState<Item[]>([]);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .from("feedback")
      .select("id, body, created_at, resolved_at")
      .order("created_at")
      .then(({ data }) => {
        if (!cancelled) setItems(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Chat convention: newest at the bottom, scroll pinned there.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [items]);

  async function send() {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);

    // created_by defaults to auth.uid() in the DB, so the row is just a body.
    const { data, error } = await createClient()
      .from("feedback")
      .insert({ body: text })
      .select("id, body, created_at, resolved_at")
      .single();
    setSending(false);

    if (error || !data) {
      // Leave the textarea alone on failure — retyping a paragraph you just
      // wrote because the network blipped is the one unforgivable bug in a
      // capture tool.
      setError(error?.message ?? "Could not save — try again.");
      return;
    }
    setItems((prev) => [...prev, data]);
    setBody("");
  }

  const open = items.filter((i) => !i.resolved_at).length;

  return (
    <>
      <button type="button" className="fb-btn" popoverTarget="fb-panel">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M2 3.6A1.1 1.1 0 013.1 2.5h9.8A1.1 1.1 0 0114 3.6v6.3a1.1 1.1 0 01-1.1 1.1H6.2L3 13.5v-2.5h.1A1.1 1.1 0 012 9.9z" />
        </svg>
        Feedback
        {open > 0 && <span className="count">{open}</span>}
      </button>

      <div
        popover="auto"
        id="fb-panel"
        className="fb-panel"
        ref={panelRef}
        // Land the cursor in the box on open — the whole point is capturing a
        // thought before it goes. Read the state off :popover-open rather than
        // the toggle event's newState: the pseudo-class is the platform's own
        // source of truth, so this doesn't depend on React surfacing
        // ToggleEvent fields through its synthetic event.
        onToggle={() => {
          if (panelRef.current?.matches(":popover-open")) boxRef.current?.focus();
        }}
      >
        <div className="fb-head">
          <b>Feedback queue</b>
          <span className="pill">{open} open</span>
          <button
            type="button"
            className="ic"
            popoverTarget="fb-panel"
            popoverTargetAction="hide"
            aria-label="Close"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>

        <div className="fb-log" ref={logRef}>
          {items.length === 0 && (
            <div className="empty">
              Nothing queued. Type a bug or a feature request — it waits here until it gets worked
              through in a batch.
            </div>
          )}
          {items.map((i) => (
            <div key={i.id} className={i.resolved_at ? "fb-msg done" : "fb-msg"}>
              <div className="txt">{i.body}</div>
              <div className="meta">
                {new Date(i.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                {i.resolved_at && <span className="tick"> · resolved ✓</span>}
              </div>
            </div>
          ))}
        </div>

        {error && <div className="fb-error">{error}</div>}

        <div className="fb-composer">
          <textarea
            ref={boxRef}
            rows={2}
            placeholder="Bug or feature request…  (Enter to add, Shift+Enter for a new line)"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button type="button" className="btn primary" onClick={send} disabled={sending || !body.trim()}>
            {sending ? "Adding…" : "Add"}
          </button>
        </div>
      </div>
    </>
  );
}
