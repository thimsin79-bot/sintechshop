"use client";

import { cn } from "@/lib/utils";
import {
  useDatabaseStatus,
  type DatabaseConnectionState,
} from "@/lib/db-status";

const TONE: Record<
  DatabaseConnectionState,
  { dot: string; text: string; surface: string; icon: string }
> = {
  checking: {
    dot: "bg-amber-400",
    text: "text-amber-400",
    surface: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
    icon: "fa-circle-notch fa-spin",
  },
  connected: {
    dot: "bg-emerald-400",
    text: "text-emerald-400",
    surface: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30",
    icon: "fa-database",
  },
  disconnected: {
    dot: "bg-rose-400",
    text: "text-rose-400",
    surface: "bg-rose-500/15 text-rose-400 border border-rose-500/30",
    icon: "fa-triangle-exclamation",
  },
};

const LABEL: Record<DatabaseConnectionState, string> = {
  checking: "Checking database",
  connected: "Database online",
  disconnected: "Database offline",
};

export function DatabaseStatusPill({ className }: { className?: string }) {
  const { status, latencyMs, message, refresh } = useDatabaseStatus();
  const tone = TONE[status];

  return (
    <button
      type="button"
      onClick={() => void refresh()}
      title={message}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-medium transition hover:bg-slate-800",
        tone.text,
        className,
      )}
    >
      <span className="relative flex h-2 w-2">
        {status === "connected" ? (
          <span
            className={cn(
              "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
              tone.dot,
            )}
          />
        ) : null}
        <span
          className={cn("relative inline-flex h-2 w-2 rounded-full", tone.dot)}
        />
      </span>
      <span>{LABEL[status]}</span>
      {status === "connected" && latencyMs !== null ? (
        <span className="text-slate-400">· {latencyMs} ms</span>
      ) : null}
    </button>
  );
}

export function DatabaseStatusCard({ className }: { className?: string }) {
  const { status, latencyMs, message, refresh } = useDatabaseStatus();
  const tone = TONE[status];

  return (
    <div
      className={cn(
        "bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-sm backdrop-blur-sm",
        className,
      )}
    >
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="font-semibold text-slate-100">Database Status</h3>
          <p className="text-xs text-slate-400">
            Live connection to Neon Postgres
          </p>
        </div>
        <div
          className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center",
            tone.surface,
          )}
        >
          <i className={`fas ${tone.icon}`} />
        </div>
      </div>

      <div className="flex items-center gap-3 p-3 rounded-xl border border-slate-800 bg-slate-950/60">
        <span className="relative flex h-2.5 w-2.5">
          <span
            className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", tone.dot)}
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium", tone.text)}>
            {LABEL[status]}
          </p>
          <p className="text-xs text-slate-400 truncate" title={message}>
            {message}
          </p>
        </div>
        {status === "connected" && latencyMs !== null ? (
          <span className="text-xs font-semibold text-slate-400">
            {latencyMs} ms
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => void refresh()}
          className="inline-flex items-center gap-2 text-xs font-medium text-brand-400 hover:text-brand-300 transition"
        >
          <i className="fas fa-rotate" /> Refresh
        </button>
      </div>
    </div>
  );
}
