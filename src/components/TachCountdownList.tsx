import { useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { TachCountdown, formatCountdownRemaining } from "@/lib/tachCountdowns";

interface TachCountdownListProps {
  countdowns: TachCountdown[];
  loading?: boolean;
  onOpen?: (notificationId: string) => void;
  className?: string;
}

const statusText: Record<TachCountdown["status"], string> = {
  overdue: "text-destructive",
  alert: "text-amber-600 dark:text-amber-400",
  ok: "text-foreground",
};

const statusBar: Record<TachCountdown["status"], string> = {
  overdue: "bg-destructive",
  alert: "bg-amber-500",
  ok: "bg-primary",
};

const TachCountdownList = ({ countdowns, loading, onOpen, className }: TachCountdownListProps) => {
  const isMobile = useIsMobile();
  const [expanded, setExpanded] = useState(false);
  const limit = isMobile ? 3 : 4;
  const hidden = Math.max(0, countdowns.length - limit);
  const visible = expanded ? countdowns : countdowns.slice(0, limit);
  const overdue = countdowns.filter((c) => c.status === "overdue").length;
  const alerting = countdowns.filter((c) => c.status === "alert").length;

  return (
    <section aria-label="Tach countdowns" className={cn("min-w-0", className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <Timer className="h-3.5 w-3.5" aria-hidden="true" />
        <h3>Coming up on Tach{countdowns.length > 0 ? ` (${countdowns.length})` : ""}</h3>
        {overdue > 0 && (
          <span className="rounded-full bg-destructive/10 px-1.5 py-px text-[10px] font-semibold normal-case tracking-normal text-destructive">
            {overdue} overdue
          </span>
        )}
        {alerting > 0 && (
          <span className="rounded-full bg-amber-500/15 px-1.5 py-px text-[10px] font-semibold normal-case tracking-normal text-amber-700 dark:text-amber-400">
            {alerting} due soon
          </span>
        )}
      </div>

      {countdowns.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">{loading ? "Loading…" : "No Tach countdowns"}</p>
      ) : (
        <>
          <ul className={cn("mt-2 space-y-1", expanded && "max-h-64 overflow-y-auto pr-1")}>
            {visible.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onOpen?.(c.id)}
                  title={c.description}
                  aria-label={`${c.description}, ${formatCountdownRemaining(c.remaining)}, due at Tach ${c.dueAt.toFixed(1)}`}
                  className="group block w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-medium">{c.description}</span>
                    <span className={cn("shrink-0 text-sm font-semibold tabular-nums", statusText[c.status])}>
                      {formatCountdownRemaining(c.remaining)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div className={cn("h-full rounded-full", statusBar[c.status])} style={{ width: `${Math.max(2, Math.round(c.fill * 100))}%` }} />
                    </div>
                    <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">@ {c.dueAt.toFixed(1)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="mt-1 min-h-[32px] rounded-md px-2 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {expanded ? "Show less" : `Show ${hidden} more`}
            </button>
          )}
        </>
      )}
    </section>
  );
};

export default TachCountdownList;
