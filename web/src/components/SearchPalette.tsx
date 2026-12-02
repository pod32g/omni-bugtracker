import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, type SearchHit } from "../lib/api";
import { StatusPill } from "./Badges";
import { Attr } from "./omni";
import { IconSearch } from "./icons";

// Command-palette-style global search (⌘K / "/"). Queries Postgres FTS across
// issues and comments in every project.
export function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState(""); // debounced
  const [sel, setSel] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (open) {
      setQ("");
      setDq("");
      setSel(0);
      // Focus after the dialog opens and its content mounts.
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const results = useQuery({
    queryKey: ["search", dq],
    queryFn: () => api.search(dq),
    enabled: open && dq.length >= 2,
    placeholderData: keepPreviousData,
  });

  // A native modal <dialog> styled as Omni UI's o-palette. Not id="o-palette": that id
  // makes omni-ui.js bind ⌘K to its own omni/ palette, and ⌘K is this search.
  const dialogRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      opener.current = document.activeElement;
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
      const el = opener.current;
      if (el instanceof HTMLElement && el.isConnected) el.focus();
    }
  }, [open]);

  const items = open && dq.length >= 2 ? (results.data?.items ?? []) : [];

  const pick = (hit: SearchHit) => {
    onClose();
    navigate(`/issues/${hit.issue_key}`);
  };
  const optionId = (idx: number) => `search-hit-${idx}`;

  return (
    <dialog
      ref={dialogRef}
      className="o-palette"
      aria-label="Search issues"
      // Escape on keydown, before it becomes a close request (a second cancel in a row
      // is not cancelable in Chromium); and if the browser closes it anyway, follow.
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
      }}
    >
      {open && (
        <>
          <div className="o-palette__input-row">
            <IconSearch size={16} className="shrink-0 text-tertiary" />
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded={items.length > 0}
              aria-controls="search-hits"
              aria-activedescendant={items[sel] ? optionId(sel) : undefined}
              aria-autocomplete="list"
              aria-label="Search issues and comments"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setSel(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSel((s) => Math.min(s + 1, items.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSel((s) => Math.max(s - 1, 0));
                } else if (e.key === "Enter" && items[sel]) {
                  pick(items[sel]);
                }
              }}
              placeholder="Search issues and comments across projects…"
              className="o-palette__input font-sans text-sm"
            />
            <kbd className="o-kbd shrink-0 text-tertiary">esc</kbd>
          </div>

          {dq.length < 2 && (
            <p className="m-0 px-4 py-6 text-center text-sm text-secondary">
              Type at least 2 characters — supports quoted phrases and -exclusions.
            </p>
          )}
          {dq.length >= 2 && results.isSuccess && items.length === 0 && (
            <p className="m-0 px-4 py-6 text-center text-sm text-secondary">No matches for “{dq}”.</p>
          )}
          <ul id="search-hits" role="listbox" aria-label="Results" className="o-palette__list" hidden={items.length === 0}>
            {items.map((hit, idx) => (
              // Keyboard use goes through the combobox input (arrows, Enter, aria-activedescendant);
              // the option itself is never focused, so it takes the pointer only.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={`${hit.issue_key}-${hit.matched_in}-${idx}`}
                id={optionId(idx)}
                role="option"
                aria-selected={idx === sel}
                onMouseDown={(e) => e.preventDefault() /* keep focus in the input */}
                onClick={() => pick(hit)}
                onMouseEnter={() => setSel(idx)}
                className="o-palette__option flex-col items-stretch gap-1 py-2.5"
              >
                <span className="flex items-center gap-2.5">
                  <span className="shrink-0 font-mono text-xs font-semibold text-accent">{hit.issue_key}</span>
                  <span className="truncate text-sm font-medium text-primary">{hit.title}</span>
                  <span className="grow" />
                  {hit.matched_in === "comment" && <Attr className="shrink-0">comment</Attr>}
                  <StatusPill status={hit.status} />
                </span>
                <span className="line-clamp-2 text-xs leading-relaxed text-secondary">
                  <Snippet text={hit.snippet} />
                </span>
              </li>
            ))}
          </ul>
          <div className="o-palette__footer">
            <span>↑↓ to move</span>
            <span>Enter to open</span>
            {items.length > 0 && (
              <span className="o-palette__count" role="status">
                {items.length} {items.length === 1 ? "match" : "matches"}
              </span>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}

// Snippets arrive as plain text with «…» marking matches (never HTML — the
// underlying text is user content). Render marks as bold nodes.
function Snippet({ text }: { text: string }) {
  const parts = text.split(/«([^»]*)»/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <b key={i} className="font-semibold text-primary">
            {p}
          </b>
        ) : (
          p
        ),
      )}
    </>
  );
}
