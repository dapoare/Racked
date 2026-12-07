import { useSyncExternalStore } from 'react';
import { AVATARS } from './avatars';
import { CUES } from './cues';
import { THEMES } from './themes';

export type GuideMode = 'full' | 'short' | 'off';

export interface Settings {
  name: string;
  avatar: number;
  cue: string;
  theme: string;
  sound: boolean;
  /** Background soundtrack (plays under the sound effects; muted when sound is off). */
  music: boolean;
  volume: number;
  guide: GuideMode;
}

const KEY = 'racked.settings';
const DEFAULTS: Settings = { name: '', avatar: 0, cue: 'classic', theme: 'classic', sound: true, music: true, volume: 0.8, guide: 'full' };

function load(): Settings {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } as Settings;
    return {
      name: String(s.name ?? '').slice(0, 16),
      avatar: Number.isInteger(s.avatar) && s.avatar >= 0 && s.avatar < AVATARS.length ? s.avatar : 0,
      cue: CUES.some((c) => c.id === s.cue) ? s.cue : 'classic',
      theme: THEMES.some((t) => t.id === s.theme) ? s.theme : 'classic',
      sound: s.sound !== false,
      music: s.music !== false,
      volume: Math.max(0, Math.min(1, Number(s.volume) || 0)),
      guide: (['full', 'short', 'off'] as const).includes(s.guide) ? s.guide : 'full',
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let current = load();
const listeners = new Set<() => void>();

export const getSettings = () => current;
export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage unavailable */ }
  listeners.forEach((f) => f());
}
export function subscribeSettings(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export const useSettings = () => useSyncExternalStore(subscribeSettings, getSettings);
export const displayName = (s: Settings) => s.name.trim() || 'Player';
