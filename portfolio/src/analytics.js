const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const VISITOR_KEY = 'portfolio_visitor_id';
const SESSION_KEY = 'portfolio_session';
const CONSENT_KEY = 'portfolio_analytics_consent';
const SESSION_TTL = 30 * 60 * 1000;

const getStored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const setStored = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export const getConsent = () => getStored(CONSENT_KEY) === 'granted';
export const setConsent = (value) => setStored(CONSENT_KEY, value ? 'granted' : 'denied');

function getVisitorId() {
  const existing = getStored(VISITOR_KEY);
  if (existing) return existing;
  const id = uuid(); setStored(VISITOR_KEY, id); return id;
}

function getSession() {
  let session = null;
  try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch {}
  const now = Date.now();
  if (!session || now - session.lastSeenAt > SESSION_TTL) session = { id: uuid(), startedAt: now, lastSeenAt: now };
  else session.lastSeenAt = now;
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch {}
  return session;
}

function getAttribution() {
  const url = new URL(window.location.href);
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem('portfolio_attribution') || 'null'); } catch {}
  const utm = {};
  ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].forEach((key) => {
    const value = url.searchParams.get(key); if (value) utm[key] = value;
  });
  const applicationSlug = url.searchParams.get('ref');
  const next = { ...(stored || {}), ...(Object.keys(utm).length ? { utm: { ...(stored?.utm || {}), ...utm } } : {}), ...(applicationSlug ? { applicationSlug } : {}) };
  if (Object.keys(next).length) setStored('portfolio_attribution', JSON.stringify(next));
  return next;
}

function getDevice() {
  const ua = navigator.userAgent || '';
  let type = 'desktop';
  if (/Tablet|iPad/i.test(ua)) type = 'tablet'; else if (/Mobi|Android/i.test(ua)) type = 'mobile';
  let browser = 'Other';
  if (/Edg\//.test(ua)) browser = 'Edge'; else if (/Chrome\//.test(ua)) browser = 'Chrome'; else if (/Firefox\//.test(ua)) browser = 'Firefox'; else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = 'Safari';
  let os = 'Other';
  if (/Windows/i.test(ua)) os = 'Windows'; else if (/Mac OS X/i.test(ua)) os = 'macOS'; else if (/Android/i.test(ua)) os = 'Android'; else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS'; else if (/Linux/i.test(ua)) os = 'Linux';
  return { type, browser, os };
}

let queue = [];
let flushTimer = null;

async function flush() {
  if (!queue.length || !getConsent()) return;
  const events = queue.splice(0, 20);
  try {
    await fetch(`${API_URL}/api/analytics/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ visitorId: getVisitorId(), sessionId: getSession().id, events, attribution: getAttribution(), device: getDevice(), referrer: document.referrer || null }),
    });
  } catch { queue.unshift(...events); }
}

export function track(event, data = {}) {
  if (!getConsent()) return;
  const session = getSession();
  queue.push({ event, timestamp: new Date().toISOString(), path: window.location.pathname, sessionId: session.id, ...data });
  clearTimeout(flushTimer); flushTimer = setTimeout(flush, 350);
}

export function startAnalytics() {
  if (!getConsent()) return () => {};
  getSession(); getAttribution();
  const flushOnHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', flushOnHide); window.addEventListener('pagehide', flush);
  return () => { document.removeEventListener('visibilitychange', flushOnHide); window.removeEventListener('pagehide', flush); };
}

export function captureApplication(slug) {
  if (!slug) return;
  const current = getAttribution(); setStored('portfolio_attribution', JSON.stringify({ ...current, applicationSlug: slug }));
  track('page_view', { applicationSlug: slug });
}
