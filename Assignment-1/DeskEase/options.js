const DE = self.DeskEase;
const $ = (id) => document.getElementById(id);
document.getElementById('logo').innerHTML = DE.ICONS.leaf;

const LEVEL_INFO = {
  invisible: [DE.ICONS.eyeoff, 'Invisible', 'Under-the-desk moves and breathing. Nobody will notice.'],
  subtle: [DE.ICONS.eye, 'Subtle', 'Small seated moves that look like adjusting your posture.'],
  free: [DE.ICONS.person, 'Free', 'Standing stretches and walks – great at home.']
};
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

$('levels').innerHTML = Object.keys(LEVEL_INFO).map((k) => {
  const [icon, name, desc] = LEVEL_INFO[k];
  const count = DE.exercises.filter((e) => DE.LEVELS[e.level] <= DE.LEVELS[k]).length;
  return '<label class="level"><input type="radio" name="level" value="' + k + '"><b>' + icon + name + '</b><small>' + desc + '<br>' + count + ' moves</small></label>';
}).join('');
$('areas').innerHTML = Object.keys(DE.AREAS).map((k) =>
  '<label class="pick"><input type="checkbox" name="focus" value="' + k + '"><span>' + DE.AREAS[k] + '</span></label>').join('');
$('days').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((d) =>
  '<label class="pick"><input type="checkbox" name="day" value="' + d + '"><span>' + DAY_NAMES[d] + '</span></label>').join('');

const SIMPLE = ['moveInterval', 'waterInterval', 'waterGoal', 'eyeInterval', 'eyeEnabled', 'meetingPause', 'typingPause',
  'workHoursEnabled', 'workStart', 'workEnd', 'ramadanMode', 'fastStart', 'fastEnd', 'position', 'sound'];
const NUMERIC = ['moveInterval', 'waterInterval', 'waterGoal', 'eyeInterval'];

let settings = {};

function syncVisibility() {
  $('workRow').style.display = $('daysRow').style.display = settings.workHoursEnabled ? '' : 'none';
  $('fastRow').style.display = settings.ramadanMode ? '' : 'none';
}

async function load() {
  const res = await chrome.runtime.sendMessage({ type: 'deskease:status' });
  settings = res.settings;
  SIMPLE.forEach((k) => {
    const el = $(k);
    if (el.type === 'checkbox') el.checked = !!settings[k];
    else el.value = settings[k];
  });
  document.querySelectorAll('input[name=level]').forEach((i) => (i.checked = i.value === settings.level));
  document.querySelectorAll('input[name=focus]').forEach((i) => (i.checked = settings.focus.includes(i.value)));
  document.querySelectorAll('input[name=day]').forEach((i) => (i.checked = settings.workDays.includes(Number(i.value))));
  syncVisibility();
}

let toastT;
async function save() {
  SIMPLE.forEach((k) => {
    const el = $(k);
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (NUMERIC.includes(k)) v = Math.max(1, Number(v) || 1);
    settings[k] = v;
  });
  settings.level = (document.querySelector('input[name=level]:checked') || {}).value || 'subtle';
  settings.focus = [...document.querySelectorAll('input[name=focus]:checked')].map((i) => i.value);
  settings.workDays = [...document.querySelectorAll('input[name=day]:checked')].map((i) => Number(i.value));
  await chrome.storage.sync.set({ settings });
  syncVisibility();
  const t = $('toast');
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 1200);
}

document.addEventListener('change', save);
load();
