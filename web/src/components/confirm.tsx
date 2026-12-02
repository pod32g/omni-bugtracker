import { useEffect, useRef, useState } from "react";

// Omni UI confirm dialogs (dialog.md, "confirm"): a small <dialog class="o-dialog
// o-dialog--sm" role="alertdialog"> with the question as its title, the consequence as
// its description, and Cancel then the confirming button. Focus starts on Cancel, so
// Enter on a stray keypress keeps things as they were. They replace window.confirm().
//
//   if (await confirmDialog(`Delete “${name}”? Its issues are kept.`)) del.mutate(id);
//
// The text before the first "?" is the title and the rest is the description. The
// button is named after the message's first word (Delete, Revoke, Remove…); deletes,
// revokes, removals, reverts, replacements and discards take the destructive fill.

export type ConfirmOptions = {
  /** The confirming button's label. Defaults to the message's first word. */
  confirmLabel?: string;
  /** Destructive fill (action.destructive). Defaults from the first word. */
  destructive?: boolean;
};

type Request = { title: string; description: string; label: string; destructive: boolean; resolve: (ok: boolean) => void };

const DESTRUCTIVE = new Set(["Delete", "Revoke", "Remove", "Revert", "Replace", "Discard", "Merge"]);

let openHost: ((r: Request) => void) | null = null;

export function confirmDialog(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const q = message.indexOf("?");
  const title = (q >= 0 ? message.slice(0, q + 1) : message).trim();
  const description = (q >= 0 ? message.slice(q + 1) : "").trim();
  const first = title.split(/\s+/)[0] ?? "";
  const verb = /^[A-Z][a-z]+$/.test(first) ? first : "Confirm";
  const label = options.confirmLabel ?? verb;
  const destructive = options.destructive ?? DESTRUCTIVE.has(verb);
  // Without the host (not signed in, or a test), fall back to the browser's own confirm.
  if (!openHost) return Promise.resolve(window.confirm(message));
  const host = openHost;
  return new Promise((resolve) => host({ title, description, label, destructive, resolve }));
}

/** Rendered once, inside the app shell. */
export function ConfirmHost() {
  const [req, setReq] = useState<Request | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<{ el: Element | null; ancestors: Element[] }>({ el: null, ancestors: [] });

  useEffect(() => {
    openHost = (r) => {
      // Remember what had focus and the elements around it: a delete usually removes
      // the button that asked, so focus falls back to the nearest one still standing.
      const el = document.activeElement;
      const ancestors: Element[] = [];
      for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) ancestors.push(p);
      opener.current = { el, ancestors };
      setReq(r);
    };
    return () => {
      openHost = null;
    };
  }, []);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg || !req) return;
    if (!dlg.open) dlg.showModal();
    cancelRef.current?.focus();
  }, [req]);

  const finish = (ok: boolean) => {
    if (!req) return;
    ref.current?.close();
    setReq(null);
    req.resolve(ok);
    restoreFocus(opener.current);
  };

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby={req?.description ? "confirm-desc" : undefined}
      className="o-dialog o-dialog--sm"
      // Escape on keydown, before it becomes a close request (see Dialog in omni.tsx).
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }}
      onCancel={(e) => {
        e.preventDefault();
        finish(false);
      }}
      onClose={() => {
        if (req) finish(false);
      }}
    >
      {req && (
        <>
          <h2 id="confirm-title" className="o-dialog__header">
            {req.title}
          </h2>
          {req.description && (
            <p id="confirm-desc" className="o-dialog__body">
              {req.description}
            </p>
          )}
          <div className="o-dialog__footer">
            <button ref={cancelRef} type="button" className="o-btn o-btn--secondary" onClick={() => finish(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={`o-btn ${req.destructive ? "o-btn--destructive" : "o-btn--primary"}`}
              onClick={() => finish(true)}
            >
              {req.label}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Back to the opener; if the action removed it (now, or once a request lands), to the
 * first focusable thing in its nearest surviving ancestor. Checked again for a few
 * seconds, because the delete usually completes after the dialog has closed.
 */
function restoreFocus({ el, ancestors }: { el: Element | null; ancestors: Element[] }) {
  const place = () => {
    if (el instanceof HTMLElement && el.isConnected) {
      if (document.activeElement !== el && (document.activeElement === document.body || !document.activeElement)) el.focus();
      return el.isConnected;
    }
    if (document.activeElement && document.activeElement !== document.body) return false;
    const home = ancestors.find((a) => a.isConnected);
    const target = home?.querySelector<HTMLElement>(FOCUSABLE) ?? (home as HTMLElement | undefined);
    if (target instanceof HTMLElement) {
      if (!target.matches(FOCUSABLE) && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus();
    }
    return false;
  };
  if (el instanceof HTMLElement && el.isConnected) el.focus();
  let tries = 0;
  const timer = window.setInterval(() => {
    tries += 1;
    const stillThere = place();
    if (!stillThere || tries > 40) window.clearInterval(timer);
  }, 100);
}
