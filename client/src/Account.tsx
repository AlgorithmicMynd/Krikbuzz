import { useEffect, useState, type FormEvent } from "react";
import { authPost, authorizedRequest, restoreSession } from "./session";
import type { AuthResponse } from "@krikbuzz/shared";

export function Account() {
  const [isSignup, setIsSignup] = useState(false);
  const [session, setSession] = useState<AuthResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    restoreSession()
      .then(setSession)
      .catch(() => setError("Could not restore your session. Reload to retry."))
      .finally(() => setRestoring(false));
  }, []);

  async function signOut() {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const response = await authPost("logout");
      if (!response.ok) throw new Error("Logout failed");
      setSession(null);
      setIsSignup(false);
    } catch {
      setError("Could not confirm sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const path = isSignup ? "signup" : "login";
    setBusy(true);
    setError("");
    try {
      const response = await authPost(path, fields);
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Unable to sign in.");
        return;
      }
      setSession(data);
      setNotice("");
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action: "verify" | "simulate") {
    if (!session) return;
    setBusy(true);
    setError("");
    setNotice("");
    const simulate = action === "simulate";
    const url = simulate ? "/api/matches/demo/simulate" : "/api/auth/me";
    try {
      const result = await authorizedRequest(session, url, simulate ? "POST" : "GET");
      if (!result) {
        setSession(null);
        setError("Your session ended. Please log in again.");
        return;
      }
      const { response, session: current } = result;
      setSession(current);
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Request failed.");
      } else if (simulate) {
        setNotice(`Added delivery #${data.ball.seq}`);
      } else {
        setSession({ token: current.token, user: data.user });
        setNotice("Session verified");
      }
    } catch {
      setError("Could not confirm the request. Check the latest updates.");
    } finally {
      setBusy(false);
    }
  }

  if (restoring) return <p className="p-6" role="status">Restoring session…</p>;

  return (
    <div className="space-y-5 p-6 sm:p-8">
      {session ? (
        <>
          <div className="space-y-1 break-words">
            <p className="text-sm text-emerald-700">Signed in as {session.user.role}</p>
            <h2 className="text-2xl font-bold">{session.user.name}</h2>
            <p className="text-slate-600">{session.user.email}</p>
          </div>
          {session.user.role === "admin" && (
            <button className="primary" disabled={busy} onClick={() => runAction("simulate")}>
              Add a delivery
            </button>
          )}
          <button className="primary" disabled={busy} onClick={() => runAction("verify")}>
            Verify session
          </button>
          <p role="status">{busy ? "Please wait…" : notice}</p>
          <button className="secondary" disabled={busy} onClick={signOut}>
            Sign out
          </button>
        </>
      ) : (
        <>
          <h2 className="text-2xl font-bold">{isSignup ? "Create your account" : "Log in"}</h2>
          <form key={String(isSignup)} onSubmit={submit} className="space-y-4">
            {isSignup && (
              <label>Display name
                <input name="name" autoComplete="name" required maxLength={80} />
              </label>
            )}
            <label>Email
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
            <label>Password
              <input name="password" type="password" required minLength={8}
                autoComplete={isSignup ? "new-password" : "current-password"} />
              {isSignup && <span className="text-xs font-normal text-slate-600">At least 8 characters, up to 72 bytes.</span>}
            </label>
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Please wait…" : isSignup ? "Create account" : "Log in"}
            </button>
          </form>
          <button className="secondary" disabled={busy} onClick={() => {
            setIsSignup(!isSignup);
            setError("");
          }}>
            {isSignup ? "Already registered? Log in" : "New here? Create an account"}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </div>
  );
}
