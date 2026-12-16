import { useState } from "react";
import { AlertTriangle, Clock, Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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

const statusBorder: Record<TachCountdown["status"], string> = {
  overdue: "border-destructive/40",
  alert: "border-amber-500/40",
  ok: "border-border/70",
};

const Bar = ({ c }: { c: TachCountdown }) => (
  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
    <div className={cn("h-full rounded-full", statusBar[c.status])} style={{ width: `${Math.max(2, Math.round(c.fill * 100))}%` }} />
  </div>
);

const label = (c: TachCountdown) => `${c.description}, ${formatCountdownRemaining(c.remaining)}, due at Tach ${c.dueAt.toFixed(1)}`;

/**
 * Tach countdowns laid out across the width of the counter tile: one compact
 * card per reminder in a single side-scrolling row, so the tile never grows
 * taller. The full list opens in a popover.
 */
const TachCountdownList = ({ countdowns, loading, onOpen, className }: TachCountdownListProps) => {
  const [allOpen, setAllOpen] = useState(false);
  const overdue = countdowns.filter((c) => c.status === "overdue").length;
  const alerting = countdowns.filter((c) => c.status === "alert").length;

  return (
    <section aria-label="Tach countdowns" className={cn("min-w-0", className)}>
      <div className="flex items-center gap-x-2 whitespace-nowrap text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <h3 className="sr-only sm:not-sr-only sm:shrink-0">Coming up on Tach</h3>
        {overdue > 0 && (
          <span className="shrink-0 rounded-full bg-destructive/10 px-1.5 py-px text-[10px] font-semibold normal-case tracking-normal text-destructive" title={`${overdue} overdue`}>
            <AlertTriangle className="mr-0.5 inline h-3 w-3 align-[-2px] sm:hidden" aria-hidden="true" />
            {overdue}<span className="sr-only sm:not-sr-only"> overdue</span>
          </span>
        )}
        {alerting > 0 && (
          <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-px text-[10px] font-semibold normal-case tracking-normal text-amber-700 dark:text-amber-400" title={`${alerting} due soon`}>
            <Clock className="mr-0.5 inline h-3 w-3 align-[-2px] sm:hidden" aria-hidden="true" />
            {alerting}<span className="sr-only sm:not-sr-only"> due soon</span>
          </span>
        )}
        {countdowns.length > 0 && (
          <Popover open={allOpen} onOpenChange={setAllOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="ml-auto shrink-0 rounded px-1 text-[11px] font-medium normal-case tracking-normal text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="sr-only sm:not-sr-only">View </span><span className="capitalize sm:normal-case">all</span> ({countdowns.length})
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] p-2">
              <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Tach countdowns ({countdowns.length})</p>
              <ul className="max-h-80 space-y-0.5 overflow-y-auto">
                {countdowns.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setAllOpen(false);
                        onOpen?.(c.id);
                      }}
                      aria-label={label(c)}
                      className="block w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 text-sm font-medium">{c.description}</span>
                        <span className={cn("shrink-0 text-sm font-semibold tabular-nums", statusText[c.status])}>
                          {formatCountdownRemaining(c.remaining)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <Bar c={c} />
                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">@ {c.dueAt.toFixed(1)}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        )}
      </div>

      {countdowns.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">{loading ? "Loading…" : "No Tach countdowns"}</p>
      ) : (
        <ul className="mt-1.5 flex gap-2 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin]">
          {countdowns.map((c) => (
            <li key={c.id} className="w-36 shrink-0 sm:w-auto sm:min-w-[9.5rem] sm:max-w-[15rem] sm:flex-1">
              <button
                type="button"
                onClick={() => onOpen?.(c.id)}
                title={c.description}
                aria-label={label(c)}
                className={cn(
                  "block w-full rounded-md border bg-background/60 px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  statusBorder[c.status],
                )}
              >
                <span className="block truncate text-xs text-muted-foreground">{c.description}</span>
                <span className={cn("block truncate text-sm font-semibold tabular-nums", statusText[c.status])}>
                  {formatCountdownRemaining(c.remaining)}
                </span>
                <span className="mt-1 flex items-center gap-1.5">
                  <Bar c={c} />
                  <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">@ {c.dueAt.toFixed(1)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default TachCountdownList;
