// Install-to-home-screen support: service worker registration, the browser's install prompt, and platform hints.
import { useSyncExternalStore } from 'react';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const ua = navigator.userAgent;
/** iPhone, iPod, or an iPad (which reports itself as a Mac). */
export const IOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const ANDROID = /Android/.test(ua);
export const TOUCH_DEVICE = IOS || ANDROID || matchMedia('(pointer: coarse)').matches;

export function isInstalled() {
  return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

let deferred: InstallEvent | null = null;
let installed = isInstalled();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

// Chrome, Edge and Samsung Internet hand us an install prompt we can show from our own button.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; emit(); });
window.addEventListener('appinstalled', () => { installed = true; deferred = null; emit(); });

export interface InstallState { installed: boolean; canPrompt: boolean }
let snap: InstallState = { installed, canPrompt: false };
const read = () => {
  if (snap.installed !== installed || snap.canPrompt !== !!deferred) snap = { installed, canPrompt: !!deferred };
  return snap;
};
export function useInstall() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, read);
}

/** Shows the browser's own install dialog. Resolves true if the player accepted. */
export async function promptInstall() {
  const e = deferred;
  if (!e) return false;
  deferred = null; emit();
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === 'accepted') { installed = true; emit(); }
  return outcome === 'accepted';
}

export function registerServiceWorker() {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support is a bonus */ }); });
}
