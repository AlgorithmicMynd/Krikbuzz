import { useEffect, useState } from "react";
import type { AuthResponse, HealthResponse } from "@krikbuzz/shared";
import { Account } from "./Account";
import { Predictions } from "./Predictions";
import { Scoreboard } from "./Scoreboard";
import { restoreSession } from "./session";
import { useLiveMatch } from "./useLiveMatch";

const messages = {
  checking: "Checking API connection…",
  connected: "API connected",
  failed: "API unavailable. Check the server and try again.",
};

export function App() {
  const [status, setStatus] = useState<keyof typeof messages>("checking");
  const [session, setSession] = useState<AuthResponse | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState("");
  const liveMatch = useLiveMatch("demo");

  async function checkHealth() {
    setStatus("checking");
    try {
      const response = await fetch("/api/health", { signal: AbortSignal.timeout(5000) });
      const health: HealthResponse = await response.json();
      setStatus(response.ok && health.status === "ok" ? "connected" : "failed");
    } catch {
      setStatus("failed");
    }
  }

  useEffect(() => {
    void checkHealth();
    restoreSession()
      .then(setSession)
      .catch(() => setRestoreError("Could not restore your session. Reload to retry."))
      .finally(() => setRestoring(false));
  }, []);

  return (
    <main className="mx-auto grid max-w-6xl items-start gap-5 px-4 pb-10 text-emerald-950 md:grid-cols-[1.65fr_1fr] md:px-8">
      <header className="flex items-center gap-3 pt-6 pb-1 md:col-span-2">
        <span aria-hidden="true" className="cricket-ball relative size-9 shrink-0 overflow-hidden rounded-full" />
        <h1 className="text-2xl font-black tracking-tight">
          Krikbuzz <span className="text-emerald-700">Live</span>
        </h1>
      </header>
      <div className="min-w-0 space-y-5">
        <Scoreboard match={liveMatch.match} status={liveMatch.status} error={liveMatch.error} />
        <Predictions match={liveMatch.match} session={session} onSessionChange={setSession} />
      </div>
      <section aria-label="Account" className="min-w-0 overflow-hidden rounded-3xl bg-white">
        <Account
          session={session}
          restoring={restoring}
          restoreError={restoreError}
          onSessionChange={setSession}
        />
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 bg-slate-50 px-6 py-3 text-sm text-slate-600">
          <p role="status">{messages[status]}</p>
          <button
            className="shrink-0 py-2 font-medium underline underline-offset-4"
            onClick={checkHealth}
            disabled={status === "checking"}
          >
            {status === "failed" ? "Retry" : "Check again"}
          </button>
        </div>
      </section>
    </main>
  );
}
