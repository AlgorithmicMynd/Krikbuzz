import type { AuthResponse } from "@krikbuzz/shared";

// Serialize cookie changes across same-origin tabs when Web Locks are available.
export function authPost(path: string, body?: FormData) {
  const send = () => fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(Object.fromEntries(body)) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  return navigator.locks ? navigator.locks.request("krikbuzz-session", send) : send();
}

export async function restoreSession(): Promise<AuthResponse | null> {
  const response = await authPost("refresh");
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Session refresh failed");
  return response.json();
}

export async function authorizedRequest(session: AuthResponse, url: string, method: string, body?: unknown) {
  const send = (token: string) => fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const response = await send(session.token);
  if (response.status !== 401) return { response, session };

  const renewed = await restoreSession();
  // Another tab may have signed in as someone else. Never replay their action.
  if (!renewed || renewed.user.id !== session.user.id) return null;
  const retry = await send(renewed.token);
  return retry.status === 401 ? null : { response: retry, session: renewed };
}
