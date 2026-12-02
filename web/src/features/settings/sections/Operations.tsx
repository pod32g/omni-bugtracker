import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { Card, ErrorLine } from "../ui";
import { Attr, Notice, StatusDot, StatusTag } from "../../../components/omni";

/**
 * OperationsSection is the operator view. The queue does the real work — event fan-out,
 * notify, webhooks, indexing, automation, git ingest — and none of it was visible from
 * inside the app: when notify was failing against an unreachable host, nothing in the
 * product said so. Refreshes on an interval because a stuck queue is a thing you watch,
 * not a thing you reload for.
 */
export function OperationsSection() {
  const ops = useQuery({ queryKey: ["ops"], queryFn: () => api.ops(), refetchInterval: 15_000, retry: false });
  const d = ops.data;

  // Anything not completed is work outstanding; retryable and discarded are the two
  // that mean something is wrong rather than merely pending.
  const stuck = (d?.queues ?? []).filter((q) => q.state === "retryable" || q.state === "discarded");

  return (
    <Card
      title="Operations"
      description={
        <>
          Background queue and outbound delivery health. Refreshes every 15s.
          {d?.process && (
            <span className="ml-1 font-mono text-xs text-tertiary">
              up {Math.floor(d.process.uptime_seconds / 60)}m · {d.process.go_version} · {d.process.goroutines}{" "}
              goroutines
            </span>
          )}
        </>
      }
    >
      <ErrorLine error={ops.error} />
      {d?.queue_error && (
        <Notice status="critical">Queue tables unreadable: {d.queue_error}</Notice>
      )}

      {stuck.length > 0 && (
        <Notice status="critical">{stuck.map((q) => `${q.count} ${q.state} on ${q.queue}`).join(" · ")}</Notice>
      )}

      <div className="flex flex-wrap gap-2">
        {(d?.queues ?? []).map((q) => (
          // Retrying is a warning, given up is critical; every other state is just a count.
          q.state === "retryable" || q.state === "discarded" ? (
            <StatusTag key={`${q.queue}-${q.state}`} status={q.state === "discarded" ? "critical" : "warning"} className="font-mono">
              {q.queue} · {q.state} {q.count}
            </StatusTag>
          ) : (
            <Attr key={`${q.queue}-${q.state}`} className="font-mono">
              {q.queue} · {q.state} {q.count}
            </Attr>
          )
        ))}
        {d?.queues.length === 0 && <span className="text-sm text-tertiary">Queue is empty.</span>}
      </div>

      {(d?.failures ?? []).length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-caption font-semibold text-secondary">Recent failures</p>
          {d!.failures.map((f, i) => (
            <div key={i} className="flex items-baseline gap-2 text-xs">
              <span className="w-32 shrink-0 truncate font-mono text-secondary">{f.kind}</span>
              <span className="shrink-0 font-mono text-tertiary">try {f.attempt}</span>
              <span className="min-w-0 grow truncate text-primary" title={f.error}>
                {f.error}
              </span>
            </div>
          ))}
        </div>
      )}

      {(d?.deliveries ?? []).length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-caption font-semibold text-secondary">
            Webhook deliveries · last 24h
          </p>
          {d!.deliveries.map((w) => (
            <div key={w.url} className="flex items-baseline gap-2 text-xs">
              <span className="min-w-0 grow truncate font-mono text-secondary" title={w.url}>
                {w.url}
              </span>
              <StatusDot status={w.succeeded === w.total ? "ok" : "critical"} className="font-mono">
                {w.succeeded}/{w.total} delivered
              </StatusDot>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
