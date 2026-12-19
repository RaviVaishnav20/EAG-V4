const DE = self.DeskEase;
const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

$('logo').innerHTML = DE.ICONS.leaf;

async function render() {
  const st = await send({ type: 'deskease:status' });
  if (!st) return;
  const { settings: s, state, now } = st;
  $('enabled').checked = s.enabled;

  const t = state.stats[dayKey(new Date())] || { moves: 0, water: 0 };
  $('moves').textContent = t.moves;
  $('water').textContent = t.water;
  $('waterLabel').textContent = 'of ' + s.waterGoal + ' glasses';

  // streak: consecutive days with at least one move (today counts if done)
  let streak = 0;
  const d = new Date();
  if (!(state.stats[dayKey(d)] || {}).moves) d.setDate(d.getDate() - 1);
  while ((state.stats[dayKey(d)] || {}).moves > 0) { streak++; d.setDate(d.getDate() - 1); }
  $('streak').textContent = streak;

  // hero
  const paused = state.pausedUntil > now;
  const total = s.moveInterval * 60000;
  const left = Math.max(0, (state.nextMoveAt || now) - now);
  let mins = Math.ceil(left / 60000), title = 'Next stretch', sub = 'in about ' + mins + ' min', frac = 1 - left / total;
  if (!s.enabled) { title = 'Reminders are off'; sub = 'Switch on to get gentle breaks'; mins = '–'; frac = 0; }
  else if (paused) { title = 'Paused'; sub = 'Back at ' + clock(state.pausedUntil); mins = '‖'; frac = 0; }
  else if (!st.inWork) { title = 'Outside work hours'; sub = 'Reminders start at ' + s.workStart; mins = '☾'; frac = 0; }
  else if (left === 0) { sub = 'any moment now'; }
  $('heroTitle').textContent = title;
  $('heroSub').textContent = sub + (st.fasting ? ' · Ramadan mode: water reminders paused' : '');
  $('mins').innerHTML = typeof mins === 'number' ? mins + '<small>min</small>' : mins;
  $('prog').style.strokeDashoffset = String(207.3 * (1 - Math.min(1, Math.max(0, frac))));

  $('pause').textContent = paused ? 'Resume' : 'Pause 1 hour';
  $('pause').dataset.paused = paused ? '1' : '';

  // week chart
  const days = [], letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  for (let i = 6; i >= 0; i--) { const x = new Date(); x.setDate(x.getDate() - i); days.push(x); }
  const vals = days.map((x) => (state.stats[dayKey(x)] || {}).moves || 0);
  const max = Math.max(4, ...vals);
  $('bars').innerHTML = days.map((x, i) =>
    '<div class="bar' + (i === 6 ? ' today' : '') + '" title="' + vals[i] + ' moves"><i style="height:' + Math.round((vals[i] / max) * 46 + 4) + 'px"></i><span>' + letters[x.getDay()] + '</span></div>').join('');
  $('weekTotal').textContent = vals.reduce((a, b) => a + b, 0) + ' total';
}

$('enabled').addEventListener('change', async (e) => {
  const { settings } = await chrome.storage.sync.get('settings');
  await chrome.storage.sync.set({ settings: Object.assign({}, settings, { enabled: e.target.checked }) });
  render();
});
$('waterPlus').addEventListener('click', async () => { await send({ type: 'deskease:action', act: 'drank', kind: 'popup' }); render(); });
$('waterMinus').addEventListener('click', async () => { await send({ type: 'deskease:action', act: 'undoWater' }); render(); });
$('breakNow').addEventListener('click', async () => { await send({ type: 'deskease:breakNow', kind: 'move' }); window.close(); });
$('pause').addEventListener('click', async (e) => {
  await send({ type: 'deskease:pause', minutes: e.target.dataset.paused ? 0 : 60 });
  render();
});
$('settings').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });

render();
setInterval(render, 15000);
