import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";

const inputClass = "o-input";

/**
 * `error` is the server's message for this specific field, from an RFC 9457 `errors`
 * member. Rendering it here rather than only in the form-level banner is what makes a
 * rejection actionable: the server names the field it refused, and the user should not
 * have to work out which of eleven inputs that was.
 */
export function Field({
  label,
  children,
  className = "",
  error,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  error?: string;
}) {
  return (
    <label className={`o-field ${className}`}>
      <span className="o-field__label">{label}</span>
      {children}
      {error && (
        <span role="alert" className="o-field__error">
          {error}
        </span>
      )}
    </label>
  );
}

export function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

export function Textarea({ value, onChange, rows }: { value: string; onChange: (v: string) => void; rows: number }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={rows}
      className={`${inputClass} o-input--multiline`}
    />
  );
}

export function AssigneeSelect({
  value,
  onChange,
  unassignedValue = "",
}: {
  value: string;
  onChange: (v: string) => void;
  unassignedValue?: string;
}) {
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.listUsers() });
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      <option value={unassignedValue}>Unassigned</option>
      {users.data?.items.map((u) => (
        <option key={u.id} value={u.id}>
          {u.display_name || u.email}
        </option>
      ))}
    </select>
  );
}

export function LabelsInput({
  projectKey,
  value,
  onChange,
}: {
  projectKey: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const labels = useQuery({
    queryKey: ["labels", projectKey],
    queryFn: () => api.listLabels(projectKey),
    enabled: !!projectKey,
  });
  const [text, setText] = useState("");
  const add = (name: string) => {
    const n = name.trim();
    if (n && !value.includes(n)) onChange([...value, n]);
    setText("");
  };
  const suggestions = (labels.data?.items ?? []).map((l) => l.name).filter((n) => !value.includes(n));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-subtle bg-surface px-2 py-1.5">
        {value.map((l) => (
          <span
            key={l}
            className="flex items-center gap-1 rounded-full bg-selected px-2 py-0.5 text-xs font-medium text-accent"
          >
            {l}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== l))} className="hover:text-primary">
              ×
            </button>
          </span>
        ))}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(text);
            } else if (e.key === "Backspace" && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          placeholder="Add label…"
          className="min-w-[6rem] flex-1 bg-transparent text-sm text-primary placeholder:text-tertiary"
        />
      </div>
      {suggestions.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {suggestions.slice(0, 10).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-full border border-subtle px-2 py-0.5 text-xs text-secondary transition hover:border-accent hover:text-accent"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ComponentsSelect renders the project's components as toggleable chips. Components are
// managed structure (created in project settings), so there's no free-text entry here.
export function ComponentsSelect({
  projectKey,
  value,
  onChange,
}: {
  projectKey: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const components = useQuery({
    queryKey: ["components", projectKey],
    queryFn: () => api.listComponents(projectKey),
    enabled: !!projectKey,
  });
  const items = components.data?.items ?? [];
  if (components.isSuccess && items.length === 0) {
    return <p className="text-xs text-tertiary">No components defined — add them in project settings.</p>;
  }
  const toggle = (name: string) =>
    onChange(value.includes(name) ? value.filter((v) => v !== name) : [...value, name]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((c) => {
        const active = value.includes(c.name);
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => toggle(c.name)}
            aria-pressed={active}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              active
                ? "border-accent bg-selected text-accent"
                : "border-subtle text-secondary hover:border-accent hover:text-accent"
            }`}
          >
            {c.name}
          </button>
        );
      })}
    </div>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <input
      autoFocus={autoFocus}
      // React calls .focus() for autoFocus but emits no attribute, so a dialog cannot
      // find "the field that wanted focus" by selector. This publishes that intent in
      // the DOM — see Modal, which prefers it over the first field in document order
      // (which here is the estimate box, three fields above the one anybody wants).
      data-autofocus={autoFocus ? "" : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={inputClass}
    />
  );
}

/**
 * A modal dialog.
 *
 * `confirmClose` guards the dismissal paths that are easy to hit by accident. The new
 * issue form is the reason: a stray click on the backdrop threw away a bug report
 * somebody had spent five minutes writing, with no warning and no way back. Escape and
 * the backdrop ask first when it returns true; the explicit Cancel button never does,
 * because that one is a decision rather than a slip.
 *
 * Focus is trapped and restored. Without it, Tab walks straight out of the dialog into
 * the page behind — which for a screen-reader or keyboard user means the dialog is a
 * visual convention they cannot perceive the edges of.
 */
export function Modal({
  title,
  onClose,
  children,
  confirmClose,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  confirmClose?: () => boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingID = useId();
  // Captured during render, not in the effect below.
  //
  // React applies autoFocus while attaching the dialog's DOM, which happens *before*
  // effects run — so reading document.activeElement in the effect could return a field
  // inside the dialog, and "restoring" focus on close would aim at a node that was
  // about to be unmounted. Focus then fell to the body. Render runs before any of the
  // children exist, so this sees the element that actually opened the dialog.
  const openerRef = useRef<HTMLElement | null>(null);
  if (openerRef.current === null) {
    openerRef.current = document.activeElement as HTMLElement | null;
  }

  const requestClose = useCallback(() => {
    if (confirmClose?.() && !window.confirm("Discard your changes?")) return;
    onClose();
  }, [confirmClose, onClose]);

  useEffect(() => {
    // A native modal <dialog> (Omni UI's o-dialog): the browser makes the page behind
    // inert, so Tab stays inside without a hand-written trap.
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();

    // Move focus to the field the form nominated, else the first form control — not
    // simply the first focusable, which is the close button, and putting the caret
    // there means a keyboard user tabs past the whole form to reach what they came to
    // fill in. Chosen explicitly rather than leaning on autoFocus: React applies that
    // during commit, and whether it has happened by the time this effect runs differs
    // between a fresh page load and a dialog opened from a click.
    if (dialog) {
      const field =
        dialog.querySelector<HTMLElement>("[data-autofocus]") ?? dialog.querySelector<HTMLElement>(FIRST_FIELD);
      (field ?? dialog.querySelector<HTMLElement>(FOCUSABLE) ?? dialog).focus();
    }

    // The page behind must not scroll under the dialog.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = prevOverflow;
      openerRef.current?.focus?.();
    };
  }, []);

  return (
    // Below sm the dialog fills the screen: a centred card with 16px of gutter wastes
    // most of a phone and leaves the form scrolling inside a box inside a page.
    <dialog
      ref={dialogRef}
      aria-labelledby={headingID}
      className="o-dialog m-0 mt-auto max-h-[92vh] w-full max-w-full overflow-auto rounded-b-none p-4 sm:m-auto sm:max-h-[90vh] sm:max-w-2xl sm:rounded-b-sheet sm:p-6"
      // Escape is taken on keydown, before it becomes the dialog's close request.
      // Chromium makes a second cancel in a row non-cancelable, so cancelling the
      // `cancel` event alone let a second Escape close the dialog behind React's back
      // (after "keep editing"), leaving the form mounted and invisible.
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        requestClose();
      }}
      onCancel={(e) => {
        // Other close requests (a platform back gesture): the owner decides too.
        e.preventDefault();
        requestClose();
      }}
      // If the browser closes it anyway, React follows instead of keeping a dead form.
      onClose={() => onClose()}
      onMouseDown={(e) => {
        // mousedown on the backdrop itself, not a drag that began inside the panel and
        // happened to end out here — releasing a text selection outside the dialog used
        // to close it. A click on the backdrop targets the <dialog>, outside its box.
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) requestClose();
      }}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={headingID} className="o-dialog__header m-0">
          {title}
        </h2>
        <button type="button" onClick={requestClose} aria-label="Close" className="o-btn o-btn--icon o-btn--quiet text-secondary">
          ✕
        </button>
      </div>
      {children}
    </dialog>
  );
}

const FIRST_FIELD = "input:not([disabled]):not([type=hidden]), textarea:not([disabled])";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
