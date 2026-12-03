import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, type Milestone } from "../../lib/api";
import { useProject } from "../../lib/project";
import { EffortNote } from "../../components/Badges";
import { IconPlus } from "../../components/icons";
import { Notice, StatusDot, StatusTag } from "../../components/omni";
import { confirmDialog } from "../../components/confirm";

const CAN_MANAGE = new Set(["owner", "admin", "maintainer"]);

export function Milestones() {
  const qc = useQueryClient();
  const { projectKey } = useProject();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const canManage = CAN_MANAGE.has(me.data?.role ?? "");

  const milestones = useQuery({
    queryKey: ["milestones", projectKey],
    queryFn: () => api.listMilestones(projectKey),
    enabled: !!projectKey,
  });

  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState("");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["milestones", projectKey] });
  const create = useMutation({
    mutationFn: () => api.createMilestone(projectKey, { title: title.trim(), due_on: dueOn || undefined }),
    onSuccess: () => {
      setTitle("");
      setDueOn("");
      invalidate();
    },
  });
  const setState = useMutation({
    mutationFn: ({ id, state }: { id: string; state: "open" | "closed" }) => api.updateMilestone(id, { state }),
    onSuccess: invalidate,
  });
  const del = useMutation({ mutationFn: (id: string) => api.deleteMilestone(id), onSuccess: invalidate });

  const items = milestones.data?.items ?? [];

  return (
    <div>
      <div className="sticky top-0 z-10 flex flex-col gap-1.5 border-b border-subtle bg-surface px-4 md:px-9 pb-5 pt-7 backdrop-blur">
        <h1 className="o-page-header__title">Milestones</h1>
        <p className="o-page-header__lead text-sm">
          {projectKey} · {items.filter((m) => m.state === "open").length} open
        </p>
      </div>

      <div className="flex max-w-3xl flex-col gap-6 px-4 md:px-9 py-8">
        {canManage && (
          <div className="o-card flex items-end gap-3 p-4 flex-row">
            <label className="grow text-sm">
              <span className="text-caption font-semibold mb-1 block text-secondary">
                New milestone
              </span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && title.trim()) create.mutate();
                }}
                placeholder="e.g. v1.1, Beta launch"
                className="o-input w-full"
              />
            </label>
            <label className="text-sm">
              <span className="text-caption font-semibold mb-1 block text-secondary">
                Due (optional)
              </span>
              <input
                type="date"
                value={dueOn}
                onChange={(e) => setDueOn(e.target.value)}
                className="o-input w-auto"
              />
            </label>
            <button
              disabled={!title.trim() || create.isPending}
              onClick={() => create.mutate()}
              className="o-btn o-btn--primary gap-1.5"
            >
              <IconPlus size={15} />
              Add
            </button>
          </div>
        )}
        {create.isError && <Notice status="critical">{(create.error as Error).message}</Notice>}

        <div className="flex flex-col gap-3">
          {milestones.isLoading && <div className="text-sm text-secondary">Loading…</div>}
          {milestones.isSuccess && items.length === 0 && (
            <div className="rounded-card border border-dashed border-subtle p-8 text-center text-sm text-tertiary">
              No milestones yet{canManage ? " — create the first one above." : "."}
            </div>
          )}
          {items.map((m) => (
            <MilestoneCard
              key={m.id}
              m={m}
              canManage={canManage}
              onToggle={() => setState.mutate({ id: m.id, state: m.state === "open" ? "closed" : "open" })}
              onDelete={async () => {
                if (await confirmDialog(`Delete milestone “${m.title}”? Its issues are kept (milestone unset).`, { confirmLabel: "Delete milestone" }))
                  del.mutate(m.id);
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function MilestoneCard({
  m,
  canManage,
  onToggle,
  onDelete,
}: {
  m: Milestone;
  canManage: boolean;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const total = m.open_issues + m.closed_issues;
  const pct = total === 0 ? 0 : Math.round((m.closed_issues / total) * 100);
  // Compare as ISO date strings — parsing "YYYY-MM-DD" with Date() lands on UTC
  // midnight and shifts a day in western timezones.
  const dueStr = m.due_on ? m.due_on.slice(0, 10) : null;
  const overdue = m.state === "open" && dueStr && dueStr < new Date().toISOString().slice(0, 10);

  return (
    <div className={`o-card flex flex-col gap-3 p-5 ${m.state === "closed" ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to={`/issues?filter=${encodeURIComponent(`milestone:${m.id}`)}`}
          className="text-base font-semibold text-primary transition hover:text-accent"
        >
          {m.title}
        </Link>
        <StatusTag status={m.state === "open" ? "info" : "neutral"} className="capitalize">
          {m.state}
        </StatusTag>
        {dueStr && (
          overdue ? (
            <StatusDot status="warning" className="font-mono text-xs font-semibold">
              due {dueStr} · overdue
            </StatusDot>
          ) : (
            <span className="font-mono text-xs text-tertiary">due {dueStr}</span>
          )
        )}
        <span className="grow" />
        {canManage && (
          <>
            <button
              onClick={onToggle}
              className="o-btn o-btn--secondary shrink-0"
            >
              {m.state === "open" ? "Close" : "Reopen"}
            </button>
            <button
              onClick={onDelete}
              className="o-btn o-btn--secondary o-btn--destructive-text shrink-0"
            >
              Delete
            </button>
          </>
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="h-1.5 grow overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="shrink-0 font-mono text-xs text-tertiary">
          {m.closed_issues}/{total} done · {pct}%
        </span>
        <span className="shrink-0 font-mono text-xs text-tertiary">
          <EffortNote effort={m.effort} />
        </span>
      </div>
    </div>
  );
}
