import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { api, type DashboardOverview, type Issue, type IssueStatus } from "../../lib/api";
import { useProject } from "../../lib/project";
import { issueKeys } from "../../lib/queryKeys";
import { describeActivity, timeAgo } from "../../lib/activity";
import { formatMinutes } from "../../lib/duration";
import { Avatar, issueStatus, PriorityText, StatusDot, statusLabel, StatusPill } from "../../components/Badges";
import { StatusDot as OmniDot, type Status } from "../../components/omni";

const empty: DashboardOverview = {
  open_issues: 0,
  critical_issues: 0,
  avg_resolution_hours: 0,
  mttr_hours: 0,
  regression_rate: 0,
  issues_by_status: {},
  issues_by_component: {},
  team_workload: {},
  recent_activity: [],
};

// Row caps for the two list-shaped widgets. Past this a card stops being scannable and
// the issue list is the better tool — but both state what they hid rather than just
// stopping, so a truncated card never reads as a complete one.
const GADGET_ROWS = 6;
const BAR_ROWS = 8;

const STATUS_ORDER = ["open", "in_progress", "blocked", "ready_for_review", "resolved", "closed", "reopened"];

// The status breakdown takes each status's own colour (status-tag.md); the label beside
// each bar carries the glyph and the word.
const statusBar: Record<Status, string> = {
  critical: "bg-critical",
  warning: "bg-warning",
  ok: "bg-ok",
  info: "bg-info",
  neutral: "bg-neutral",
};
const barColor = (status: string) => statusBar[issueStatus[status as IssueStatus] ?? "neutral"];

// A decorative mark beside each activity line; the verb is in the sentence. Red is for
// critical only, so a new issue is info rather than the old red.
function activityDot(verb: string): string {
  if (verb.includes("resolved") || verb.includes("closed")) return "bg-ok";
  if (verb.includes("created")) return "bg-info";
  return "bg-neutral";
}

export function Dashboard() {
  const { projectKey } = useProject();
  const { data = empty, isError, isLoading } = useQuery({
    queryKey: ["dashboard", projectKey],
    queryFn: () => api.dashboard(projectKey),
    enabled: !!projectKey,
  });

  const hours = (h: number) => (h > 0 ? `${h.toFixed(1)}h` : "—");
  const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
  const components = sortedEntries(data.issues_by_component);

  return (
    <div>
      {/* Topbar */}
      <div className="sticky top-0 z-10 flex items-end justify-between border-b border-subtle bg-surface px-4 md:px-9 pb-5 pt-7 backdrop-blur">
        <div className="flex flex-col gap-1.5">
          <h1 className="o-page-header__title">Dashboard</h1>
          <p className="o-page-header__lead text-sm">
            {isLoading
              ? "Loading…"
              : isError
                ? "Could not load dashboard"
                : `Project ${projectKey || "—"} · health overview`}
          </p>
        </div>
        <RangeControl />
      </div>

      <div className="flex max-w-6xl flex-col gap-4 px-4 md:px-9 py-8">
        {/* KPIs */}
        <dl className="o-stats">
          <Kpi label="Open issues" value={String(data.open_issues)} foot={`${data.critical_issues} critical open`} />
          <Kpi
            label="Critical · open"
            value={String(data.critical_issues)}
            foot={
              data.critical_issues > 0 ? (
                <OmniDot status="critical">needs triage</OmniDot>
              ) : (
                <OmniDot status="ok">all clear</OmniDot>
              )
            }
          />
          <Kpi label="Avg resolution" value={hours(data.avg_resolution_hours)} foot="mean time to resolve" />
          <Kpi label="MTTR · 30d" value={hours(data.mttr_hours)} foot={`regression rate ${pct(data.regression_rate)}`} />
        </dl>

        <CommitmentsBand data={data} />

        {/* Gadgets. Three columns from xl, with the activity feed pinned to the last
            one and spanning the rows. The feed is the tallest thing here — a dozen
            rows against two or three bars — so stacking it underneath made the page
            the *sum* of the two; side by side it is the taller of them. Two columns
            below xl, because at tablet width a third column leaves a bar chart with
            about 10px of track. */}
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <IssueGadget
            title="Assigned to me"
            projectKey={projectKey}
            filter="assignee:@me is:open"
            emptyText="Nothing open is assigned to you."
          />
          <IssueGadget
            title="Needs triage"
            projectKey={projectKey}
            filter="is:open severity:critical"
            emptyText="No critical issues open — nice."
          />

          <Card title="Issues by status">
            <BarList
              entries={orderedEntries(data.issues_by_status, STATUS_ORDER)}
              renderLabel={(k) =>
                k in statusLabel ? <StatusDot status={k as IssueStatus} className="text-sm" /> : <span className="capitalize">{k.replace(/_/g, " ")}</span>
              }
              color={barColor}
              labelWidth="w-28"
            />
          </Card>

          {/* Hidden when nobody has open work, matching the effort and component
              cards below. A card whose only content is "No data yet." teaches people
              to skim past that whole region of the page. */}
          {Object.keys(data.team_workload).length > 0 && (
            <Card title="Team workload · open">
              <BarList
                entries={sortedEntries(data.team_workload)}
                renderLabel={(name) => (
                  <span className="flex items-center gap-2.5">
                    <Avatar user={{ id: name, email: name, display_name: name }} size={24} />
                    <span className="w-16 truncate text-primary">{name}</span>
                  </span>
                )}
                color={() => "bg-series-1"}
              />
            </Card>
          )}

          {/* Effort and issue count are two different questions, so they get two
              charts rather than one bar carrying both. Only rendered when anything
              is estimated — an empty card would just teach people to ignore it. */}
          {Object.keys(data.remaining_by_assignee ?? {}).length > 0 && (
            <Card title="Remaining effort · open">
              <BarList
                entries={sortedEntries(data.remaining_by_assignee ?? {})}
                renderLabel={(name) => (
                  <span className="flex items-center gap-2.5">
                    <Avatar user={{ id: name, email: name, display_name: name }} size={24} />
                    <span className="w-16 truncate text-primary">{name}</span>
                  </span>
                )}
                color={() => "bg-series-1"}
                formatValue={formatMinutes}
              />
            </Card>
          )}

          {components.length > 0 && (
            <Card title="Issues by component">
              <BarList entries={components} renderLabel={(k) => <span className="capitalize">{k}</span>} color={() => "bg-series-1"} labelWidth="w-28" />
            </Card>
          )}

          {/* Placed explicitly rather than left to auto-flow. The old span was
              conditioned on a components card existing, which is only the right answer
              by coincidence: without components this sat alone in the left column with
              the entire right half of its row — 470x450px — empty. */}
          <Card
            title="Recent activity"
            className="lg:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-start-1 xl:row-span-3"
          >
            {data.recent_activity.length === 0 ? (
              <p className="text-sm text-tertiary">No activity yet.</p>
            ) : (
              <ul className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto xl:max-h-[360px]">
                {data.recent_activity.map((a) => (
                  <li key={a.id} className="flex items-center gap-3">
                    <span aria-hidden="true" className={`h-[7px] w-[7px] shrink-0 rounded-full ${activityDot(a.verb)}`} />
                    <span className="grow text-sm text-secondary">
                      <span className="text-primary">{a.actor?.display_name ?? "system"}</span> {describeActivity(a)}
                      {a.issue_key && (
                        <>
                          {" "}
                          <Link to={`/issues/${a.issue_key}`} className="font-mono text-accent hover:underline">
                            {a.issue_key}
                          </Link>
                        </>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-tertiary">
                      {timeAgo(a.occurred_at).replace(" ago", "")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

// A gadget listing issues from a saved filter, deep-linking to the full filtered list.
function IssueGadget({
  title,
  projectKey,
  filter,
  emptyText,
}: {
  title: string;
  projectKey: string;
  filter: string;
  emptyText: string;
}) {
  const issues = useQuery({
    queryKey: issueKeys.gadget(projectKey, filter, GADGET_ROWS),
    // Fetch what is rendered. This asked for the default page of 50 to display six,
    // which on a 300-issue project pulls 100 rows across the two gadgets per visit.
    // `total` below is the unpaged count, so "+N more" stays right regardless.
    queryFn: () => api.listIssues(projectKey, filter, "", GADGET_ROWS),
    enabled: !!projectKey,
  });
  const items = issues.data?.items ?? [];
  const total = issues.data?.total ?? items.length;

  return (
    <Card
      title={title}
      count={issues.isSuccess ? total : undefined}
      action={{ label: "View all", to: `/issues?filter=${encodeURIComponent(filter)}` }}
    >
      {issues.isLoading ? (
        <p className="text-sm text-tertiary">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-tertiary">{emptyText}</p>
      ) : (
        <ul className="-my-1 flex flex-col">
          {items.map((i: Issue) => (
            <li key={i.id}>
              <Link
                to={`/issues/${i.key}`}
                className="-mx-2 flex items-center gap-3 rounded-control px-2 py-2 transition hover:bg-hover"
              >
                <span className="w-[70px] shrink-0 font-mono text-sm font-medium text-accent">{i.key}</span>
                <span className="grow truncate text-sm text-primary">{i.title}</span>
                <span className="hidden shrink-0 sm:block">
                  <PriorityText priority={i.priority} />
                </span>
                {/* The title is the only thing here you cannot get from anywhere
                    else, so the trimmings give way first: at three columns these
                    cards are a third of their old width, and a full status pill left
                    the title rendering as "regre…". */}
                <span className="hidden shrink-0 lg:block xl:hidden">
                  <StatusPill status={i.status} />
                </span>
                <span className="shrink-0 lg:hidden xl:block">
                  <StatusDot status={i.status} />
                </span>
              </Link>
            </li>
          ))}
          {total > GADGET_ROWS && (
            <li className="px-2 pt-2 font-mono text-xs text-tertiary">+{total - GADGET_ROWS} more</li>
          )}
        </ul>
      )}
    </Card>
  );
}

/**
 * CommitmentsBand surfaces the promises this project is currently failing.
 *
 * It renders nothing when there is nothing to say. A permanent row of zeros is what
 * a status board looks like; this is an alert band, and one that is usually empty is
 * one people believe when it is not.
 */
function CommitmentsBand({ data }: { data: DashboardOverview }) {
  const breached = data.sla_breached_issues ?? 0;
  const atRisk = data.sla_at_risk_issues ?? 0;
  const overdue = data.overdue_issues ?? 0;
  if (breached + atRisk + overdue === 0) return null;

  const cells: { label: string; count: number; filter: string; tone: string }[] = [
    { label: "SLA breached", count: breached, filter: "is:open sla:breached", tone: "critical" },
    { label: "SLA at risk", count: atRisk, filter: "is:open sla:at-risk", tone: "high" },
    { label: "Overdue", count: overdue, filter: "is:open due:overdue", tone: "high" },
  ].filter((c) => c.count > 0);

  return (
    <div className="o-card flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 flex-row">
      <span className="text-sm font-semibold text-secondary">Commitments</span>
      {cells.map((c) => (
        <Link
          key={c.label}
          to={`/issues?filter=${encodeURIComponent(c.filter)}`}
          className="flex items-baseline gap-2 transition hover:opacity-80"
        >
          <span className="text-2xl font-bold leading-none text-primary tabular-nums">{c.count}</span>
          <OmniDot status={c.tone === "critical" ? "critical" : "warning"} className="text-sm font-medium">
            {c.label}
          </OmniDot>
        </Link>
      ))}
    </div>
  );
}

/** A KPI is an Omni UI stat tile. The value is never coloured; a status goes in the meta line. */
function Kpi({ label, value, foot }: { label: string; value: string; foot?: ReactNode }) {
  return (
    <div className="o-stat">
      <dt className="o-stat__label">{label}</dt>
      <dd className="o-stat__value">{value}</dd>
      {foot && <dd className="o-stat__meta">{foot}</dd>}
    </div>
  );
}

function Card({
  title,
  count,
  action,
  children,
  className,
}: {
  title: string;
  count?: number;
  action?: { label: string; to: string };
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`o-card ${className ?? ""}`}>
      <header className="o-card__header">
        <h2 className="o-card__title">
          {title}
          {count != null && <span className="ml-2 font-mono text-xs font-normal text-secondary">{count}</span>}
        </h2>
        {action && (
          <Link to={action.to} className="shrink-0 text-sm font-medium">
            {action.label}
          </Link>
        )}
      </header>
      <div className="o-card__body min-h-0 flex-1">{children}</div>
    </section>
  );
}

function BarList({
  entries,
  renderLabel,
  color,
  labelWidth,
  formatValue,
  maxRows = BAR_ROWS,
}: {
  entries: [string, number][];
  renderLabel: (key: string) => ReactNode;
  color: (key: string) => string;
  labelWidth?: string;
  /** Renders the trailing value; defaults to the raw count. */
  formatValue?: (value: number) => string;
  /** Rows before the tail collapses into a "+N more" line. */
  maxRows?: number;
}) {
  if (entries.length === 0) return <p className="text-sm text-tertiary">No data yet.</p>;
  // Scaled to the peak across *every* entry, not just the visible ones, so hiding the
  // tail never silently rescales the bars that stay.
  const peak = Math.max(...entries.map(([, v]) => v), 1);
  const shown = entries.slice(0, maxRows);
  const hidden = entries.length - shown.length;
  return (
    <div className="flex flex-col gap-3">
      {shown.map(([key, value]) => (
        <div key={key} className="flex items-center gap-3.5">
          <span className={`shrink-0 text-sm text-secondary ${labelWidth ?? ""}`}>{renderLabel(key)}</span>
          <div className="h-2 grow overflow-hidden rounded-[4px] bg-sunken">
            <div className={`h-full rounded-[4px] ${color(key)}`} style={{ width: `${Math.round((value / peak) * 100)}%` }} />
          </div>
          <span className="w-10 shrink-0 text-right font-mono text-sm font-semibold text-primary">
            {formatValue ? formatValue(value) : value}
          </span>
        </div>
      ))}
      {/* Never a silent truncation: a card that quietly drops half a project's
          components reads as though those components have no issues. */}
      {hidden > 0 && <p className="font-mono text-xs text-tertiary">+{hidden} more not shown</p>}
    </div>
  );
}

function orderedEntries(data: Record<string, number>, order: string[]): [string, number][] {
  return Object.entries(data).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
}

function sortedEntries(data: Record<string, number>): [string, number][] {
  return Object.entries(data).sort((a, b) => b[1] - a[1]);
}

function RangeControl() {
  return (
    <div className="flex items-center gap-0.5 rounded-control border border-subtle bg-sunken p-0.5">
      {["7d", "30d", "90d"].map((r) =>
        r === "30d" ? (
          <span key={r} className="rounded-[7px] border border-subtle bg-surface px-3 py-1.5 text-sm font-semibold text-primary">
            {r}
          </span>
        ) : (
          <span key={r} title="Range selection coming soon" className="cursor-default rounded-[7px] px-3 py-1.5 text-sm text-tertiary">
            {r}
          </span>
        ),
      )}
    </div>
  );
}
