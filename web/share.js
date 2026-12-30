// Sharing the app and sending feedback, in the browser, on Android and on iPhone.
import { APP_VERSION } from './update.js';
export const STORE_URL = 'https://play.google.com/store/apps/details?id=com.openingquest.app';
export const FEEDBACK_EMAIL = 'pdflifeguide@gmail.com';
export const DEFAULT_SHARE = `I'm learning chess openings with Opening Quest: guided lessons, 10 bot levels per opening and Stockfish game analysis. It's free with no ads: ${STORE_URL}`;

/** Opens the phone's share sheet. Returns 'shared', 'copied' or 'failed'. */
export async function shareText(text) {
  try { if (window.AndroidApp && window.AndroidApp.share) { window.AndroidApp.share(text); return 'shared'; } } catch { /* fall through */ }
  try { if (navigator.share) { await navigator.share({ text }); return 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return 'shared'; }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}

/** Opens a link outside the app (email app, Play Store, website). */
export function openExternal(url) {
  try { if (window.AndroidApp && window.AndroidApp.openUrl) { window.AndroidApp.openUrl(url); return; } } catch { /* fall through */ }
  const inIosApp = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.theme);
  if (url.startsWith('mailto:') || inIosApp) location.href = url; else window.open(url, '_blank', 'noopener');
}

export function feedbackMail(kind, text) {
  const subject = `Opening Quest ${kind === 'bug' ? 'bug report' : 'suggestion'}`;
  const body = `${text}\n\n---\nApp ${APP_VERSION} · ${navigator.userAgent}`;
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
