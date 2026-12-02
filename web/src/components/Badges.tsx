import type { IssueStatus, Priority, Severity, User } from "../lib/api";
import { formatMinutes, formatMinutesLong, formatPair, sameUnit } from "../lib/duration";
import { Attr, StatusDot as OmniDot, StatusTag, type Status } from "./omni";

// Badges sit in dense rows and cells that shrink. Omni UI 0.5.0 lets tag and dot words
// wrap, which in a shrinking flex row breaks even "In Progress" over two lines, so the
// badges here keep their own width and one line, as they did on 0.4.0.
const ONE_LINE = "shrink-0 whitespace-nowrap";

// ── Status ────────────────────────────────────────────────────────────────
export const statusLabel: Record<IssueStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  blocked: "Blocked",
  ready_for_review: "In Review",
  resolved: "Resolved",
  closed: "Closed",
  reopened: "Reopened",
};

/**
 * Each lifecycle word's Omni UI status (ADR 0004: glyph and word, never colour alone).
 * Work that is moving is info; work that needs someone (blocked, back again) is a
 * warning; done is ok; closed without being done is neutral. Red is reserved for
 * critical, so a blocked issue is ▲, not ■.
 */
export const issueStatus: Record<IssueStatus, Status> = {
  open: "info",
  in_progress: "info",
  ready_for_review: "info",
  reopened: "warning",
  blocked: "warning",
  resolved: "ok",
  closed: "neutral",
};

export function StatusPill({ status }: { status: IssueStatus }) {
  return <StatusTag status={issueStatus[status]} className={ONE_LINE}>{statusLabel[status]}</StatusTag>;
}

/**
 * StatusDot is StatusPill's compact form for dense lists: the glyph in the status
 * colour and the word in text colour. There is no word-less form (status-tag.md).
 */
export function StatusDot({ status, className = "" }: { status: IssueStatus; className?: string }) {
  return (
    <OmniDot status={issueStatus[status]} className={`text-xs ${ONE_LINE} ${className}`}>
      {statusLabel[status]}
    </OmniDot>
  );
}

// ── Severity ──────────────────────────────────────────────────────────────
/** Severity mapped like On-Call's SEV levels: one category per step, red for critical only. */
export const severityStatus: Record<Severity, Status> = {
  critical: "critical",
  high: "warning",
  medium: "info",
  low: "neutral",
};

const severityRail: Record<Severity, string> = {
  critical: "bg-critical",
  high: "bg-warning",
  medium: "bg-info",
  low: "bg-neutral",
};

const severityWord = (s: Severity) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * SeverityBar is the left rail on a row or card. It is decorative: the severity word is
 * always beside it (SeverityMark in the list, the card's own line on the board).
 */
export function SeverityBar({ severity }: { severity?: Severity }) {
  return (
    <span
      aria-hidden="true"
      className={`h-6 w-[3px] shrink-0 rounded-[2px] ${severity ? severityRail[severity] : "bg-border-subtle"}`}
    />
  );
}

export function SeverityMark({ severity }: { severity?: Severity }) {
  if (!severity) return <span className="text-sm text-tertiary">—</span>;
  return (
    <OmniDot status={severityStatus[severity]} className={`text-sm font-medium ${ONE_LINE}`}>
      {severityWord(severity)}
    </OmniDot>
  );
}

/** SeverityDot is SeverityMark at caption size, for cards. */
export function SeverityDot({ severity }: { severity: Severity }) {
  return (
    <OmniDot status={severityStatus[severity]} className={`text-xs ${ONE_LINE}`}>
      {severityWord(severity)}
    </OmniDot>
  );
}

export function SeverityPill({ severity }: { severity?: Severity }) {
  if (!severity) return null;
  return <StatusTag status={severityStatus[severity]} className={ONE_LINE}>{severityWord(severity)}</StatusTag>;
}

// ── Priority ──────────────────────────────────────────────────────────────
// Priority is a rank, not a state, so it takes no status colour: emphasis scales down
// with priority instead, p0/p1 solid, then muted.
const priorityColor: Record<Priority, string> = {
  p0: "font-semibold text-primary",
  p1: "font-semibold text-primary",
  p2: "font-medium text-secondary",
  p3: "font-medium text-tertiary",
};

export function PriorityText({ priority }: { priority: Priority }) {
  return <span className={`font-mono text-sm ${priorityColor[priority]}`}>{priority.toUpperCase()}</span>;
}

export function PriorityChip({ priority }: { priority: Priority }) {
  return <Attr className="font-mono font-semibold text-primary">{priority.toUpperCase()}</Attr>;
}

// ── Avatar ────────────────────────────────────────────────────────────────
export function initials(user?: User): string {
  return (user?.display_name || user?.email || "?").slice(0, 2).toUpperCase();
}

export function Avatar({ user, size = 28 }: { user?: User; size?: number }) {
  const fontSize = Math.round(size * 0.42);
  const radius = Math.max(5, Math.round(size * 0.25));
  if (!user) {
    return (
      <span
        title="Unassigned"
        className="grid shrink-0 place-items-center bg-sunken font-mono font-semibold text-secondary"
        style={{ width: size, height: size, borderRadius: radius, fontSize }}
      >
        –
      </span>
    );
  }
  return (
    <span
      title={user.display_name || user.email}
      className="grid shrink-0 place-items-center overflow-hidden bg-inverse font-mono font-semibold text-inverse"
      style={{ width: size, height: size, borderRadius: radius, fontSize }}
    >
      {/* The image sits over the initials rather than replacing them, so a URL that
          404s or a host that blocks hotlinking degrades to the initials underneath
          instead of leaving a blank square. */}
      {user.avatar_url ? (
        <>
          <span className="col-start-1 row-start-1">{initials(user)}</span>
          <img
            src={user.avatar_url}
            alt=""
            loading="lazy"
            className="col-start-1 row-start-1 h-full w-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        </>
      ) : (
        initials(user)
      )}
    </span>
  );
}

// ── Due dates & SLA ───────────────────────────────────────────────────────

/** relativeDue renders a deadline the way people say it out loud. */
export function relativeDue(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now;
  const days = Math.round(ms / 86_400_000);
  const hours = Math.round(ms / 3_600_000);
  if (ms < 0) {
    const late = Math.abs(days);
    if (late === 0) return `${Math.abs(hours)}h late`;
    return late === 1 ? "1 day late" : `${late} days late`;
  }
  if (hours < 24) return `in ${hours}h`;
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

/**
 * DueChip shows a deadline, emphasised only when it is actually a problem. A
 * resolved issue never reads as late — the work is done, and colouring history red
 * would make the whole column noise.
 */
export function DueChip({
  dueAt,
  resolved,
  now,
}: {
  dueAt?: string | null;
  resolved?: boolean;
  now?: number;
}) {
  if (!dueAt) return null;
  const overdue = !resolved && new Date(dueAt).getTime() < (now ?? Date.now());
  const when = new Date(dueAt).toLocaleString();
  // Late is a warning, not critical: red stays with a breached SLA and critical severity.
  if (overdue) {
    return (
      <StatusTag status="warning" title={`Due ${when}`} className={ONE_LINE}>
        {relativeDue(dueAt, now)}
      </StatusTag>
    );
  }
  // A date already past on finished work reads as history ("2 days late"), not a deadline.
  const past = new Date(dueAt).getTime() < (now ?? Date.now());
  return <Attr title={`Due ${when}`}>{past ? relativeDue(dueAt, now) : `due ${relativeDue(dueAt, now)}`}</Attr>;
}

/**
 * SLAPill renders the worse of an issue's two SLA states. "ok" and "met" render
 * nothing: a pill on every issue that is simply fine is a pill nobody reads, and the
 * two states worth interrupting someone over lose their weight next to it.
 */
export function SLAPill({ sla }: { sla?: { state: string } }) {
  if (!sla || (sla.state !== "breached" && sla.state !== "at_risk")) return null;
  const breached = sla.state === "breached";
  return (
    <StatusTag
      status={breached ? "critical" : "warning"}
      title={breached ? "Past its SLA target" : "Approaching its SLA target"}
      className={ONE_LINE}
    >
      SLA {breached ? "breached" : "at risk"}
    </StatusTag>
  );
}

// ── Effort ────────────────────────────────────────────────────────────────

/**
 * EffortBar shows estimate vs spent as one bar rather than two numbers.
 *
 * The bar is the estimate; the fill is what has been spent against it. Over-run
 * turns the fill to the warning colour, says "over" beside it, and clamps at full width instead of overflowing — a bar
 * that runs off its own track is a rendering bug, not a signal.
 */
export function EffortBar({
  estimateMinutes,
  spentMinutes,
  className = "",
}: {
  estimateMinutes?: number | null;
  spentMinutes?: number;
  className?: string;
}) {
  const estimate = estimateMinutes ?? 0;
  const spent = spentMinutes ?? 0;
  if (!estimate && !spent) return null;

  // Unestimated but with time logged: there is no denominator, so show the number
  // rather than a bar that would imply a budget nobody set.
  if (!estimate) {
    return (
      <span className={`text-xs font-medium text-secondary ${className}`}>
        {formatMinutes(spent)} spent · no estimate
      </span>
    );
  }
  const ratio = Math.min(spent / estimate, 1);
  const over = spent > estimate;
  return (
    <span className={`flex flex-col gap-1 ${className}`}>
      <span className="flex items-baseline justify-between gap-2 text-xs">
        <span
          className="font-medium text-secondary"
          title={`${formatMinutesLong(spent)} spent against ${formatMinutesLong(estimate)} estimated`}
        >
          {formatPair(spent, estimate)}
        </span>
        {over && (
          <OmniDot status="warning" className={`font-semibold ${ONE_LINE}`}>
            over
          </OmniDot>
        )}
      </span>
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-sunken">
        <span
          className={`block h-full rounded-full ${over ? "bg-warning" : "bg-accent"}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </span>
    </span>
  );
}

/**
 * EffortNote is the one-line rollup for a milestone/release/component row.
 *
 * It leads with coverage when the set is only partly estimated, because "3w
 * estimated" over eight of forty issues describes a fifth of the work and reads
 * like all of it.
 */
export function EffortNote({ effort }: { effort?: { issues: number; estimated: number; estimate_minutes: number; spent_minutes: number } }) {
  if (!effort || (effort.estimated === 0 && effort.spent_minutes === 0)) return null;
  const partial = effort.estimated > 0 && effort.estimated < effort.issues;
  const fmt = sameUnit(effort.estimate_minutes, effort.spent_minutes);
  return (
    <span title={`${effort.estimated} of ${effort.issues} issues estimated`}>
      {effort.estimated > 0 && <>{fmt(effort.estimate_minutes)} est</>}
      {partial && <span className="text-tertiary"> ({effort.estimated}/{effort.issues})</span>}
      {effort.spent_minutes > 0 && (
        <>
          {effort.estimated > 0 && " · "}
          {fmt(effort.spent_minutes)} spent
        </>
      )}
    </span>
  );
}

/**
 * ChecklistChip shows `- [ ]` progress from the body — a definition-of-done nobody can
 * see the state of without opening the issue is one nobody uses. Goes solid when
 * everything is ticked, which is the only state worth a colour.
 */
export function ChecklistChip({ progress }: { progress?: { done: number; total: number } }) {
  if (!progress || progress.total === 0) return null;
  const complete = progress.done === progress.total;
  const title = `${progress.done} of ${progress.total} checklist items done`;
  if (complete) {
    return (
      <StatusTag status="ok" title={title} className={`font-mono ${ONE_LINE}`}>
        {progress.done}/{progress.total}
      </StatusTag>
    );
  }
  return (
    <Attr title={title} className="font-mono">
      ☐ {progress.done}/{progress.total}
    </Attr>
  );
}

/** EstimateChip is the compact list-row form: just the estimate, muted. */
export function EstimateChip({ minutes }: { minutes?: number | null }) {
  if (!minutes) return null;
  return (
    <Attr title={`Estimated ${formatMinutesLong(minutes)}`} className="font-mono">
      {formatMinutes(minutes)}
    </Attr>
  );
}

// ── Labels ────────────────────────────────────────────────────────────────
/** A label is an attribute, not a status: an outlined word with no glyph and no status colour. */
export function LabelChip({ name }: { name: string }) {
  return <Attr>{name}</Attr>;
}
