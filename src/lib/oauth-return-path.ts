export function oauthReturnPath(value: unknown): string {
  // eslint-disable-next-line no-control-regex
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  // A fixed parsing origin keeps validation independent of where the app runs.
  const origin = "https://app.invalid";
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith("//")) return "/";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/";
  }
}

export const CONSENT_PATH = "/.lovable/oauth/consent";
const STORAGE_KEY = "mx_post_auth_return";
const MAX_AGE_MS = 30 * 60 * 1000;

/** Only a connection-approval address may be remembered across sign-in. */
export function consentReturnPath(value: unknown): string | null {
  const path = oauthReturnPath(value);
  return path === CONSENT_PATH || path.startsWith(`${CONSENT_PATH}?`) ? path : null;
}

export function rememberReturnPath(path: string) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ path, at: Date.now() }));
  } catch {
    // Storage unavailable: the owner lands on the dashboard and can retry from Claude.
  }
}

export function peekReturnPath(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as { path?: unknown; at?: unknown };
    if (typeof stored.at !== "number" || Date.now() - stored.at > MAX_AGE_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return consentReturnPath(stored.path);
  } catch {
    return null;
  }
}

export function clearReturnPath() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}
