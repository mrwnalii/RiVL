// RiVL — Home Screen widget for Scriptable (iOS)
//
// 1. Install Scriptable (free) from the App Store.
// 2. Create a new script in Scriptable and paste this file.
// 3. Run it once and enter your RiVL player ID (RiVL → You → gear → Player ID).
// 4. Add a Scriptable widget to your Home Screen and pick this script.
//
// The widget is read-only: it reads the same profile document the RiVL app
// syncs to Firestore, caches the last result for offline use, and taps open
// the app. iOS decides how often the widget refreshes (usually 15–60 min).

const FIREBASE_API_KEY = 'AIzaSyAReEZSvRoYPy9MIhkDPvFke0NRwSbZ0eE';
const PROJECT_ID = 'rivl-75108';
const APP_URL = 'https://rivl-75108.web.app/';
const TASKS_URL = APP_URL + '#tasks';
const HISTORY_URL = APP_URL + '#history';
const YOU_URL = APP_URL + '#you';

const PLAYER_KEY = 'rivl.widget.player.v1';
const AUTH_KEY = 'rivl.widget.auth.v1';
const CACHE_FILE = 'rivl-widget-cache.json';

const COLORS = {
  bgTop: '#1B1233',
  bgBottom: '#0C0818',
  surface: '#1C1530',
  surface2: '#241A3C',
  text: '#F8F5FF',
  text2: '#BEB2D8',
  text3: '#9B8FB5',
  brand: '#FF6B2B',
  brand2: '#A855F7',
  eyebrow: '#FFA46B',
  green: '#4ADE80',
  ink: '#180A20'
};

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
// Widget drawing
// ------------------------------------------------------------

function fontFor(options) {
  const size = options.size || 12;
  if (options.weight === 'bold') return Font.boldSystemFont(size);
  if (options.weight === 'semibold') return Font.semiboldSystemFont(size);
  if (options.weight === 'medium') return Font.mediumSystemFont(size);
  return Font.systemFont(size);
}

function txt(parent, value, options) {
  const opts = options || {};
  const text = parent.addText(String(value));
  text.font = fontFor(opts);
  text.textColor = new Color(opts.color || COLORS.text);
  if (opts.shrink) text.minimumScaleFactor = opts.shrink;
  if (opts.limit) text.lineLimit = opts.limit;
  return text;
}

function addBackdrop(widget) {
  const gradient = new LinearGradient();
  gradient.colors = [new Color(COLORS.bgTop), new Color(COLORS.bgBottom)];
  gradient.locations = [0, 1];
  gradient.startPoint = new Point(0.5, 0);
  gradient.endPoint = new Point(0.5, 1);
  widget.backgroundGradient = gradient;
  widget.refreshAfterDate = new Date(Date.now() + 20 * 60 * 1000);
}

function addBar(parent, percent, width) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const track = parent.addStack();
  track.size = new Size(width, 6);
  track.backgroundColor = new Color(COLORS.surface2);
  track.cornerRadius = 3;
  if (clamped > 0) {
    const fill = track.addStack();
    fill.size = new Size(Math.max(4, Math.round(width * clamped / 100)), 6);
    fill.backgroundColor = new Color(COLORS.brand);
    fill.cornerRadius = 3;
  }
  return track;
}

function todayCopy(summary, stale) {
  let label;
  let sub;
  let color;
  if (summary.restToday) {
    label = 'Rest day';
    sub = 'Recovering today';
    color = '#C084FC';
  } else if (summary.todayActive) {
    label = '✓ Done today';
    sub = '+' + summary.todayXP + ' XP';
    color = COLORS.green;
  } else {
    label = 'Not yet today';
    sub = summary.streak > 0 ? 'Keep your ' + summary.streak + '-day streak' : 'Tap to open quests';
    color = COLORS.text;
  }
  if (stale) sub += ' · offline';
  return { label: label, sub: sub, color: color };
}

function streakLabel(summary, long) {
  if (summary.streak > 0) {
    if (long) return '🔥 ' + summary.streak + (summary.streak === 1 ? ' day streak' : ' days streak');
    return '🔥 ' + summary.streak;
  }
  return long ? 'Start a streak' : '';
}

function addWeekStrip(parent, summary, spacing) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.spacing = spacing || 7;
  summary.week.forEach((day) => {
    const col = row.addStack();
    col.layoutVertically();
    col.spacing = 3;
    col.size = new Size(20, 0);
    const letterRow = col.addStack();
    letterRow.layoutHorizontally();
    letterRow.addSpacer();
    txt(letterRow, day.letter, { size: 9, weight: 'semibold', color: COLORS.text3 });
    letterRow.addSpacer();
    const dot = col.addStack();
    dot.size = new Size(20, 20);
    dot.cornerRadius = 7;
    dot.layoutHorizontally();
    dot.centerAlignContent();
    dot.backgroundColor = new Color(day.rest ? COLORS.brand2 : day.active ? COLORS.brand : COLORS.surface2);
    if (day.today && !day.active && !day.rest) {
      dot.borderWidth = 1.5;
      dot.borderColor = new Color(COLORS.text3);
    }
    dot.addSpacer();
    if (day.active) {
      txt(dot, day.rest ? '•' : '✓', { size: 11, weight: 'bold', color: COLORS.ink });
    } else {
      txt(dot, String(day.day), { size: 9, weight: 'semibold', color: day.today ? COLORS.text : COLORS.text3 });
    }
    dot.addSpacer();
  });
  return row;
}

function buildSmall(summary, stale) {
  const widget = new ListWidget();
  addBackdrop(widget);
  widget.setPadding(14, 14, 14, 14);
  widget.url = TASKS_URL;

  const head = widget.addStack();
  head.layoutHorizontally();
  head.centerAlignContent();
  head.spacing = 6;
  txt(head, summary.avatar, { size: 17 });
  txt(head, summary.name, { size: 14, weight: 'bold', shrink: 0.7, limit: 1 });
  head.addSpacer();
  const streak = streakLabel(summary, false);
  if (streak) txt(head, streak, { size: 12, weight: 'bold', color: COLORS.eyebrow });

  widget.addSpacer();

  const copy = todayCopy(summary, stale);
  txt(widget, copy.label, { size: 22, weight: 'bold', color: copy.color, shrink: 0.7, limit: 1 });
  widget.addSpacer(3);
  txt(widget, copy.sub, { size: 12, weight: 'medium', color: COLORS.text2, shrink: 0.8, limit: 1 });

  widget.addSpacer();

  const levelRow = widget.addStack();
  levelRow.layoutHorizontally();
  levelRow.centerAlignContent();
  txt(levelRow, 'Lv ' + summary.level + ' · ' + summary.stage, { size: 11, weight: 'semibold' });
  levelRow.addSpacer();
  txt(levelRow, summary.levelXP + '/100 XP', { size: 10, weight: 'medium', color: COLORS.text3 });
  widget.addSpacer(4);
  addBar(widget, summary.levelXP, 112);
  return widget;
}

function buildMedium(summary, stale) {
  const widget = new ListWidget();
  addBackdrop(widget);
  widget.setPadding(16, 16, 16, 16);
  widget.url = APP_URL;

  const head = widget.addStack();
  head.layoutHorizontally();
  head.centerAlignContent();
  head.spacing = 7;
  txt(head, summary.avatar, { size: 20 });
  txt(head, summary.name, { size: 16, weight: 'bold', shrink: 0.7, limit: 1 });
  txt(head, '· ' + summary.stage, { size: 13, weight: 'medium', color: COLORS.text2 });
  head.addSpacer();
  const streak = streakLabel(summary, true);
  if (streak) txt(head, streak, { size: 12, weight: 'bold', color: summary.streak > 0 ? COLORS.eyebrow : COLORS.text3 });

  widget.addSpacer();

  const mid = widget.addStack();
  mid.layoutHorizontally();
  mid.centerAlignContent();

  const left = mid.addStack();
  left.layoutVertically();
  left.spacing = 3;
  left.url = TASKS_URL;
  const copy = todayCopy(summary, stale);
  txt(left, copy.label, { size: 26, weight: 'bold', color: copy.color, shrink: 0.65, limit: 1 });
  txt(left, copy.sub, { size: 13, weight: 'medium', color: COLORS.text2, shrink: 0.8, limit: 1 });

  mid.addSpacer();

  const right = mid.addStack();
  right.layoutVertically();
  right.spacing = 5;
  right.size = new Size(146, 0);
  right.url = YOU_URL;
  const levelRow = right.addStack();
  levelRow.layoutHorizontally();
  levelRow.centerAlignContent();
  txt(levelRow, 'Lv ' + summary.level + ' · ' + summary.stage, { size: 12, weight: 'semibold', shrink: 0.8, limit: 1 });
  levelRow.addSpacer();
  txt(levelRow, summary.levelXP + '/100', { size: 10, weight: 'medium', color: COLORS.text3 });
  addBar(right, summary.levelXP, 146);

  widget.addSpacer();

  const bottom = widget.addStack();
  bottom.layoutHorizontally();
  bottom.centerAlignContent();
  bottom.url = HISTORY_URL;
  addWeekStrip(bottom, summary, 7);
  bottom.addSpacer();
  txt(bottom, '7 days · ' + summary.weekXP + ' XP', { size: 10, weight: 'medium', color: COLORS.text3 });
  return widget;
}

function addTile(parent, value, label) {
  const tile = parent.addStack();
  tile.layoutVertically();
  tile.spacing = 2;
  txt(tile, String(value), { size: 18, weight: 'bold' });
  txt(tile, label, { size: 10, weight: 'medium', color: COLORS.text3 });
  return tile;
}

function buildLarge(summary, stale) {
  const widget = buildMedium(summary, stale);
  const copy = todayCopy(summary, stale);

  widget.addSpacer();
  const tiles = widget.addStack();
  tiles.layoutHorizontally();
  tiles.spacing = 10;
  addTile(tiles, summary.streak, 'Streak');
  tiles.addSpacer();
  addTile(tiles, summary.best, 'Best streak');
  tiles.addSpacer();
  addTile(tiles, summary.monthActive, 'Active this month');
  tiles.addSpacer();

  const footer = widget.addStack();
  footer.layoutHorizontally();
  txt(footer, 'RiVL · ' + copy.sub, { size: 10, weight: 'medium', color: COLORS.text3 });
  footer.addSpacer();
  txt(footer, summary.totalXP + ' XP total', { size: 10, weight: 'medium', color: COLORS.text3 });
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
          ? '🔥 ' + summary.streak + ' · Open today'
          : 'Open today';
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
    txt(capRow, caption, { size: 9, weight: 'semibold', color: COLORS.text2 });
    capRow.addSpacer();
    widget.addSpacer();
    return widget;
  }
  // accessoryRectangular
  widget.setPadding(6, 6, 6, 6);
  widget.spacing = 1;
  txt(widget, 'RiVL · Lv ' + summary.level, { size: 10, weight: 'semibold', color: COLORS.eyebrow, limit: 1 });
  txt(widget, copy.label, { size: 15, weight: 'bold', color: copy.color, limit: 1, shrink: 0.7 });
  const detail = summary.restToday
    ? 'Rest day'
    : summary.todayActive
      ? '+' + summary.todayXP + ' XP' + (summary.streak > 0 ? ' · 🔥 ' + summary.streak : '')
      : summary.streak > 0
        ? '🔥 ' + summary.streak + '-day streak'
        : 'Tap to open quests';
  txt(widget, detail + (stale ? ' · offline' : ''), { size: 11, weight: 'medium', color: COLORS.text2, limit: 1, shrink: 0.8 });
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
  txt(widget, 'RiVL', { size: 11, weight: 'bold', color: COLORS.eyebrow });
  widget.addSpacer(6);
  txt(widget, title, { size: 16, weight: 'bold', shrink: 0.7, limit: 2 });
  widget.addSpacer(4);
  txt(widget, message, { size: 12, weight: 'medium', color: COLORS.text2, limit: 5, shrink: 0.8 });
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
  alert.message = 'Find it in RiVL → You → gear → Player ID. It looks like RVL-5W42AH.';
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
  menu.message = 'Player ID: ' + playerId;
  menu.addAction('Preview widget');
  menu.addAction('Change player ID');
  menu.addCancelAction('Cancel');
  const choice = await menu.present();
  if (choice === 0) {
    const widget = await buildForPlayer(playerId, 'medium');
    await widget.presentMedium();
  } else if (choice === 1) {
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
