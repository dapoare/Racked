// Player accounts: talks to the Django backend at /api (see backend/), keeps the sign-in on this
// device, and keeps the profile (name, avatar, cue, table) the same here and on the server.
import { useSyncExternalStore } from 'react';
import { getSettings, subscribeSettings, updateSettings, type Settings } from '../game/settings';

export interface Me {
  id: number;
  email: string;
  name: string;
  avatar: number;
  cue: string;
  theme: string;
  rating: number;
  peak_rating: number;
  online_played: number;
  online_won: number;
  win_rate: number | null;
  frames_won: number;
  frames_lost: number;
  best_break: number;
  bot_played: number;
  bot_won: number;
  has_password: boolean;
  google_linked: boolean;
}

interface Tokens { access: string; refresh: string }
interface Session extends Tokens { user: Me }

/** A failed request. `fields` holds one message per form field the server rejected. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

const TOKENS = 'racked.auth';
const USER = 'racked.account';

function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}
function write(key: string, v: unknown) {
  try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ }
}

let tokens = read<Tokens>(TOKENS);
let user = tokens ? read<Me>(USER) : null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function setSession(t: Tokens | null, u: Me | null) {
  tokens = t; user = u;
  write(TOKENS, t); write(USER, u);
  emit();
}
function setUser(u: Me) { user = u; write(USER, u); emit(); }

export const getAccount = () => user;
export const useAccount = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getAccount);

// ---------- requests ----------

function firstMessage(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(firstMessage).find(Boolean) ?? null;
  if (v && typeof v === 'object') return Object.values(v).map(firstMessage).find(Boolean) ?? null;
  return null;
}

async function toError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  const fields: Record<string, string> = {};
  let detail: string | null = null;
  if (body && typeof body === 'object') {
    for (const [k, v] of Object.entries(body)) {
      const m = firstMessage(v);
      if (!m) continue;
      if (k === 'detail' || k === 'non_field_errors') detail = m;
      else fields[k] = m;
    }
  }
  if (res.status === 429) detail = 'Too many tries. Wait a minute and try again.';
  if (res.status >= 500 && !detail) detail = 'The server had a problem. Try again in a moment.';
  return new ApiError(detail ?? Object.values(fields)[0] ?? `Something went wrong (${res.status}).`, res.status, fields);
}

let refreshing: Promise<boolean> | null = null;

/** Swaps the refresh token for new tokens. Shared, so parallel requests refresh only once. */
function refreshTokens(): Promise<boolean> {
  if (!tokens) return Promise.resolve(false);
  refreshing ??= (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: tokens!.refresh }),
      });
      if (res.status === 401) { setSession(null, null); return false; } // signed out elsewhere, or expired
      if (!res.ok) return false;
      const s = await res.json() as Session;
      setSession({ access: s.access, refresh: s.refresh }, s.user);
      return true;
    } catch {
      return false; // offline: keep the session and try later
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const send = () => fetch(`/api${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.auth && tokens ? { Authorization: `Bearer ${tokens.access}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && opts.auth && tokens && await refreshTokens()) res = await send();
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  if (!res.ok) throw await toError(res);
  return (res.status === 204 ? null : await res.json()) as T;
}

// ---------- profile sync ----------

type Synced = Pick<Settings, 'name' | 'avatar' | 'cue' | 'theme'>;
const pick = (s: Synced): Synced => ({ name: s.name, avatar: s.avatar, cue: s.cue, theme: s.theme });
let applying = false;

/** Server profile -> this device's settings. */
function applyProfile(u: Me) {
  applying = true;
  updateSettings(pick(u));
  applying = false;
}

let syncTimer = 0;
const syncListeners = new Set<(msg: string) => void>();
/** Called with a message when a profile change couldn't be saved (e.g. the name is taken). */
export function onSyncError(fn: (msg: string) => void) { syncListeners.add(fn); return () => { syncListeners.delete(fn); }; }

// This device's settings -> the server, a moment after they change.
subscribeSettings(() => {
  if (applying || !user) return;
  window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(async () => {
    const u = user;
    if (!u) return;
    const mine = pick(getSettings()), theirs = pick(u);
    const patch = Object.fromEntries(Object.entries(mine).filter(([k, v]) => theirs[k as keyof Synced] !== v));
    if (!Object.keys(patch).length) return;
    try {
      setUser(await api<Me>('/me', { method: 'PATCH', body: patch, auth: true }));
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 0) return; // offline: try again on the next change or start-up
      if (e.fields.name) applyProfile(u); // name taken: put the saved one back
      syncListeners.forEach((f) => f(e.fields.name ? `Couldn't change your name: ${e.fields.name}` : e.message));
    }
  }, 700);
});

// ---------- sign in / out ----------

function signedIn(s: Session) {
  setSession({ access: s.access, refresh: s.refresh }, s.user);
  applyProfile(s.user);
  return s.user;
}

export async function register(form: { email: string; password: string; name: string }) {
  const s = getSettings();
  return signedIn(await api<Session>('/auth/register', { body: { ...form, avatar: s.avatar, cue: s.cue, theme: s.theme } }));
}

export async function login(email: string, password: string) {
  return signedIn(await api<Session>('/auth/login', { body: { email, password } }));
}

export async function logout() {
  const refresh = tokens?.refresh;
  setSession(null, null);
  if (refresh) await api('/auth/logout', { body: { refresh } }).catch(() => {});
}

export async function nameAvailable(name: string): Promise<{ available: boolean; reason?: string }> {
  return api(`/auth/name-available?name=${encodeURIComponent(name)}`, { auth: true });
}

/** On start-up: fetch the latest profile and stats. The server's copy wins (it may have been changed on another device). */
export async function refreshAccount() {
  if (!tokens) return;
  try {
    const u = await api<Me>('/me', { auth: true });
    setUser(u);
    applyProfile(u);
  } catch { /* offline or signed out: keep what we have */ }
}
