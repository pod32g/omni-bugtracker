import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, type Board as BoardConfig, type BoardColumn, type Issue, type IssueStatus } from "../../lib/api";
import { useProject } from "../../lib/project";
import { issueKeys } from "../../lib/queryKeys";
import { useShortcut } from "../../lib/shortcuts";
import { Avatar, LabelChip, PriorityText, SeverityBar, SeverityDot, statusLabel } from "../../components/Badges";
import { BulkBar } from "../../components/BulkBar";
import { IconGear, IconPlus } from "../../components/icons";
import { Notice, StatusDot, StatusTag } from "../../components/omni";

const CAN_MANAGE = new Set(["owner", "admin", "maintainer"]);
const ALL_STATUSES: IssueStatus[] = [
  "open", "in_progress", "blocked", "ready_for_review", "resolved", "closed", "reopened",
];
const BOARD_PAGE_SIZE = 200; // the API's per-request ceiling
// Upper bound on how much a board will pull. Past this the view is unusable anyway;
// the header says so explicitly rather than quietly rendering a partial board.
const BOARD_MAX_ISSUES = 2000;

export function Board() {
  const { projectKey } = useProject();
  const qc = useQueryClient();
  const [configuring, setConfiguring] = useState(false);

  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const canManage = CAN_MANAGE.has(me.data?.role ?? "");
  const iterations = useQuery({
    queryKey: ["iterations", projectKey],
    queryFn: () => api.listIterations(projectKey),
    enabled: !!projectKey,
  });
  const activeIteration = iterations.data?.items.find((i) => i.state === "active");
  // Scoped to the current iteration by default when there is one: a board showing the
  // whole project (UMAOS is 472 issues) is a list with extra steps. `scope` is state
  // rather than derived, so the toggle survives the iterations query refetching.
  const [scope, setScope] = useState<"iteration" | "all">("iteration");
  const iterationScoped = scope === "iteration" && !!activeIteration;
  const boardFilter = iterationScoped ? `iteration:"${activeIteration.name}"` : "";
  const board = useQuery({
    queryKey: ["board", projectKey],
    queryFn: () => api.getBoard(projectKey),
    enabled: !!projectKey,
  });
  // A board must show the whole project: column contents and WIP warnings are
  // computed from what's loaded, so a partial page renders a quietly wrong board.
  // Pages until every issue is in hand (the API caps a single request at 200).
  const issues = useInfiniteQuery({
    queryKey: issueKeys.board(projectKey, boardFilter),
    queryFn: ({ pageParam }) => api.listIssues(projectKey, boardFilter, "rank", BOARD_PAGE_SIZE, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < Math.min(last.total, BOARD_MAX_ISSUES) ? loaded : undefined;
    },
    enabled: !!projectKey,
  });

  // Keep pulling pages until the project is fully loaded or the ceiling is hit.
  //
  // A failed page leaves `hasNextPage` true, so this must not re-fire on failure:
  // `isFetchingNextPage` flipping back to false is itself a dependency change, which
  // turns one broken page into an unbounded request loop against the same endpoint —
  // the failure mode the inbox poller documents at 30s intervals, here with no delay
  // at all. `isFetchNextPageError` latches until a manual retry succeeds.
  // Destructured so the dependency array names values rather than reaching through
  // `issues` — which is a new object every render, and which exhaustive-deps therefore
  // (correctly) refuses to accept as a stable dependency.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = issues;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const transition = useMutation({
    mutationFn: ({ key, to }: { key: string; to: IssueStatus }) => api.transition(key, to),
    onSuccess: () => qc.invalidateQueries({ queryKey: issueKeys.all }),
  });
  // Ranking is a separate call from the transition: a card can move column, position,
  // or both, and a drop that only reorders must not pretend to be a status change.
  const rank = useMutation({
    mutationFn: ({ key, after, before }: { key: string; after: string; before: string }) =>
      api.rankIssue(key, after, before),
    onSuccess: () => qc.invalidateQueries({ queryKey: issueKeys.all }),
  });

  // Selection for the bulk bar, by issue id. The usual reason to want it here is a
  // Done column that needs closing or archiving in one go rather than card by card.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Where a shift-click range starts: the card last clicked. A ref because moving it
  // changes nothing on screen.
  const anchor = useRef<string | null>(null);
  // A different scope or project is a different set of cards; a selection carried
  // over would act on issues that are no longer on screen.
  useEffect(() => {
    setSelected(new Set());
    anchor.current = null;
  }, [projectKey, boardFilter]);
  useShortcut((e) => {
    if (e.key === "Escape" && selected.size > 0) setSelected(new Set());
  });

  /**
   * Toggles one card, or with `range` selects every card between the anchor and this
   * one. A range only spans the cards of one column (in one lane): across columns
   * there is no order to take "between" from.
   */
  const selectCard = (issue: Issue, colIssues: Issue[], range: boolean) => {
    const from = range ? colIssues.findIndex((i) => i.id === anchor.current) : -1;
    const to = colIssues.findIndex((i) => i.id === issue.id);
    setSelected((s) => {
      const next = new Set(s);
      if (from >= 0 && to >= 0) {
        for (const i of colIssues.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(i.id);
      } else if (next.has(issue.id)) next.delete(issue.id);
      else next.add(issue.id);
      return next;
    });
    anchor.current = issue.id;
  };
  const selectColumn = (colIssues: Issue[], on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      for (const i of colIssues) {
        if (on) next.add(i.id);
        else next.delete(i.id);
      }
      return next;
    });

  const items = issues.data?.pages.flatMap((p) => p.items) ?? [];
  const total = issues.data?.pages[0]?.total ?? 0;
  const truncated = items.length < total;
  // Only ids still on the board: a card that left it (archived or moved elsewhere,
  // perhaps by somebody else) must not ride along in the next bulk action unseen.
  const selectedIds = items.filter((i) => selected.has(i.id)).map((i) => i.id);
  const columns = board.data?.columns ?? [];
  const swimlane = board.data?.swimlane ?? "none";

  // Lanes: one pseudo-lane when swimlanes are off, otherwise group by assignee/priority.
  const lanes = useMemo(() => {
    if (swimlane === "none") return [{ label: "", issues: items }];
    const groups = new Map<string, Issue[]>();
    for (const i of items) {
      const label = swimlane === "assignee" ? (i.assignee?.display_name ?? i.assignee?.email ?? "Unassigned") : i.priority.toUpperCase();
      groups.set(label, [...(groups.get(label) ?? []), i]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, laneIssues]) => ({ label, issues: laneIssues }));
  }, [items, swimlane]);

  /**
   * A drop carries both the column and the position within it. `atIndex` is where the
   * card landed among that column's cards as currently rendered; the two keys either
   * side of it are what the server ranks between.
   */
  const onDropAt = (col: BoardColumn, colIssues: Issue[]) => (atIndex: number) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const key = e.dataTransfer.getData("text/plain");
    const cur = items.find((i) => i.key === key);
    if (!key || !cur) return;

    if (!col.statuses.includes(cur.status)) transition.mutate({ key, to: col.statuses[0] });

    // Neighbours are computed with the dragged card removed, so dropping it one slot
    // down from where it already is does not rank it against itself.
    const without = colIssues.filter((i) => i.key !== key);
    const target = Math.max(0, Math.min(atIndex, without.length));
    rank.mutate({
      key,
      after: without[target - 1]?.key ?? "",
      before: without[target]?.key ?? "",
    });
  };

  return (
    // Room under the last cards while the bulk bar floats over the bottom of the page.
    <div className={selectedIds.length > 0 ? "pb-24" : ""}>
      <div className="sticky top-0 z-10 flex items-end justify-between border-b border-subtle bg-surface px-4 md:px-9 pb-5 pt-7 backdrop-blur">
        <div className="flex flex-col gap-1.5">
          <h1 className="o-page-header__title">Board</h1>
          <p className="o-page-header__lead text-sm">
            {issues.isLoading || issues.isFetchingNextPage
              ? `Loading… ${items.length}/${total}`
              : `Project ${projectKey || "—"} · ${items.length} issues`}
            {swimlane !== "none" && ` · lanes by ${swimlane}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {transition.isPending && <span className="font-mono text-xs text-tertiary">Moving…</span>}
          {canManage && board.data && (
            <button
              onClick={() => setConfiguring((c) => !c)}
              aria-pressed={configuring}
              className={`flex h-9 items-center gap-1.5 rounded-control border px-3 text-sm font-medium transition ${
                configuring ? "border-accent bg-selected text-accent" : "border-subtle text-secondary hover:border-strong hover:text-primary"
              }`}
            >
              <IconGear size={15} />
              Configure
            </button>
          )}
        </div>
      </div>

      {activeIteration && (
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle px-4 md:px-9 py-3">
          <span className="text-caption font-semibold text-secondary">Scope</span>
          {(
            [
              ["iteration", activeIteration.name],
              ["all", "Whole project"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setScope(value)}
              aria-pressed={scope === value}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                scope === value
                  ? "border-accent bg-selected text-accent"
                  : "border-subtle text-secondary hover:border-strong hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
          <Link
            to={`/issues?filter=${encodeURIComponent("is:open iteration:none")}`}
            className="ml-auto text-xs font-semibold text-accent transition hover:opacity-80"
          >
            Backlog →
          </Link>
        </div>
      )}

      {configuring && board.data && <BoardConfigPanel board={board.data} projectKey={projectKey} />}

      {issues.isError && <div className="px-4 md:px-9 py-6">
          <Notice status="critical" inline={false}>{(issues.error as Error).message}</Notice>
        </div>}
      {board.isError && <div className="px-4 md:px-9 py-6">
          <Notice status="critical" inline={false}>{(board.error as Error).message}</Notice>
        </div>}
      {transition.isError && (
        <div className="px-4 md:px-9 py-3">
          <Notice status="critical" inline={false}>{(transition.error as Error).message}</Notice>
        </div>
      )}
      {/*
        Truncation has two causes and they need different words. Hitting the cap is
        expected and the advice is to filter. A failed page is a broken board: columns
        and WIP counts are derived from what loaded, so the numbers on screen are
        wrong rather than merely partial, and saying "capped" there would report a
        fault as a limit.
      */}
      {isFetchNextPageError && (
        <div className="px-4 py-3 md:px-9">
          <Notice
            status="critical"
            action={
              <button type="button" onClick={() => fetchNextPage()} className="o-btn o-btn--secondary shrink-0">
                Retry
              </button>
            }
          >
            Couldn&rsquo;t load all issues — showing {items.length} of {total}. Column counts and WIP warnings are
            incomplete.
          </Notice>
        </div>
      )}
      {truncated && !isFetchingNextPage && !isFetchNextPageError && (
        <div className="px-4 md:px-9 py-3 text-sm text-secondary">
          Showing {items.length} of {total} issues — this board is capped at {BOARD_MAX_ISSUES}. Use the
          issue list with a filter to narrow it down.
        </div>
      )}

      <div className="flex flex-col gap-6 px-4 md:px-9 py-6">
        {lanes.map((lane) => (
          <div key={lane.label || "all"} className="flex flex-col gap-2">
            {lane.label && (
              <span className="text-caption font-semibold text-secondary">
                {lane.label} · {lane.issues.length}
              </span>
            )}
            <div className="flex snap-x snap-mandatory items-stretch gap-4 overflow-x-auto md:snap-none">
              {columns.map((col) => {
                const colIssues = lane.issues.filter((i) => col.statuses.includes(i.status));
                return (
                  <Column
                    key={col.id}
                    column={col}
                    issues={colIssues}
                    totalInColumn={items.filter((i) => col.statuses.includes(i.status)).length}
                    compact={swimlane !== "none"}
                    selected={selected}
                    selecting={selectedIds.length > 0}
                    onSelect={(issue, range) => selectCard(issue, colIssues, range)}
                    onSelectAll={(on) => selectColumn(colIssues, on)}
                    onDropAt={onDropAt(col, colIssues)}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {selectedIds.length > 0 && (
        <BulkBar ids={selectedIds} projectKey={projectKey} onDone={() => setSelected(new Set())} />
      )}
    </div>
  );
}

function Column({
  column,
  issues,
  totalInColumn,
  compact,
  selected,
  selecting,
  onSelect,
  onSelectAll,
  onDropAt,
}: {
  column: BoardColumn;
  issues: Issue[];
  totalInColumn: number;
  compact: boolean;
  selected: Set<string>;
  selecting: boolean;
  onSelect: (issue: Issue, range: boolean) => void;
  onSelectAll: (on: boolean) => void;
  onDropAt: (atIndex: number) => (e: DragEvent) => void;
}) {
  const overWip = column.wip_limit != null && totalInColumn > column.wip_limit;
  const selectedHere = issues.filter((i) => selected.has(i.id)).length;
  const allSelected = issues.length > 0 && selectedHere === issues.length;
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      // Dropping on the column background, not on a gap, means "the end".
      onDrop={onDropAt(issues.length)}
      // The row is items-stretch, so columns already match the tallest one; the
      // min-height only has to keep an all-empty board droppable. It used to reserve
      // a full viewport per column, which is why a board with three empty columns was
      // three screens of nothing.
      className={`flex w-[85vw] max-w-[300px] shrink-0 snap-start flex-col gap-3 rounded-card border p-3 sm:w-[300px] ${
        overWip ? "border-warning bg-warning-wash" : "border-subtle bg-sunken"
      } ${compact ? "min-h-[120px]" : "min-h-[180px]"}`}
    >
      <div className="flex items-center justify-between px-1">
        <span className="flex min-w-0 items-center gap-2">
          {/* Always visible, unlike the per-card boxes: "select the whole column" is
              the action people come to the board for, so it must not hide behind a hover. */}
          <input
            type="checkbox"
            aria-label={`Select all in ${column.name}`}
            title={issues.length > 0 ? `Select all ${issues.length} in ${column.name}` : undefined}
            disabled={issues.length === 0}
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = selectedHere > 0 && !allSelected;
            }}
            onChange={() => onSelectAll(!allSelected)}
            className="accent-accent disabled:opacity-30"
          />
          <span className="truncate text-sm font-semibold text-primary" title={column.statuses.map((s) => statusLabel[s]).join(", ")}>
            {column.name}
          </span>
        </span>
        {overWip ? (
          // Over the WIP limit is a warning (glyph and word), not critical.
          <StatusDot status="warning" className="font-mono text-xs font-semibold" title="Over the WIP limit">
            {totalInColumn}/{column.wip_limit}
            <span className="o-visually-hidden"> over the WIP limit</span>
          </StatusDot>
        ) : (
          <span className="font-mono text-xs text-tertiary">
            {column.wip_limit != null ? `${totalInColumn}/${column.wip_limit}` : issues.length}
          </span>
        )}
      </div>
      <div
        className={`flex flex-1 flex-col ${
          compact ? "" : "max-h-[calc(100vh-270px)] overflow-y-auto"
        }`}
      >
        {issues.map((i, index) => (
          <div key={i.id}>
            <DropGap onDrop={onDropAt(index)} />
            <BoardCard
              issue={i}
              selected={selected.has(i.id)}
              selecting={selecting}
              onSelect={(range) => onSelect(i, range)}
            />
          </div>
        ))}
        <DropGap onDrop={onDropAt(issues.length)} last />
        {issues.length === 0 && (
          <div className="grid min-h-[60px] flex-1 place-items-center rounded-control border border-dashed border-subtle text-xs text-tertiary">
            Drop here
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * DropGap is the target between two cards. It is a thin strip that grows and highlights
 * while a card is over it — without a visible landing zone, precise reordering is
 * guesswork, and the gap has to be reachable without being so tall it pushes the column
 * around whenever nothing is being dragged.
 */
function DropGap({ onDrop, last = false }: { onDrop: (e: DragEvent) => void; last?: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        onDrop(e);
      }}
      className={`rounded transition-all ${over ? "my-1 h-6 bg-selected" : last ? "h-2" : "h-1.5"}`}
    />
  );
}

// BoardConfigPanel edits swimlane + columns (rename, statuses, WIP, order, add/delete).
function BoardConfigPanel({ board, projectKey }: { board: BoardConfig; projectKey: string }) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["board", projectKey] });
  const [newName, setNewName] = useState("");

  const setSwimlane = useMutation({
    mutationFn: (swimlane: BoardConfig["swimlane"]) => api.updateBoard(board.id, { swimlane }),
    onSuccess: invalidate,
  });
  const patchCol = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof api.updateBoardColumn>[1] }) =>
      api.updateBoardColumn(id, patch),
    onSuccess: invalidate,
  });
  const addCol = useMutation({
    mutationFn: () => api.createBoardColumn(board.id, { name: newName.trim(), statuses: ["open"] }),
    onSuccess: () => {
      setNewName("");
      invalidate();
    },
  });
  const delCol = useMutation({ mutationFn: (id: string) => api.deleteBoardColumn(id), onSuccess: invalidate });

  const err = setSwimlane.error ?? patchCol.error ?? addCol.error ?? delCol.error;

  return (
    <div className="flex flex-col gap-3 border-b border-subtle bg-raised px-4 md:px-9 py-4">
      <div className="flex items-center gap-3">
        <span className="text-caption font-semibold text-secondary">Swimlanes</span>
        <select
          value={board.swimlane}
          onChange={(e) => setSwimlane.mutate(e.target.value as BoardConfig["swimlane"])}
          className="o-input w-auto"
        >
          <option value="none">none</option>
          <option value="assignee">by assignee</option>
          <option value="priority">by priority</option>
        </select>
      </div>

      <div className="flex flex-col gap-2">
        {board.columns.map((col, idx) => (
          <ColumnConfigRow
            key={col.id}
            column={col}
            isFirst={idx === 0}
            isLast={idx === board.columns.length - 1}
            onPatch={(patch) => patchCol.mutate({ id: col.id, patch })}
            onDelete={() => {
              if (window.confirm(`Delete column “${col.name}”? Issues keep their status.`)) delCol.mutate(col.id);
            }}
          />
        ))}
        <div className="flex items-center gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newName.trim()) addCol.mutate();
            }}
            placeholder="New column name…"
            className="o-input w-48"
          />
          <button
            disabled={!newName.trim() || addCol.isPending}
            onClick={() => addCol.mutate()}
            className="o-btn o-btn--primary gap-1"
          >
            <IconPlus size={13} />
            Add column
          </button>
        </div>
      </div>
      {err && <p className="text-sm text-critical">{(err as Error).message}</p>}
    </div>
  );
}

function ColumnConfigRow({
  column,
  isFirst,
  isLast,
  onPatch,
  onDelete,
}: {
  column: BoardColumn;
  isFirst: boolean;
  isLast: boolean;
  onPatch: (patch: { name?: string; statuses?: IssueStatus[]; wip_limit?: number; position?: number }) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(column.name);
  const toggleStatus = (s: IssueStatus) => {
    const next = column.statuses.includes(s)
      ? column.statuses.filter((v) => v !== s)
      : [...column.statuses, s];
    if (next.length > 0) onPatch({ statuses: next });
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-control border border-subtle bg-surface px-3 py-2">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const n = name.trim();
          if (n && n !== column.name) onPatch({ name: n });
          else setName(column.name);
        }}
        className="w-32 rounded-control border border-transparent bg-transparent px-1.5 py-1 text-sm font-semibold text-primary transition hover:border-subtle focus:border-accent"
      />
      <div className="flex flex-wrap gap-1">
        {ALL_STATUSES.map((s) => {
          const active = column.statuses.includes(s);
          return (
            <button
              key={s}
              onClick={() => toggleStatus(s)}
              aria-pressed={active}
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] transition ${
                active
                  ? "border-accent bg-selected text-accent"
                  : "border-subtle text-tertiary hover:border-strong"
              }`}
            >
              {s}
            </button>
          );
        })}
      </div>
      <span className="grow" />
      <label className="flex items-center gap-1 font-mono text-xs text-tertiary">
        wip
        <input
          type="number"
          min={0}
          value={column.wip_limit ?? ""}
          placeholder="∞"
          onChange={(e) => onPatch({ wip_limit: e.target.value === "" ? -1 : Number(e.target.value) })}
          className="o-input w-14"
        />
      </label>
      <button
        disabled={isFirst}
        onClick={() => onPatch({ position: column.position - 1 })}
        aria-label="Move column left"
        className="rounded-control border border-subtle px-2 py-1 text-xs text-secondary transition hover:border-strong disabled:opacity-30"
      >
        ←
      </button>
      <button
        disabled={isLast}
        onClick={() => onPatch({ position: column.position + 1 })}
        aria-label="Move column right"
        className="rounded-control border border-subtle px-2 py-1 text-xs text-secondary transition hover:border-strong disabled:opacity-30"
      >
        →
      </button>
      <button
        onClick={onDelete}
        className="rounded-control border border-subtle px-2 py-1 text-xs text-secondary transition hover:border-strong hover:text-primary"
      >
        ✕
      </button>
    </div>
  );
}

function BoardCard({
  issue,
  selected,
  selecting,
  onSelect,
}: {
  issue: Issue;
  selected: boolean;
  selecting: boolean;
  onSelect: (range: boolean) => void;
}) {
  return (
    <div className="group relative">
      <Link
        to={`/issues/${issue.key}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", issue.key);
          e.dataTransfer.effectAllowed = "move";
        }}
        // Shift-click selects a range and ⌘/Ctrl-click toggles one card, as in a file
        // manager; a plain click still opens the issue.
        onClick={(e) => {
          if (!e.shiftKey && !e.metaKey && !e.ctrlKey) return;
          e.preventDefault();
          onSelect(e.shiftKey);
        }}
        // "x" on a focused card, matching the issue list. The list has a j/k cursor
        // to give it focus; here Tab does.
        onKeyDown={(e) => {
          if (e.key !== "x" || e.metaKey || e.ctrlKey || e.altKey) return;
          e.preventDefault();
          onSelect(false);
        }}
        className={`flex cursor-grab flex-col gap-2 rounded-control border p-2.5 transition active:cursor-grabbing ${
          selected ? "border-accent bg-selected" : "border-subtle bg-surface hover:border-strong"
        }`}
      >
        <div className="flex items-start gap-2 pr-5">
          <SeverityBar severity={issue.severity} />
          <span className="grow text-sm font-medium leading-tight text-primary">{issue.title}</span>
        </div>
        {issue.open_blockers > 0 && (
          <StatusTag status="warning" className="self-start">
            blocked · {issue.open_blockers}
          </StatusTag>
        )}
        {issue.labels && issue.labels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {issue.labels.slice(0, 2).map((l) => (
              <LabelChip key={l} name={l} />
            ))}
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <span className="font-mono text-xs font-medium text-accent">{issue.key}</span>
            <PriorityText priority={issue.priority} />
            {/* The rail is colour only, so the card says the severity in words too. */}
            {issue.severity && <SeverityDot severity={issue.severity} />}
          </span>
          <Avatar user={issue.assignee} size={22} />
        </div>
      </Link>
      {/* A sibling of the link rather than inside it, so ticking it never navigates
          and never starts a drag. Hidden until hover or focus so a board nobody is
          selecting on looks as it did; shown on every card once anything is selected,
          and always on touch screens, which have no hover to reveal it. */}
      <input
        type="checkbox"
        aria-label={`Select ${issue.key}`}
        checked={selected}
        readOnly
        onClick={(e) => onSelect(e.shiftKey)}
        className={`absolute right-2.5 top-2.5 accent-accent transition-opacity ${
          selected || selecting
            ? "opacity-100"
            : "opacity-0 focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        }`}
      />
    </div>
  );
}
