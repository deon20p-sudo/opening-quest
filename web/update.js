// "A new version is ready": tells Android users when Google Play has a newer version.
// The app reads one small public file (docs/version.json on the project's website). Nothing about
// the player is sent. Without internet, or if anything goes wrong, the app simply shows nothing.
export const APP_VERSION = '1.11.0';
export const VERSION_URL = 'https://deon20p-sudo.github.io/opening-quest/version.json';
const KEY = 'oq.update.v1';
const HOUR = 3600e3;
const CHECK_EVERY = 12 * HOUR; // ask at most twice a day
const LATER = 72 * HOUR;       // "Later" hides the card for 3 days

const isVersion = (v) => typeof v === 'string' && /^\d{1,4}(\.\d{1,4}){1,3}$/.test(v);

/** Is version a newer than version b? "1.10.0" is newer than "1.9.0". */
export function isNewer(a, b) {
  if (!isVersion(a) || !isVersion(b)) return false;
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

/** The version to offer now, or null. s = what is saved on the phone. */
export function pendingUpdate(s, now = Date.now(), mine = APP_VERSION) {
  if (!s || !isNewer(s.latest, mine)) return null;
  const waited = now - (s.laterAt || 0);
  if (s.later === s.latest && waited >= 0 && waited < LATER) return null;
  return s.latest;
}

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const store = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ } };

/** Only the Android app updates through Google Play. */
const onAndroid = () => !!(window.AndroidApp && window.AndroidApp.openUrl);

export const updateToOffer = () => (onAndroid() ? pendingUpdate(load()) : null);
export function remindLater() { const s = load(); s.later = s.latest; s.laterAt = Date.now(); store(s); }

/** Looks for a newer version. Never throws and never holds up the app. */
export async function checkForUpdate() {
  if (!onAndroid()) return;
  const since = Date.now() - (load().checkedAt || 0);
  if (since >= 0 && since < CHECK_EVERY) return;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(VERSION_URL, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal });
    if (!r.ok) return;
    const { latest } = await r.json();
    if (isVersion(latest)) store({ ...load(), latest, checkedAt: Date.now() });
  } catch { /* offline: try again next time */ } finally { clearTimeout(timer); }
}
