import { useEffect, useRef, useState, type ReactNode } from "react";

// Thin React pieces over Omni UI's o-* classes (public/omni-ui.css). There are no shared
// React wrappers yet, so these render the documented markup and nothing more.

export type Status = "critical" | "warning" | "ok" | "info" | "neutral";

/** The ADR 0004 glyphs. Decorative: the word is the accessible name. */
export const glyph: Record<Status, string> = {
  critical: "■",
  warning: "▲",
  ok: "●",
  info: "◆",
  neutral: "○",
};

const statusClass = (prefix: string, s: Status) => (s === "neutral" ? prefix : `${prefix} ${prefix}--${s}`);

/**
 * StatusTag is the pill: glyph and word on the status wash. `category` adds visually
 * hidden category text after a code word ("P1, warning"), as status-tag.md asks.
 */
export function StatusTag({
  status,
  children,
  category,
  title,
  className = "",
}: {
  status: Status;
  children: ReactNode;
  category?: string;
  title?: string;
  className?: string;
}) {
  return (
    <span className={`${statusClass("o-tag", status)} ${className}`} title={title}>
      <span className="o-tag__glyph" aria-hidden="true">
        {glyph[status]}
      </span>
      {children}
      {category && <span className="o-visually-hidden">, {category}</span>}
    </span>
  );
}

/** StatusDot is the lighter form: the glyph in the status colour, the word in text colour. */
export function StatusDot({
  status,
  children,
  title,
  className = "",
}: {
  status: Status;
  children: ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <span className={`${statusClass("o-dot", status)} ${className}`} title={title}>
      <span className="o-dot__glyph" aria-hidden="true">
        {glyph[status]}
      </span>
      {children}
    </span>
  );
}

/** An attribute label: a word that sits beside statuses but is not one (labels, roles). */
export function Attr({ children, title, className = "" }: { children: ReactNode; title?: string; className?: string }) {
  return (
    <span className={`o-attr ${className}`} title={title}>
      {children}
    </span>
  );
}

/** Notice is the inline form, for forms, cards and dialogs. Critical notices are alerts. */
export function Notice({
  status,
  title,
  children,
  action,
  inline = true,
  className = "",
}: {
  status: Status;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  inline?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`${statusClass("o-notice", status)} ${inline ? "o-notice--inline" : ""} ${className}`}
      role={status === "critical" ? "alert" : "status"}
    >
      <span className="o-notice__glyph" aria-hidden="true">
        {glyph[status]}
      </span>
      <div className="o-notice__content">
        {title && <p className="o-notice__title">{title}</p>}
        {children && <p className="o-notice__message">{children}</p>}
      </div>
      {action}
    </div>
  );
}

/**
 * Dialog is an o-dialog on a native modal <dialog>, opened and closed by React state.
 * The browser owns the focus trap, the backdrop and Escape; Escape and a click on the
 * backdrop ask the owner to close (`onClose`), so a form can still refuse. Focus goes
 * back to whatever had it when the dialog opened.
 */
export function Dialog({
  open,
  onClose,
  labelledBy,
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      opener.current = document.activeElement;
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  // Unmounting while open (the owner renders it conditionally) still returns focus.
  useEffect(
    () => () => {
      const el = opener.current;
      if (el instanceof HTMLElement && el.isConnected) el.focus();
    },
    [],
  );

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    const onCancel = (e: Event) => {
      e.preventDefault(); // the owner decides; a dirty form may ask first
      onCloseRef.current();
    };
    const onClosed = () => {
      // Closed by the browser rather than by `open` going false: tell the owner, so
      // its state follows and the dialog can open again.
      if (openRef.current) onCloseRef.current();
      const el = opener.current;
      if (el instanceof HTMLElement && el.isConnected) el.focus();
    };
    dlg.addEventListener("cancel", onCancel);
    dlg.addEventListener("close", onClosed);
    return () => {
      dlg.removeEventListener("cancel", onCancel);
      dlg.removeEventListener("close", onClosed);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      className={`o-dialog ${className}`}
      // Escape is taken on keydown, before it becomes a close request: Chromium makes a
      // second cancel in a row non-cancelable, which would close the dialog under React.
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }}
      // mousedown on the backdrop itself, not a drag that began inside and ended outside.
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) onCloseRef.current();
      }}
    >
      {open && children}
    </dialog>
  );
}

const THEME_KEY = "omni-theme";
type ThemeChoice = "system" | "light" | "dark";
declare global {
  interface Window {
    omni?: { getTheme?: () => { theme: "light" | "dark"; choice: ThemeChoice } };
  }
}

// omni-ui.js (0.5.0) knows the choice; the stored key is the fallback if it is missing.
const readThemeChoice = (): ThemeChoice => {
  const fromBundle = window.omni?.getTheme?.().choice;
  if (fromBundle === "light" || fromBundle === "dark" || fromBundle === "system") return fromBundle;
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
};

/**
 * ThemeSwitcher is Omni UI's theme control: an o-segmented radio group named o-theme.
 * omni-ui.js listens for its change event, sets data-theme on <html> and stores the
 * choice under omni-theme; React only mirrors which radio is checked, because these
 * radios render after the bundle's own load-time sync.
 */
export function ThemeSwitcher({ className = "" }: { className?: string }) {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice);
  const options: [ThemeChoice, string][] = [
    ["system", "System"],
    ["light", "Light"],
    ["dark", "Dark"],
  ];
  return (
    <fieldset className={`o-segmented ${className}`}>
      <legend>Theme</legend>
      {options.map(([value, label]) => (
        <label key={value} className="o-segmented__item">
          <input type="radio" name="o-theme" value={value} checked={choice === value} onChange={() => setChoice(value)} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
