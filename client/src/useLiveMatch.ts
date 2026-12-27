import { useEffect, useRef, useState } from "react";
import type { Ball, MatchScore } from "@krikbuzz/shared";
import { applyBallToMatch } from "./matchUpdate";

export type LiveConnectionStatus = "connecting" | "live" | "reconnecting";

const baseBackoffMs = 500;
const maxBackoffMs = 10_000;

export { applyBallToMatch };

/**
 * Loads the initial match snapshot via HTTP and streams subsequent deliveries
 * over WebSocket with ordered catch-up, duplicate suppression and backoff.
 */
export function useLiveMatch(matchId: string) {
  const [match, setMatch] = useState<MatchScore>();
  const [status, setStatus] = useState<LiveConnectionStatus>("connecting");
  const [error, setError] = useState("");
  const matchRef = useRef<MatchScore | undefined>(undefined);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    let disposed = false;
    let attempt = 0;
    let retryTimer: number | undefined;
    let stableTimer: number | undefined;
    let socket: WebSocket | undefined;
    const controller = new AbortController();

    matchRef.current = undefined;
    lastSeqRef.current = 0;
    setMatch(undefined);
    setStatus("connecting");
    setError("");

    function nextDelayMs() {
      const delay = Math.min(maxBackoffMs, baseBackoffMs * 2 ** attempt);
      attempt += 1;
      return delay;
    }

    function scheduleReconnect(message: string) {
      if (disposed) return;
      setStatus("reconnecting");
      setError(message);
      clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => {
        void connect();
      }, nextDelayMs());
    }

    async function connect() {
      if (disposed) return;

      if (!matchRef.current) {
        try {
          const response = await fetch("/api/matches", {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
            cache: "no-store",
          });
          if (!response.ok) throw new Error("Match unavailable");
          const { matches }: { matches: MatchScore[] } = await response.json();
          const current = matches.find(row => row.id === matchId);
          if (disposed) return;
          if (!current) {
            scheduleReconnect(`Waiting for the ${matchId} match…`);
            return;
          }
          matchRef.current = current;
          lastSeqRef.current = current.seq;
          setMatch(current);
          attempt = 0;
        } catch {
          if (!disposed && !controller.signal.aborted) {
            scheduleReconnect("Score updates paused. Reconnecting…");
          }
          return;
        }
      }

      if (disposed) return;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      const ws = new WebSocket(wsUrl);
      socket = ws;

      ws.onopen = () => {
        if (disposed) return;
        setStatus("live");
        setError("");
        clearTimeout(stableTimer);
        stableTimer = window.setTimeout(() => {
          attempt = 0;
        }, 2000);
      };

      ws.onmessage = event => {
        if (disposed || typeof event.data !== "string") return;
        let payload: unknown;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }
        if (
          !payload ||
          typeof payload !== "object" ||
          (payload as Ball).type !== "ball" ||
          (payload as Ball).matchId !== matchId ||
          typeof (payload as Ball).seq !== "number"
        ) {
          return;
        }
        const ball = payload as Ball;
        if (ball.seq <= lastSeqRef.current) return;
        lastSeqRef.current = ball.seq;
        attempt = 0;
        setMatch(prev => {
          const next = prev ? applyBallToMatch(prev, ball) : prev;
          matchRef.current = next;
          return next;
        });
      };

      ws.onclose = () => {
        clearTimeout(stableTimer);
        if (disposed) return;
        scheduleReconnect("Live connection lost. Reconnecting…");
      };
    }

    void connect();

    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(retryTimer);
      clearTimeout(stableTimer);
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN) {
          socket.close();
        } else if (socket.readyState === WebSocket.CONNECTING) {
          const pending = socket;
          pending.addEventListener("open", () => pending.close(), { once: true });
        }
      }
    };
  }, [matchId]);

  return { match, status, error };
}
