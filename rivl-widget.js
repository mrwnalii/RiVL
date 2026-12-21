// RiVL — Home Screen widget for Scriptable (iOS) · night-sky redesign
//
// 1. Install Scriptable (free) from the App Store.
// 2. Create a new script in Scriptable and paste this file.
// 3. Run it once and enter your RiVL player ID (RiVL → Profile → your card).
// 4. Add a Scriptable widget to your Home Screen and pick this script.
//
// The widget is read-only: it reads the same profile document the RiVL app
// syncs to Firestore, caches the last result for offline use, and taps open
// the app. iOS decides how often the widget refreshes (usually 15–60 min).

const FIREBASE_API_KEY = 'AIzaSyAReEZSvRoYPy9MIhkDPvFke0NRwSbZ0eE';
const PROJECT_ID = 'rivl-75108';
const APP_URL = 'https://rivl-navy.vercel.app/';
const TASKS_URL = APP_URL + '#tasks';
const HISTORY_URL = APP_URL + '#you';

const PLAYER_KEY = 'rivl.widget.player.v1';
const AUTH_KEY = 'rivl.widget.auth.v1';
const CACHE_FILE = 'rivl-widget-cache.json';

// ------------------------------------------------------------
// Theme: 'auto' follows the phone (dark = Night, light = Dawn).
// Set to 'night' or 'dawn' to force one.
// ------------------------------------------------------------

const THEME_PREF = 'auto';

// Tokens from the RiVL design handoff. [hex, alpha] = translucent.
const TOKENS = {
night: {
bg: '#0A1230',
bg2: '#15215A',
surface: ['#1B2868', 0.62],
field: ['#080E34', 0.62],
surface2: ['#96AFFF', 0.09],
line: ['#A0B9FF', 0.17],
text: '#EAF0FF',
text2: '#A9B6DC',
accent: '#FFB36B',
accent2: '#FFD7A3',
ink: '#2A1500',
contour: ['#8CAAFF', 0.06],
contour2: ['#B4C8FF', 0.13],
star: '#FFD7A3',
dim: ['#A0B9FF', 0.3],
hill1: '#26357F',
hill2: '#1B2A6B',
hill3: '#121D54',
sun: '#FFB36B',
lavender: '#B7A7FF',
ok: '#5FD39A'
},
dawn: {
bg: '#F6EFE6',
bg2: '#FBE9D3',
surface: ['#FFFFFF', 0.72],
field: ['#FFFFFF', 0.6],
surface2: ['#1A2248', 0.06],
line: ['#1A2248', 0.13],
text: '#1A2248',
text2: '#566089',
accent: '#C9651A',
accent2: '#E8943F',
ink: '#FFFFFF',
contour: ['#1A2248', 0.05],
contour2: ['#1A2248', 0.13],
star: '#C9651A',
dim: ['#1A2248', 0.25],
hill1: '#F3D6B6',
hill2: '#E8BC95',
hill3: '#D9A27C',
sun: '#E8943F',
lavender: '#6B55D6',
ok: '#2E9E6B'
}
};

function activeTheme() {
if (THEME_PREF === 'night' || THEME_PREF === 'dawn') return THEME_PREF;
try {
return Device.isUsingDarkAppearance() ? 'night' : 'dawn';
} catch (_) {
return 'night';
}
}

const THEME = activeTheme();
const TK = TOKENS[THEME];

// Token name -> Color. alphaMul optionally scales the token's alpha.
function C(name, alphaMul) {
const t = TK[name];
const mul = alphaMul == null ? 1 : alphaMul;
if (Array.isArray(t)) return new Color(t[0], t[1] * mul);
return alphaMul == null ? new Color(t) : new Color(t, mul);
}

function colorOf(value) {
if (typeof value === 'string' && TK[value] !== undefined) return C(value);
return new Color(value);
}

const STAGES = [
{ min: 35, name: 'Legend' },
{ min: 20, name: 'Champion' },
{ min: 10, name: 'Fighter' },
{ min: 5, name: 'Wanderer' },
{ min: 0, name: 'Seed' }
];
const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

// ------------------------------------------------------------
// Player ID + auth storage
// ------------------------------------------------------------

function getPlayerId() {
try {
return Keychain.contains(PLAYER_KEY) ? Keychain.get(PLAYER_KEY) : '';
} catch (_) {
return '';
}
}

function setPlayerId(value) {
try {
Keychain.set(PLAYER_KEY, value);
} catch (_) {}
}

function readAuth() {
try {
return Keychain.contains(AUTH_KEY) ? JSON.parse(Keychain.get(AUTH_KEY)) : null;
} catch (_) {
return null;
}
}

function writeAuth(auth) {
try {
Keychain.set(AUTH_KEY, JSON.stringify(auth));
} catch (_) {}
}

function clearAuth() {
try {
if (Keychain.contains(AUTH_KEY)) Keychain.remove(AUTH_KEY);
} catch (_) {}
}

// ------------------------------------------------------------
// HTTP + Firestore REST
// ------------------------------------------------------------

async function jsonRequest(url, method, headers, body) {
const req = new Request(url);
req.method = method || 'GET';
req.timeoutInterval = 15;
if (headers) req.headers = headers;
if (body != null) req.body = body;
const text = await req.loadString();
const status = req.response ? req.response.statusCode : 0;
let parsed = null;
try {
parsed = text ? JSON.parse(text) : null;
} catch (_) {}
if (status < 200 || status >= 300) {
let message = 'HTTP ' + status;
if (parsed && parsed.error) {
const first = Array.isArray(parsed.error) ? parsed.error[0] : parsed.error;
message = (first && first.message) || (parsed.error.message) || message;
}
const error = new Error(message);
error.status = status;
throw error;
}
return parsed;
}

async function getIdToken() {
const stored = readAuth();
const now = Date.now();
if (stored && stored.idToken && stored.expiresAt > now + 60000) return stored.idToken;
let next = null;
if (stored && stored.refreshToken) {
try {
const data = await jsonRequest(
'https://securetoken.googleapis.com/v1/token?key=' + FIREBASE_API_KEY,
'POST',
{ 'Content-Type': 'application/x-www-form-urlencoded' },
'grant_type=refresh_token&refresh_token=' + encodeURIComponent(stored.refreshToken)
);
next = {
idToken: data.id_token,
refreshToken: data.refresh_token || stored.refreshToken,
expiresAt: now + (Number(data.expires_in) || 3600) * 1000
};
} catch (_) {
next = null;
}
}
if (!next) {
const data = await jsonRequest(
'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + FIREBASE_API_KEY,
'POST',
{ 'Content-Type': 'application/json' },
JSON.stringify({ returnSecureToken: true })
);
next = {
idToken: data.idToken,
refreshToken: data.refreshToken,
expiresAt: now + (Number(data.expiresIn) || 3600) * 1000
};
}
writeAuth(next);
return next.idToken;
}

async function queryProfileDoc(playerId) {
const idToken = await getIdToken();
const query = {
structuredQuery: {
from: [{ collectionId: 'users' }],
where: {
fieldFilter: {
field: { fieldPath: 'playerId' },
op: 'EQUAL',
value: { stringValue: playerId }
}
},
limit: 1
}
};
const rows = await jsonRequest(
'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents:runQuery',
'POST',
{ 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
JSON.stringify(query)
);
const doc = Array.isArray(rows) && rows[0] && rows[0].document;
return doc ? fsMap(doc.fields || {}) : null;
}

async function fetchProfile(playerId) {
try {
return await queryProfileDoc(playerId);
} catch (error) {
if (error && (error.status === 401 || error.status === 403)) {
clearAuth();
return await queryProfileDoc(playerId);
}
throw error;
}
}

function fsVal(value) {
if (!value) return undefined;
if ('stringValue' in value) return value.stringValue;
if ('integerValue' in value) return Number(value.integerValue);
if ('doubleValue' in value) return Number(value.doubleValue);
if ('booleanValue' in value) return value.booleanValue;
if ('timestampValue' in value) return value.timestampValue;
if ('nullValue' in value) return null;
if ('mapValue' in value) return fsMap((value.mapValue && value.mapValue.fields) || {});
if ('arrayValue' in value) return ((value.arrayValue && value.arrayValue.values) || []).map(fsVal);
return undefined;
}

function fsMap(fields) {
const out = {};
Object.keys(fields || {}).forEach((key) => {
out[key] = fsVal(fields[key]);
});
return out;
}

// ------------------------------------------------------------
// Date + summary math (mirrors index.html)
// ------------------------------------------------------------

function pad2(n) {
return String(n).padStart(2, '0');
}

function dateKeyOf(date) {
return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

function addDaysKey(key, amount) {
const parts = key.split('-').map(Number);
const date = new Date(parts[0], parts[1] - 1, parts[2], 12);
date.setDate(date.getDate() + amount);
return dateKeyOf(date);
}

function dayXP(record) {
let sum = 0;
const done = (record && record.done) || {};
Object.keys(done).forEach((id) => {
const value = done[id];
const xp = typeof value === 'number' ? value : Number(value && value.xp) || 0;
if (xp > 0) sum += xp;
});
return sum;
}

function dayDoneCount(record) {
let count = 0;
const done = (record && record.done) || {};
Object.keys(done).forEach((id) => {
const value = done[id];
const xp = typeof value === 'number' ? value : Number(value && value.xp) || 0;
if (xp > 0) count += 1;
});
return count;
}

function habitCountToday(inner, doc) {
const names = ['tasks', 'habits', 'quests'];
for (let n = 0; n < names.length; n += 1) {
const raw = inner[names[n]] || doc[names[n]];
let list = null;
if (Array.isArray(raw)) list = raw;
else if (raw && typeof raw === 'object') list = Object.keys(raw).map((k) => raw[k]);
if (!list || !list.length) continue;
const items = list.filter((item) => item && typeof item === 'object');
if (!items.length) continue;
// If habits repeat on specific days we can't tell what is due today, so don't guess.
if (items.some((item) => item.days != null || item.repeat != null || item.schedule != null || item.weekdays != null)) return null;
return items.filter((item) => !(item.archived || item.deleted || item.hidden || item.active === false || item.enabled === false)).length;
}
return null;
}

function summarize(doc) {
const inner = doc.rivlState || {};
const days = inner.days || doc.days || {};
const totalXP = Math.max(Number(inner.totalXP) || 0, Number(doc.totalXP) || 0);
const today = dateKeyOf(new Date());
const active = {};
const xpByDay = {};
Object.keys(days).forEach((key) => {
const record = days[key] || {};
const xp = dayXP(record);
xpByDay[key] = xp;
if (xp > 0 || record.restDay) active[key] = true;
});
let cursor = active[today] ? today : addDaysKey(today, -1);
let streak = 0;
while (active[cursor]) {
streak += 1;
cursor = addDaysKey(cursor, -1);
}
const activeKeys = Object.keys(active).sort();
let best = 0;
let run = 0;
let previous = null;
activeKeys.forEach((key) => {
run = previous && addDaysKey(previous, 1) === key ? run + 1 : 1;
best = Math.max(best, run);
previous = key;
});
const monthPrefix = today.slice(0, 7);
let monthActive = 0;
activeKeys.forEach((key) => {
if (key.indexOf(monthPrefix) === 0) monthActive += 1;
});
const week = [];
let weekXP = 0;
for (let offset = 6; offset >= 0; offset -= 1) {
const key = addDaysKey(today, -offset);
const parts = key.split('-').map(Number);
const record = days[key] || {};
const xp = xpByDay[key] || 0;
weekXP += xp;
week.push({
key: key,
letter: WEEKDAY_LETTERS[new Date(parts[0], parts[1] - 1, parts[2], 12).getDay()],
day: parts[2],
active: !!active[key],
rest: !!record.restDay,
today: key === today
});
}
const todayRecord = days[today] || {};
const todayXP = xpByDay[today] || 0;
const level = Math.floor(totalXP / 100) + 1;
const levelXP = totalXP % 100;
return {
name: (typeof doc.displayName === 'string' && doc.displayName.trim()) || 'You',
avatar: (typeof doc.avatarId === 'string' && doc.avatarId) || '🦊',
totalXP: totalXP,
level: level,
levelXP: levelXP,
stage: (STAGES.find((s) => level >= s.min) || { name: 'Seed' }).name,
today: today,
todayXP: todayXP,
todayDone: dayDoneCount(todayRecord),
todayTotal: habitCountToday(inner, doc),
todayLeft: (function () {
const total = habitCountToday(inner, doc);
return total == null ? null : Math.max(0, total - dayDoneCount(todayRecord));
})(),
todayActive: todayXP > 0,
restToday: !!todayRecord.restDay,
streak: streak,
best: best,
monthActive: monthActive,
weekXP: weekXP,
week: week
};
}

// ------------------------------------------------------------
// Cache
// ------------------------------------------------------------

function cachePath() {
const fm = FileManager.local();
return fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
}

function readCache(playerId) {
try {
const fm = FileManager.local();
const path = cachePath();
if (!fm.fileExists(path)) return null;
const data = JSON.parse(fm.readString(path));
if (!data || data.playerId !== playerId || !data.summary) return null;
return data.summary;
} catch (_) {
return null;
}
}

function writeCache(playerId, summary) {
try {
FileManager.local().writeString(cachePath(), JSON.stringify({ playerId: playerId, at: Date.now(), summary: summary }));
} catch (_) {}
}

async function loadSummary(playerId) {
try {
const doc = await fetchProfile(playerId);
if (!doc) return { error: 'notfound' };
const summary = summarize(doc);
writeCache(playerId, summary);
return { summary: summary, stale: false };
} catch (_) {
const cached = readCache(playerId);
if (cached) return { summary: cached, stale: true };
return { error: 'offline' };
}
}

// ------------------------------------------------------------
// Landscape background — the design's sky, hills, sun and trail drawn as a
// full-bleed widget background (artwork is 340 x 160 units, scaled to width)
// ------------------------------------------------------------

const RIDGES = {
// Front hill
F: {
start: [0, 136],
curves: [
[70, 125, 110, 118, 150, 104],
[190, 90, 230, 80, 262, 56],
[294, 32, 295, 30, 306, 28],
[317, 26, 330, 40, 340, 46]
]
},
// Middle hill
B: {
start: [0, 112],
curves: [
[50, 85, 100, 100, 150, 80],
[200, 60, 240, 70, 290, 75],
[340, 80, 330, 70, 340, 68]
]
},
// Back hill
R: {
start: [0, 92],
curves: [
[60, 70, 120, 84, 180, 58],
[240, 32, 290, 40, 340, 50]
]
},
// Trail
T: {
start: [18, 142],
curves: [
[70, 136, 100, 126, 140, 116],
[180, 106, 215, 92, 250, 68],
[285, 44, 288, 40, 304, 32]
]
}
};

function hexParts(hex) {
const h = hex.replace('#', '');
return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
}

function mixHex(a, b, t) {
const x = hexParts(a);
const y = hexParts(b);
return '#' + x.map((v, i) => ('0' + Math.round(v + (y[i] - v) * t).toString(16)).slice(-2)).join('');
}

// m = { s, K, oy, W, H }: s = art scale, K = pixel multiplier, oy = art top (points)
function ridgePath(ridge, m, dy, close) {
const P = (x, y) => new Point(x * m.s * m.K, (m.oy + (y + dy) * m.s) * m.K);
const p = new Path();
if (close) {
p.move(new Point(-60, (m.oy + (ridge.start[1] + dy) * m.s) * m.K));
p.addLine(P(ridge.start[0], ridge.start[1]));
} else {
p.move(P(ridge.start[0], ridge.start[1]));
}
ridge.curves.forEach((c) => {
p.addCurve(P(c[4], c[5]), P(c[0], c[1]), P(c[2], c[3]));
});
if (close) {
const last = ridge.curves[ridge.curves.length - 1];
p.addLine(new Point(m.W * m.K + 60, (m.oy + (last[5] + dy) * m.s) * m.K));
p.addLine(new Point(m.W * m.K + 60, m.H * m.K + 60));
p.addLine(new Point(-60, m.H * m.K + 60));
p.closeSubpath();
}
return p;
}

function trailSamples() {
const r = RIDGES.T;
const pts = [[r.start[0], r.start[1]]];
let p0 = r.start;
r.curves.forEach((c) => {
for (let i = 1; i <= 40; i += 1) {
const t = i / 40;
const u = 1 - t;
const x = u * u * u * p0[0] + 3 * u * u * t * c[0] + 3 * u * t * t * c[2] + t * t * t * c[4];
const y = u * u * u * p0[1] + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5];
pts.push([x, y]);
}
p0 = [c[4], c[5]];
});
const cum = [0];
for (let i = 1; i < pts.length; i += 1) {
cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
}
return { pts: pts, cum: cum, total: cum[cum.length - 1] };
}

function trailUpTo(tr, frac) {
const target = tr.total * Math.max(0, Math.min(1, frac));
const out = [tr.pts[0]];
for (let i = 1; i < tr.pts.length; i += 1) {
if (tr.cum[i] <= target) {
out.push(tr.pts[i]);
} else {
const seg = tr.cum[i] - tr.cum[i - 1];
const k = seg ? (target - tr.cum[i - 1]) / seg : 0;
out.push([
tr.pts[i - 1][0] + (tr.pts[i][0] - tr.pts[i - 1][0]) * k,
tr.pts[i - 1][1] + (tr.pts[i][1] - tr.pts[i - 1][1]) * k
]);
break;
}
}
return out;
}

// W x H points. oy = where the 160-unit artwork starts from the top.
// progress 0..1 = how far along the trail you are (progress to next level).
function landscapeBackground(W, H, oy, progress) {
const K = 3;
const s = W / 340;
const m = { s: s, K: K, oy: oy, W: W, H: H };
const ctx = new DrawContext();
ctx.size = new Size(W * K, H * K);
ctx.opaque = true;
ctx.respectScreenScale = false;
const X = (x) => x * s * K;
const Y = (y) => (oy + y * s) * K;
const disc = (cx, cy, r) => new Rect(X(cx) - r * s * K, Y(cy) - r * s * K, 2 * r * s * K, 2 * r * s * K);

// Sky: top-to-bottom blend
const strips = 40;
for (let i = 0; i < strips; i += 1) {
ctx.setFillColor(new Color(mixHex(TK.bg2, TK.bg, i / (strips - 1))));
ctx.fillRect(new Rect(0, Math.floor(H * K * i / strips), W * K, Math.ceil(H * K / strips) + 1));
}

// Faint topographic lines
ctx.setStrokeColor(C('contour'));
ctx.setLineWidth(K);
for (let i = 0; i < 5; i += 1) {
const line = new Path();
for (let x = 0; x <= W; x += 12) {
const y = i * H / 4 + 9 * Math.sin(x / 60 + i * 0.9) + 6 * Math.sin(x / 25 + i * 2.1);
const pt = new Point(x * K, y * K);
if (x === 0) line.move(pt);
else line.addLine(pt);
}
ctx.addPath(line);
ctx.strokePath();
}

// Stars (Night only)
if (THEME === 'night') {
ctx.setFillColor(C('star', 0.6));
for (let i = 0; i < 22; i += 1) {
const cx = (i * 97 + 13) % W;
const cy = ((i * 53) % 100) / 100 * H * 0.5 + 4;
const r = i % 5 ? 0.7 : 1.3;
ctx.fillEllipse(new Rect((cx - r) * K, (cy - r) * K, 2 * r * K, 2 * r * K));
}
}

// Sun
ctx.setFillColor(C('sun', 0.14));
ctx.fillEllipse(disc(232, 66, 24));
ctx.setFillColor(C('sun'));
ctx.fillEllipse(disc(232, 66, 12));

const fillRidge = (key, token) => {
ctx.addPath(ridgePath(RIDGES[key], m, 0, true));
ctx.setFillColor(C(token));
ctx.fillPath();
};
const contours = (key, count, step) => {
ctx.setStrokeColor(C('contour2'));
ctx.setLineWidth(Math.max(1, 0.8 * s * K));
for (let k = 1; k <= count; k += 1) {
ctx.addPath(ridgePath(RIDGES[key], m, k * step, false));
ctx.strokePath();
}
};
fillRidge('R', 'hill1');
fillRidge('B', 'hill2');
contours('B', 6, 7);
fillRidge('F', 'hill3');
contours('F', 5, 6);

// Trail: dotted base, amber progress, current position
const tr = trailSamples();
const p = Math.max(0, Math.min(1, progress || 0));
ctx.setFillColor(C('dim'));
for (let i = 0; i <= 20; i += 1) {
const pts = trailUpTo(tr, i / 20);
const pt = pts[pts.length - 1];
ctx.fillEllipse(disc(pt[0], pt[1], 1.5));
}
const upTo = trailUpTo(tr, p);
if (upTo.length > 1) {
const prog = new Path();
prog.move(new Point(X(upTo[0][0]), Y(upTo[0][1])));
for (let i = 1; i < upTo.length; i += 1) prog.addLine(new Point(X(upTo[i][0]), Y(upTo[i][1])));
ctx.addPath(prog);
ctx.setStrokeColor(C('accent'));
ctx.setLineWidth(3 * s * K);
ctx.strokePath();
}

// Summit flag
const pole = new Path();
pole.move(new Point(X(304), Y(32)));
pole.addLine(new Point(X(304), Y(14)));
ctx.addPath(pole);
ctx.setStrokeColor(C('accent'));
ctx.setLineWidth(1.6 * s * K);
ctx.strokePath();
const flag = new Path();
flag.move(new Point(X(304), Y(14)));
flag.addLine(new Point(X(316), Y(19)));
flag.addLine(new Point(X(304), Y(24)));
flag.closeSubpath();
ctx.addPath(flag);
ctx.setFillColor(C('accent'));
ctx.fillPath();

// Current position
const here = upTo[upTo.length - 1];
ctx.setFillColor(C('accent2'));
ctx.fillEllipse(disc(here[0], here[1], 5.5));
ctx.setStrokeColor(C('accent'));
ctx.setLineWidth(2.2 * s * K);
ctx.strokeEllipse(disc(here[0], here[1], 5.5));

return ctx.getImage();
}

// Seven days joined by a dotted line.
// Day with activity = glowing amber dot · rest day = lavender · today = amber ring
function weekStripImage(summary, w, h) {
const K = 3;
const W = w * K;
const H = h * K;
const ctx = new DrawContext();
ctx.size = new Size(W, H);
ctx.opaque = false;
ctx.respectScreenScale = false;
const cell = W / 7;
const dotY = H * 0.7;
const centerX = (i) => cell * (i + 0.5);
const disc = (cx, cy, r) => new Rect(cx - r, cy - r, 2 * r, 2 * r);

ctx.setFillColor(C('dim'));
for (let i = 0; i < 6; i += 1) {
const x0 = centerX(i) + 8 * K;
const x1 = centerX(i + 1) - 8 * K;
for (let x = x0; x <= x1; x += 5 * K) ctx.fillEllipse(disc(x, dotY, 0.9 * K));
}

summary.week.forEach((day, i) => {
const cx = centerX(i);
if (day.active && !day.rest) {
ctx.setFillColor(C('accent', 0.22));
ctx.fillEllipse(disc(cx, dotY, 9 * K));
ctx.setFillColor(C('accent'));
ctx.fillEllipse(disc(cx, dotY, 5 * K));
} else if (day.rest) {
ctx.setFillColor(C('lavender'));
ctx.fillEllipse(disc(cx, dotY, 4 * K));
} else {
ctx.setFillColor(C('dim'));
ctx.fillEllipse(disc(cx, dotY, 2.4 * K));
}
if (day.today) {
ctx.setStrokeColor(C('accent'));
ctx.setLineWidth(1.6 * K);
ctx.strokeEllipse(disc(cx, dotY, 7.5 * K));
}
ctx.setFont(Font.semiboldSystemFont(9 * K));
ctx.setTextColor(day.today ? C('text') : C('text2'));
ctx.setTextAlignedCenter();
ctx.drawTextInRect(day.letter, new Rect(cell * i, 0, cell, 12 * K));
});
return ctx.getImage();
}

// ------------------------------------------------------------
// Widget drawing
// ------------------------------------------------------------

function fontFor(options) {
const size = options.size || 12;
if (options.serif) {
try {
return new Font(options.weight === 'bold' || options.weight === 'semibold' ? 'Georgia-Bold' : 'Georgia', size);
} catch (_) {}
}
if (options.weight === 'bold') return Font.boldSystemFont(size);
if (options.weight === 'semibold') return Font.semiboldSystemFont(size);
if (options.weight === 'medium') return Font.mediumSystemFont(size);
return Font.systemFont(size);
}

function txt(parent, value, options) {
const opts = options || {};
const text = parent.addText(String(value));
text.font = fontFor(opts);
text.textColor = colorOf(opts.color || 'text');
if (opts.shrink) text.minimumScaleFactor = opts.shrink;
if (opts.limit) text.lineLimit = opts.limit;
return text;
}

// Plain gradient, used for the lock screen / message widgets
function addBackdrop(widget) {
const gradient = new LinearGradient();
gradient.colors = [C('bg2'), C('bg')];
gradient.locations = [0, 1];
gradient.startPoint = new Point(0.5, 0);
gradient.endPoint = new Point(0.5, 1);
widget.backgroundGradient = gradient;
widget.refreshAfterDate = new Date(Date.now() + 20 * 60 * 1000);
}

// Full-bleed landscape: where the 160-unit artwork starts (oy) per size
const LAYOUTS = {
small: { W: 158, H: 158, oy: 158 - 160 * (158 / 340) },
medium: { W: 329, H: 155, oy: 0 },
large: { W: 329, H: 345, oy: 118 }
};

function addLandscape(widget, kind, summary) {
const b = LAYOUTS[kind];
widget.backgroundImage = landscapeBackground(b.W, b.H, b.oy, summary.levelXP / 100);
widget.refreshAfterDate = new Date(Date.now() + 20 * 60 * 1000);
}

function addBar(parent, percent, width) {
const clamped = Math.max(0, Math.min(100, Math.round(percent)));
const track = parent.addStack();
track.size = new Size(width, 5);
track.backgroundColor = C('surface2');
track.cornerRadius = 2.5;
if (clamped > 0) {
const fill = track.addStack();
fill.size = new Size(Math.max(4, Math.round(width * clamped / 100)), 5);
fill.backgroundColor = C('accent');
fill.cornerRadius = 2.5;
}
return track;
}

// Frosted pill holding the week strip and this week's XP
function addWeekPill(parent, summary, width, stripWidth, height, rightText) {
const row = parent.addStack();
row.layoutHorizontally();
row.url = HISTORY_URL;
row.addSpacer();
const pill = row.addStack();
pill.layoutHorizontally();
pill.centerAlignContent();
pill.size = new Size(width, height);
pill.backgroundColor = C('field');
pill.cornerRadius = 14;
pill.borderWidth = 1;
pill.borderColor = C('line');
pill.setPadding(0, 8, 0, 10);
const img = pill.addImage(weekStripImage(summary, stripWidth, height - 4));
img.imageSize = new Size(stripWidth, height - 4);
pill.addSpacer();
if (rightText) txt(pill, rightText, { size: 11, weight: 'bold', color: 'accent' });
row.addSpacer();
return row;
}

function greeting() {
const hour = new Date().getHours();
if (hour < 12) return 'Good morning';
if (hour < 18) return 'Good afternoon';
return 'Good evening';
}

// Wording only claims what the data knows: whether you checked in, and how many habits.
function todayCopy(summary, stale) {
const known = summary.todayLeft != null;
let label;
let sub;
let color;
if (summary.restToday) {
label = 'Rest day';
sub = 'Your streak is safe';
color = 'lavender';
} else if (summary.todayActive) {
if (known && summary.todayLeft === 0) {
label = 'All done';
} else {
label = summary.todayDone
? summary.todayDone + (summary.todayDone === 1 ? ' habit done' : ' habits done')
: 'Checked in';
}
sub = (known && summary.todayLeft > 0 ? summary.todayLeft + ' left · ' : '') + '+' + summary.todayXP + ' XP today';
color = 'ok';
} else {
label = 'Not yet today';
if (known && summary.todayTotal) {
sub = summary.todayTotal + (summary.todayTotal === 1 ? ' habit to do' : ' habits to do');
} else {
sub = summary.streak > 0 ? 'Keep your ' + summary.streak + '-day streak' : 'Tap to open habits';
}
color = 'text';
}
if (stale) sub += ' · offline';
return { label: label, sub: sub, color: color };
}

function streakLabel(summary, long) {
if (summary.streak > 0) {
if (long) return '🔥 ' + summary.streak + ' day streak';
return '🔥 ' + summary.streak;
}
return long ? 'Start a streak' : '';
}

function levelLine(summary) {
return 'Level ' + summary.level + ' · ' + summary.levelXP + ' / 100 XP';
}

function buildSmall(summary, stale) {
const widget = new ListWidget();
addLandscape(widget, 'small', summary);
widget.setPadding(12, 12, 12, 12);
widget.url = TASKS_URL;

const copy = todayCopy(summary, stale);
txt(widget, copy.label, { size: 19, serif: true, weight: 'semibold', color: copy.color, shrink: 0.6, limit: 1 });
widget.addSpacer(2);
txt(widget, copy.sub, { size: 11, weight: 'medium', color: 'text2', shrink: 0.75, limit: 1 });

widget.addSpacer();

const levelRow = widget.addStack();
levelRow.layoutHorizontally();
levelRow.centerAlignContent();
levelRow.size = new Size(118, 26);
levelRow.backgroundColor = C('field');
levelRow.cornerRadius = 13;
levelRow.borderWidth = 1;
levelRow.borderColor = C('line');
levelRow.setPadding(0, 10, 0, 10);
txt(levelRow, 'Level ' + summary.level, { size: 11, weight: 'semibold', color: 'text' });
levelRow.addSpacer();
const streak = streakLabel(summary, false);
if (streak) txt(levelRow, streak, { size: 11, weight: 'bold', color: 'accent' });
return widget;
}

function buildMedium(summary, stale) {
const widget = new ListWidget();
addLandscape(widget, 'medium', summary);
widget.setPadding(14, 14, 12, 14);
widget.url = APP_URL;

const copy = todayCopy(summary, stale);
const label = txt(widget, copy.label, { size: 24, serif: true, weight: 'semibold', color: copy.color, shrink: 0.6, limit: 1 });
label.url = TASKS_URL;
widget.addSpacer(2);
txt(widget, copy.sub, { size: 11, weight: 'medium', color: 'text2', shrink: 0.75, limit: 1 });
widget.addSpacer(4);
txt(widget, levelLine(summary), { size: 10, weight: 'semibold', color: 'accent', shrink: 0.75, limit: 1 });

widget.addSpacer();
addWeekPill(widget, summary, 264, 176, 34, streakLabel(summary, false));
return widget;
}

function buildLarge(summary, stale) {
const widget = new ListWidget();
addLandscape(widget, 'large', summary);
widget.setPadding(16, 16, 16, 16);
widget.url = APP_URL;

txt(widget, greeting() + ', ' + summary.name + '.', { size: 17, serif: true, color: 'text2', shrink: 0.6, limit: 1 });

const copy = todayCopy(summary, stale);
widget.addSpacer(22);
const label = txt(widget, copy.label, { size: 30, serif: true, weight: 'semibold', color: copy.color, shrink: 0.6, limit: 1 });
label.url = TASKS_URL;
widget.addSpacer(3);
txt(widget, copy.sub, { size: 13, weight: 'medium', color: 'text2', shrink: 0.75, limit: 1 });
widget.addSpacer(6);
txt(widget, levelLine(summary), { size: 12, weight: 'semibold', color: 'accent', shrink: 0.75, limit: 1 });

widget.addSpacer();
addWeekPill(widget, summary, 264, 190, 38, streakLabel(summary, false));
return widget;
}

function buildAccessory(summary, stale, family) {
const copy = todayCopy(summary, stale);
const widget = new ListWidget();
widget.url = TASKS_URL;
if (family === 'accessoryInline') {
const label = summary.restToday
? '🌙 Rest day'
: summary.todayActive
? '✓ +' + summary.todayXP + ' XP'
: summary.streak > 0
? '🔥 ' + summary.streak + ' · Open habits'
: 'Open habits';
txt(widget, 'RiVL ' + label, { size: 12, weight: 'semibold' });
return widget;
}
widget.addAccessoryWidgetBackground = true;
if (family === 'accessoryCircular') {
widget.setPadding(4, 4, 4, 4);
widget.addSpacer();
const big = summary.restToday ? '🌙' : summary.todayActive ? '+' + summary.todayXP : String(summary.streak);
const caption = summary.restToday ? 'rest' : summary.todayActive ? 'xp' : '🔥';
const bigRow = widget.addStack();
bigRow.layoutHorizontally();
bigRow.addSpacer();
txt(bigRow, big, { size: 16, weight: 'bold' });
bigRow.addSpacer();
const capRow = widget.addStack();
capRow.layoutHorizontally();
capRow.addSpacer();
txt(capRow, caption, { size: 9, weight: 'semibold', color: 'text2' });
capRow.addSpacer();
widget.addSpacer();
return widget;
}
// accessoryRectangular
widget.setPadding(6, 6, 6, 6);
widget.spacing = 1;
txt(widget, 'RiVL · Lv ' + summary.level, { size: 10, weight: 'semibold', color: 'accent', limit: 1 });
txt(widget, copy.label, { size: 15, weight: 'bold', color: copy.color, limit: 1, shrink: 0.7 });
txt(widget, copy.sub, { size: 11, weight: 'medium', color: 'text2', limit: 1, shrink: 0.8 });
return widget;
}

function buildWidget(summary, stale, family) {
switch (family) {
case 'small':
return buildSmall(summary, stale);
case 'large':
case 'extraLarge':
case 'extraLargePortrait':
return buildLarge(summary, stale);
case 'accessoryInline':
case 'accessoryCircular':
case 'accessoryRectangular':
return buildAccessory(summary, stale, family);
default:
return buildMedium(summary, stale);
}
}

function buildMessage(title, message) {
const widget = new ListWidget();
addBackdrop(widget);
widget.setPadding(16, 16, 16, 16);
widget.url = APP_URL;
txt(widget, 'RiVL', { size: 11, weight: 'bold', color: 'accent' });
widget.addSpacer(6);
txt(widget, title, { size: 17, serif: true, shrink: 0.7, limit: 2 });
widget.addSpacer(4);
txt(widget, message, { size: 12, weight: 'medium', color: 'text2', limit: 5, shrink: 0.8 });
widget.addSpacer();
return widget;
}

function buildForPlayer(playerId, family) {
return loadSummary(playerId).then((result) => {
if (result.summary) return buildWidget(result.summary, result.stale, family);
if (result.error === 'notfound') {
return buildMessage('Player not found', 'No RiVL player matches ' + playerId + '. Run the script in Scriptable to update it.');
}
return buildMessage('Can’t reach RiVL', 'Check your connection. Tap to open the app.');
});
}

// ------------------------------------------------------------
// Entry points
// ------------------------------------------------------------

async function promptPlayerId(current) {
const alert = new Alert();
alert.title = 'RiVL player ID';
alert.message = 'Find it on your Profile card in RiVL. It looks like RVL-5W42AH.';
alert.addTextField('RVL-XXXXXX', current || '');
alert.addAction('Save');
alert.addCancelAction('Cancel');
const choice = await alert.present();
if (choice === -1) return null;
let value = String(alert.textFieldValue(0) || '').trim().toUpperCase().replace(/\s+/g, '');
if (/^[A-Z0-9]{6}$/.test(value)) value = 'RVL-' + value;
if (!/^RVL-[A-Z0-9]{6}$/.test(value)) {
const bad = new Alert();
bad.title = 'That doesn’t look right';
bad.message = 'Player IDs look like RVL-5W42AH and start with RVL-.';
bad.addAction('OK');
await bad.present();
return null;
}
return value;
}

async function showDataFields(playerId) {
const doc = await fetchProfile(playerId);
const inner = (doc && doc.rivlState) || {};
const lines = ['Top level: ' + Object.keys(doc || {}).join(', '), 'rivlState: ' + Object.keys(inner).join(', ')];
['tasks', 'habits', 'quests'].forEach((name) => {
const raw = inner[name] || (doc && doc[name]);
if (raw == null) return;
const list = Array.isArray(raw) ? raw : Object.keys(raw).map((k) => raw[k]);
const first = list[0] && typeof list[0] === 'object' ? Object.keys(list[0]).join(', ') : String(list[0]);
lines.push(name + ': ' + list.length + ' items; fields: ' + first);
});
const alert = new Alert();
alert.title = 'RiVL data fields';
alert.message = lines.join('\n\n');
alert.addAction('OK');
await alert.present();
}

async function runInApp() {
let playerId = getPlayerId();
if (!playerId) {
const entered = await promptPlayerId('');
if (!entered) return;
setPlayerId(entered);
playerId = entered;
}
const menu = new Alert();
menu.title = 'RiVL widget';
menu.message = 'Player ID: ' + playerId + '\nTheme: ' + (THEME === 'night' ? 'Night' : 'Dawn');
menu.addAction('Preview small');
menu.addAction('Preview medium');
menu.addAction('Preview large');
menu.addAction('Show data fields');
menu.addAction('Change player ID');
menu.addCancelAction('Cancel');
const choice = await menu.present();
if (choice === 0) {
const widget = await buildForPlayer(playerId, 'small');
await widget.presentSmall();
} else if (choice === 1) {
const widget = await buildForPlayer(playerId, 'medium');
await widget.presentMedium();
} else if (choice === 2) {
const widget = await buildForPlayer(playerId, 'large');
await widget.presentLarge();
} else if (choice === 3) {
await showDataFields(playerId);
} else if (choice === 4) {
const entered = await promptPlayerId(playerId);
if (!entered) return;
setPlayerId(entered);
const done = new Alert();
done.title = 'Saved';
done.message = 'Player ID set to ' + entered + '. Your widget will use it on the next refresh.';
done.addAction('OK');
await done.present();
}
}

async function runWidget() {
const family = config.widgetFamily || 'medium';
const playerId = getPlayerId();
let widget;
if (!playerId) {
widget = buildMessage('Set up the widget', 'Open Scriptable, run the RiVL script once, and enter your player ID.');
} else {
widget = await buildForPlayer(playerId, family);
}
Script.setWidget(widget);
Script.complete();
}

(async () => {
try {
if (config.runsInWidget) await runWidget();
else await runInApp();
} catch (error) {
if (config.runsInWidget) {
const widget = buildMessage('Something went wrong', String((error && error.message) || error));
Script.setWidget(widget);
} else {
const alert = new Alert();
alert.title = 'RiVL widget error';
alert.message = String((error && error.message) || error);
alert.addAction('OK');
await alert.present();
}
Script.complete();
}
})();