import type { ReactNode } from "react";
import { Notice } from "../../components/omni";

// Shared chrome for settings sections. Every section was repeating the same card
// shell and the same input classes, which is how they drifted apart — three of them
// had a bold heading and the rest semibold. They are Omni UI components now
// (o-card, o-input, o-btn, o-field__label, o-notice), so the drift has one source.

export function Card({
  title,
  description,
  actions,
  tone,
  children,
}: {
  title?: string;
  description?: ReactNode;
  /** Rendered top-right of the header row, e.g. a filter select. */
  actions?: ReactNode;
  tone?: "critical";
  children: ReactNode;
}) {
  return (
    <section className={`o-card ${tone === "critical" ? "border-destructive" : ""}`}>
      {(title || description || actions) && (
        <header className="o-card__header flex-wrap">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {title && <h2 className={`o-card__title ${tone === "critical" ? "text-destructive" : ""}`}>{title}</h2>}
            {description && <p className="m-0 text-sm leading-relaxed text-secondary">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="o-card__body">{children}</div>
    </section>
  );
}

export const inputClass = "o-input";

export const primaryButtonClass = "o-btn o-btn--primary";

/** Row actions (Edit, Cancel, Test): Omni UI's quiet button. */
export const quietButtonClass = "o-btn o-btn--quiet shrink-0";

/**
 * The button that opens a delete confirm: a quiet button with the destructive text
 * colour (0.6.0). The destructive fill is the confirming button inside the confirm.
 */
export const dangerButtonClass = "o-btn o-btn--quiet o-btn--destructive-text shrink-0";

export const fieldLabelClass = "o-field__label mb-1.5 block";

/** Inline error line — every section reports mutation failures the same way. */
export function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null;
  return <Notice status="critical">{(error as Error).message}</Notice>;
}
