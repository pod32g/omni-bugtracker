import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, type Release } from "../../lib/api";
import { useProject } from "../../lib/project";
import { timeAgo } from "../../lib/activity";
import { EffortNote } from "../../components/Badges";
import { IconPlus, IconTag } from "../../components/icons";
import { Notice, StatusTag } from "../../components/omni";
import { confirmDialog } from "../../components/confirm";

const CAN_MANAGE = new Set(["owner", "admin", "maintainer"]);

export function Releases() {
  const qc = useQueryClient();
  const { projectKey } = useProject();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const canManage = CAN_MANAGE.has(me.data?.role ?? "");

  const releases = useQuery({
    queryKey: ["releases", projectKey],
    queryFn: () => api.listReleases(projectKey),
    enabled: !!projectKey,
  });

  const [version, setVersion] = useState("");
  const [name, setName] = useState("");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["releases", projectKey] });
  const create = useMutation({
    mutationFn: () => api.createRelease(projectKey, { version: version.trim(), name: name.trim() }),
    onSuccess: () => {
      setVersion("");
      setName("");
      invalidate();
    },
  });
  const publish = useMutation({
    mutationFn: (id: string) => api.updateRelease(id, { state: "published" }),
    onSuccess: invalidate,
  });
  const del = useMutation({ mutationFn: (id: string) => api.deleteRelease(id), onSuccess: invalidate });

  const items = releases.data?.items ?? [];

  return (
    <div>
      <div className="sticky top-0 z-10 flex flex-col gap-1.5 border-b border-subtle bg-surface px-4 md:px-9 pb-5 pt-7 backdrop-blur">
        <h1 className="o-page-header__title">Releases</h1>
        <p className="o-page-header__lead text-sm">
          {projectKey} · {items.filter((r) => r.state === "draft").length} in draft
        </p>
      </div>

      <div className="flex max-w-3xl flex-col gap-6 px-4 md:px-9 py-8">
        {canManage && (
          <div className="o-card flex items-end gap-3 p-4 flex-row">
            <label className="w-36 text-sm">
              <span className="text-caption font-semibold mb-1 block text-secondary">
                Version
              </span>
              <input
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="2.1.0"
                className="o-input w-full font-mono"
              />
            </label>
            <label className="grow text-sm">
              <span className="text-caption font-semibold mb-1 block text-secondary">
                Name (optional)
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && version.trim()) create.mutate();
                }}
                placeholder="e.g. Summer release"
                className="o-input w-full"
              />
            </label>
            <button
              disabled={!version.trim() || create.isPending}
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
          {releases.isLoading && <div className="text-sm text-secondary">Loading…</div>}
          {releases.isSuccess && items.length === 0 && (
            <div className="rounded-card border border-dashed border-subtle p-8 text-center text-sm text-tertiary">
              No releases yet{canManage ? " — draft the first one above." : "."}
            </div>
          )}
          {items.map((r) => (
            <ReleaseCard
              key={r.id}
              r={r}
              canManage={canManage}
              onPublish={async () => {
                if (r.open_issues === 0 || await confirmDialog(`${r.version} still has ${r.open_issues} open issue(s). Publish anyway?`, { confirmLabel: "Publish anyway", destructive: false }))
                  publish.mutate(r.id);
              }}
              onDelete={async () => {
                if (await confirmDialog(`Delete release ${r.version}? Its issues are kept (release unset).`, { confirmLabel: "Delete release" })) del.mutate(r.id);
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function ReleaseCard({
  r,
  canManage,
  onPublish,
  onDelete,
}: {
  r: Release;
  canManage: boolean;
  onPublish: () => void;
  onDelete: () => void;
}) {
  const published = r.state === "published";
  const qc = useQueryClient();
  const [preview, setPreview] = useState<string | null>(null);

  // Generated then curated: the draft lands in notes_md for editing, and replacing
  // notes somebody already wrote takes a second, explicit confirmation.
  const generate = useMutation({
    mutationFn: async () => {
      const p = await api.previewReleaseNotes(r.id);
      if (
        p.current_notes_md.trim() &&
        !await confirmDialog(`${r.version} already has notes. Replace them with the generated draft?`, { confirmLabel: "Replace notes", destructive: true })
      ) {
        setPreview(p.notes_md);
        return null;
      }
      return api.applyReleaseNotes(r.id, true);
    },
    onSuccess: (updated) => {
      if (updated) {
        setPreview(updated.notes_md);
        qc.invalidateQueries({ queryKey: ["releases"] });
      }
    },
  });
  return (
    <div className={`o-card flex flex-col gap-2.5 p-5 ${published ? "opacity-80" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-control bg-sunken text-secondary">
          <IconTag size={14} />
        </span>
        <Link
          to={`/issues?filter=${encodeURIComponent(`release:${r.id}`)}`}
          className="font-mono text-base font-semibold text-primary transition hover:text-accent"
        >
          {r.version}
        </Link>
        {r.name && <span className="text-sm text-secondary">{r.name}</span>}
        <StatusTag status={published ? "ok" : "neutral"} className="capitalize">
          {r.state}
        </StatusTag>
        <span className="grow" />
        {canManage && !published && (
          <button
            onClick={() => generate.mutate()}
            disabled={generate.isPending}
            title="Compose notes from the issues targeting this release"
            className="o-btn o-btn--secondary shrink-0"
          >
            {generate.isPending ? "Generating…" : "Generate notes"}
          </button>
        )}
        {canManage && !published && (
          <button
            onClick={onPublish}
            className="o-btn o-btn--secondary shrink-0"
          >
            Publish
          </button>
        )}
        {canManage && (
          <button
            onClick={onDelete}
            className="o-btn o-btn--secondary o-btn--destructive-text shrink-0"
          >
            Delete
          </button>
        )}
      </div>
      <div className="flex items-center gap-3 font-mono text-xs text-tertiary">
        <span>
          {r.done_issues} done · {r.open_issues} open
        </span>
        <EffortNote effort={r.effort} />
        {r.git_tag && <span>tag {r.git_tag}</span>}
        {published && r.released_at && <span>released {timeAgo(r.released_at)}</span>}
      </div>
      {generate.isError && <Notice status="critical">{(generate.error as Error).message}</Notice>}
      {preview !== null && (
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-control border border-subtle bg-sunken p-3 font-mono text-xs leading-relaxed text-secondary">
          {preview}
        </pre>
      )}
      {(r.notes_md || preview) && (
        <button
          onClick={() => setPreview(preview === null ? r.notes_md : null)}
          className="self-start text-xs font-semibold text-accent transition hover:opacity-80"
        >
          {preview === null ? "Show notes" : "Hide notes"}
        </button>
      )}
    </div>
  );
}
