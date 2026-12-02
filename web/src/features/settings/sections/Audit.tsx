import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { timeAgo } from "../../../lib/activity";
import { Card, ErrorLine } from "../ui";
import { Attr } from "../../../components/omni";

/**
 * AuditSection is the admin view of the append-only log. Read-only by construction —
 * there is no edit or delete path on the server either, because a log somebody can
 * quietly amend is not evidence of anything.
 */
export function AuditSection() {
  const [action, setAction] = useState("");
  const log = useQuery({ queryKey: ["audit", action], queryFn: () => api.audit({ action: action || undefined }) });

  const items = log.data?.items ?? [];

  return (
    <Card
      title="Audit log"
      description="Privileged actions: role changes, tokens, project and membership changes, webhooks, automation rules, settings. Append-only."
      actions={
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          aria-label="Filter by action"
          className="o-input w-auto"
        >
          <option value="">All actions</option>
          {(log.data?.actions ?? []).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      }
    >
      <ErrorLine error={log.error} />
      {log.isSuccess && items.length === 0 && <p className="text-sm text-tertiary">Nothing recorded yet.</p>}

      {items.length > 0 && (
        <div className="o-table-wrap">
          <table className="o-table min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">Action</th>
                <th scope="col">Target</th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr key={e.id}>
                  <td className="o-table__secondary whitespace-nowrap font-mono text-xs">{timeAgo(e.created_at)}</td>
                  <td>
                    <span className="text-primary">{e.actor_name || e.actor_email}</span>
                    {/* A privileged change made by a script is a different fact from one
                        made in a browser, so the log says which. */}
                    {e.via_token && <Attr className="ml-1.5 font-mono">token</Attr>}
                  </td>
                  <td className="o-table__code">{e.action}</td>
                  <td className="o-table__secondary">{e.target_label || e.target_id || e.target_type}</td>
                  <td className="o-table__code o-table__secondary">
                    {e.details && Object.keys(e.details).length > 0 ? JSON.stringify(e.details) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
