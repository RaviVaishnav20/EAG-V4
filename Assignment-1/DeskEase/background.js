/* DeskEase – background service worker: timing, smart checks, stats. */
importScripts('exercises.js');
const DE = self.DeskEase;

const DEFAULTS = {
  enabled: true,
  moveInterval: 45,
  waterInterval: 60,
  waterGoal: 8,
  eyeEnabled: false,
  eyeInterval: 20,
  level: 'subtle',
  focus: [],
  meetingPause: true,
  typingPause: true,
  sound: false,
  position: 'right',
  workHoursEnabled: true,
  workStart: '09:00',
  workEnd: '18:00',
  workDays: [1, 2, 3, 4, 5],
  ramadanMode: false,
  fastStart: '04:30',
  fastEnd: '18:15'
};
const MIN = 60 * 1000;
const INTERVAL_KEY = { move: 'moveInterval', water: 'waterInterval', eyes: 'eyeInterval' };
const NEXT_KEY = { move: 'nextMoveAt', water: 'nextWaterAt', eyes: 'nextEyeAt' };

// ---------- storage helpers ----------
async function getSettings() {
  const s = await chrome.storage.sync.get('settings');
  return Object.assign({}, DEFAULTS, s.settings || {});
}
async function getState() {
  const s = await chrome.storage.local.get('state');
  return Object.assign({ recent: [], stats: {}, pausedUntil: 0, showing: null }, s.state || {});
}
const setState = (state) => chrome.storage.local.set({ state });
const today = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function dayStats(state, key = today()) {
  state.stats[key] = Object.assign({ moves: 0, water: 0, eyes: 0, skipped: 0 }, state.stats[key] || {});
  return state.stats[key];
}
function pruneStats(state) {
  const keys = Object.keys(state.stats).sort();
  while (keys.length > 60) delete state.stats[keys.shift()];
}

// ---------- time rules ----------
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
function inRange(now, start, end) {
  const n = now.getHours() * 60 + now.getMinutes(), a = toMin(start), b = toMin(end);
  return a <= b ? n >= a && n < b : n >= a || n < b; // supports ranges that cross midnight
}
function inWorkHours(s, now = new Date()) {
  if (!s.workHoursEnabled) return true;
  return s.workDays.includes(now.getDay()) && inRange(now, s.workStart, s.workEnd);
}
const isFasting = (s, now = new Date()) => s.ramadanMode && inRange(now, s.fastStart, s.fastEnd);

// ---------- scheduling ----------
async function resetAll(state, s, now = Date.now()) {
  state.nextMoveAt = now + s.moveInterval * MIN;
  state.nextWaterAt = now + s.waterInterval * MIN;
  state.nextEyeAt = now + s.eyeInterval * MIN;
}

async function init() {
  await chrome.alarms.create('tick', { periodInMinutes: 1 });
  chrome.idle.setDetectionInterval(300);
  const s = await getSettings();
  const state = await getState();
  if (!state.nextMoveAt) await resetAll(state, s);
  state.showing = null;
  await setState(state);
}
chrome.runtime.onInstalled.addListener(async (details) => {
  const existing = await chrome.storage.sync.get('settings');
  if (!existing.settings) await chrome.storage.sync.set({ settings: DEFAULTS });
  await init();
  if (details.reason === 'install') chrome.tabs.create({ url: 'library.html?welcome=1' });
});
chrome.runtime.onStartup.addListener(init);

// Settings changed → restart timers so new intervals apply right away.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'sync' || !changes.settings) return;
  const oldS = Object.assign({}, DEFAULTS, changes.settings.oldValue || {});
  const s = Object.assign({}, DEFAULTS, changes.settings.newValue || {});
  if (oldS.moveInterval !== s.moveInterval || oldS.waterInterval !== s.waterInterval || oldS.eyeInterval !== s.eyeInterval || oldS.eyeEnabled !== s.eyeEnabled) {
    const state = await getState();
    await resetAll(state, s);
    await setState(state);
  }
});

// Away from the computer for 5+ minutes? You already moved – restart the movement timer.
chrome.idle.onStateChanged.addListener(async (newState) => {
  const state = await getState();
  if (newState === 'idle' || newState === 'locked') {
    if (!state.awaySince) state.awaySince = Date.now();
  } else if (newState === 'active') {
    if (state.awaySince && Date.now() - state.awaySince >= 5 * MIN) {
      const s = await getSettings();
      state.nextMoveAt = Date.now() + s.moveInterval * MIN;
      state.nextEyeAt = Date.now() + s.eyeInterval * MIN;
    }
    state.awaySince = null;
  }
  await setState(state);
});

chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === 'tick') tick(); });

// ---------- meeting detection ----------
const CALL_URL = [
  /^https:\/\/meet\.google\.com\/[a-z]{3,4}-[a-z]{3,4}-[a-z]{3,4}/,
  /^https:\/\/([a-z0-9-]+\.)?zoom\.us\/(wc|j)\//,
  /^https:\/\/app\.zoom\.us\/wc\//
];
const CALL_APPS = [/teams\.microsoft\.com/, /teams\.live\.com/, /app\.slack\.com\/huddle/, /\.webex\.com/, /whereby\.com/, /discord\.com\/channels/, /meet\.jit\.si/];
async function inMeeting() {
  try {
    const tabs = await chrome.tabs.query({});
    return tabs.some((t) => {
      const u = t.url || '';
      if (CALL_URL.some((re) => re.test(u))) return true;
      return t.audible && CALL_APPS.some((re) => re.test(u));
    });
  } catch (e) { return false; }
}

// ---------- choosing a move ----------
function pickExercise(s, state, excludeId) {
  const max = DE.LEVELS[s.level] ?? 1;
  let pool = DE.exercises.filter((e) => DE.LEVELS[e.level] <= max);
  if (s.eyeEnabled) pool = pool.filter((e) => e.id !== 'eye-break');
  if (excludeId) pool = pool.filter((e) => e.id !== excludeId);
  const fresh = pool.filter((e) => !(state.recent || []).includes(e.id));
  if (fresh.length >= 2) pool = fresh;
  const focus = s.focus || [];
  const weighted = [];
  pool.forEach((e) => {
    const w = focus.length && e.areas.some((a) => focus.includes(a)) ? 3 : 1;
    for (let i = 0; i < w; i++) weighted.push(e);
  });
  const ex = weighted[Math.floor(Math.random() * weighted.length)] || DE.exercises[0];
  state.recent = [ex.id].concat((state.recent || []).filter((id) => id !== ex.id)).slice(0, 4);
  return ex;
}

// ---------- the minute tick ----------
async function tick() {
  const s = await getSettings();
  const state = await getState();
  const now = Date.now();
  if (!s.enabled || state.pausedUntil > now) return;

  if (!inWorkHours(s)) {
    // Outside work hours: keep timers fresh so the first reminder comes one interval after you start.
    await resetAll(state, s, now);
    await setState(state);
    return;
  }
  const idle = await chrome.idle.queryState(120);
  if (idle !== 'active') return; // you're away – nothing to show

  if (state.showing && now - state.showing.at < 3 * MIN) return; // a card is already up

  let kind = null;
  if (now >= state.nextMoveAt) kind = 'move';
  else if (s.eyeEnabled && now >= state.nextEyeAt) kind = 'eyes';
  else if (now >= state.nextWaterAt) {
    if (isFasting(s)) { state.nextWaterAt = now + s.waterInterval * MIN; await setState(state); return; }
    kind = 'water';
  }
  if (!kind) return;

  if (s.meetingPause && (await inMeeting())) {
    state[NEXT_KEY[kind]] = now + 5 * MIN; // try again in 5 minutes
    await setState(state);
    return;
  }
  await show(kind, s, state);
}

async function show(kind, s, state, opts = {}) {
  s = s || (await getSettings());
  state = state || (await getState());
  const now = Date.now();
  const ex = kind === 'water' ? DE.water : kind === 'eyes' ? DE.getExercise('eye-break') : pickExercise(s, state);
  const day = dayStats(state);
  const payload = {
    kind,
    exerciseId: ex.id,
    settings: { sound: s.sound, position: s.position, typingPause: opts.force ? false : s.typingPause },
    stats: { moves: day.moves, water: day.water, waterGoal: s.waterGoal }
  };
  // Schedule the next one now, so an ignored card doesn't repeat every minute.
  state[NEXT_KEY[kind]] = now + s[INTERVAL_KEY[kind]] * MIN;
  state.showing = { kind, at: now };
  state.pending = payload;
  await setState(state);

  const delivered = await deliverToTab(payload);
  if (!delivered) {
    if (opts.force) openBreakWindow(); // asked for a break on a page we can't draw on (e.g. New Tab)
    else notify(payload, ex, s);
  }
  return payload;
}

async function deliverToTab(payload) {
  try {
    const win = await chrome.windows.getLastFocused({ populate: false });
    if (!win || !win.focused) return false; // you're in another app – use a system notification
    const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
    if (!tab || !tab.id || !/^(https?|file):/.test(tab.url || '')) return false;
    const msg = { type: 'deskease:show', payload };
    try {
      await chrome.tabs.sendMessage(tab.id, msg);
      return true;
    } catch (e) {
      // Page was open before install – inject the script, then retry.
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['exercises.js', 'figure.js', 'card.js', 'content.js'] });
      await chrome.tabs.sendMessage(tab.id, msg);
      return true;
    }
  } catch (e) {
    return false;
  }
}

function notify(payload, ex, s) {
  const titles = { move: 'Time for a quick stretch', eyes: 'Eye break: look far away', water: 'Time for some water' };
  chrome.notifications.create('deskease-' + payload.kind + '-' + Date.now(), {
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: titles[payload.kind],
    message: payload.kind === 'water' ? ex.why : ex.name + ' – ' + ex.how,
    buttons: [{ title: payload.kind === 'water' ? 'I drank a glass' : 'Show me how' }, { title: 'Snooze' }],
    priority: 0,
    silent: !s.sound
  });
}

function openBreakWindow() {
  chrome.windows.create({ url: 'break.html', type: 'popup', width: 380, height: 640, focused: true });
}
chrome.notifications.onClicked.addListener((id) => { chrome.notifications.clear(id); openBreakWindow(); });
chrome.notifications.onButtonClicked.addListener(async (id, idx) => {
  chrome.notifications.clear(id);
  const kind = id.split('-')[1];
  if (idx === 0) {
    if (kind === 'water') await handleAction({ act: 'drank', kind });
    else openBreakWindow();
  } else {
    await handleAction({ act: 'snooze', kind, minutes: kind === 'water' ? 15 : 10 });
  }
});

// ---------- actions from cards / popup ----------
async function handleAction(msg) {
  const s = await getSettings();
  const state = await getState();
  const now = Date.now();
  const day = dayStats(state);
  const kind = msg.kind || 'move';
  let res = { ok: true };
  switch (msg.act) {
    case 'done':
      if (kind === 'eyes') day.eyes++; else day.moves++;
      state[NEXT_KEY[kind]] = now + s[INTERVAL_KEY[kind]] * MIN;
      state.showing = null;
      res = { moves: kind === 'eyes' ? day.eyes : day.moves };
      break;
    case 'drank':
      day.water++;
      if (kind === 'water') { state.nextWaterAt = now + s.waterInterval * MIN; state.showing = null; }
      res = { water: day.water, waterGoal: s.waterGoal };
      break;
    case 'undoWater':
      day.water = Math.max(0, day.water - 1);
      res = { water: day.water };
      break;
    case 'snooze':
      state[NEXT_KEY[kind]] = now + (msg.minutes || 10) * MIN;
      state.showing = null;
      break;
    case 'skip':
      day.skipped++;
      state[NEXT_KEY[kind]] = now + s[INTERVAL_KEY[kind]] * MIN;
      state.showing = null;
      break;
    case 'another': {
      const ex = pickExercise(s, state, msg.exerciseId);
      res = { exercise: ex.id };
      break;
    }
  }
  pruneStats(state);
  await setState(state);
  return res;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (!msg || !msg.type) return null;
    if (msg.type === 'deskease:action') return handleAction(msg);
    if (msg.type === 'deskease:breakNow') {
      const p = await show(msg.kind || 'move', null, null, { force: true });
      return { ok: true, payload: p };
    }
    if (msg.type === 'deskease:pending') {
      const state = await getState();
      const s = await getSettings();
      const day = dayStats(state);
      const p = state.pending || { kind: 'move', exerciseId: 'shoulder-rolls', settings: {} };
      p.stats = { moves: day.moves, water: day.water, waterGoal: s.waterGoal };
      p.settings = Object.assign({}, p.settings, { sound: s.sound, position: 'right' });
      return p;
    }
    if (msg.type === 'deskease:status') {
      const s = await getSettings();
      const state = await getState();
      dayStats(state);
      return { settings: s, state, now: Date.now(), inWork: inWorkHours(s), fasting: isFasting(s) };
    }
    if (msg.type === 'deskease:pause') {
      const state = await getState();
      state.pausedUntil = msg.minutes ? Date.now() + msg.minutes * MIN : 0;
      if (!msg.minutes) { const s = await getSettings(); await resetAll(state, s); }
      await setState(state);
      return { ok: true };
    }
    return null;
  })().then(sendResponse);
  return true;
});

// Make sure the minute alarm exists whenever the worker wakes up.
chrome.alarms.get('tick', (a) => { if (!a) init(); });
