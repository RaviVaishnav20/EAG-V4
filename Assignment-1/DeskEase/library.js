const DE = self.DeskEase;
const $ = (id) => document.getElementById(id);
$('figcss').textContent = DE.figureCSS;
$('logo').innerHTML = DE.ICONS.leaf;
if (new URLSearchParams(location.search).get('welcome')) $('welcome').classList.add('on');

const LEVEL_ICON = { invisible: DE.ICONS.eyeoff, subtle: DE.ICONS.eye, free: DE.ICONS.person };
let filter = 'all';

function renderFilters() {
  const opts = [['all', 'All moves']].concat(Object.keys(DE.LEVELS).map((k) => [k, DE.LEVEL_LABELS[k]]), Object.keys(DE.AREAS).map((k) => ['area:' + k, DE.AREAS[k]]));
  $('filters').innerHTML = opts.map(([k, l]) => '<button data-f="' + k + '" class="' + (k === filter ? 'on' : '') + '">' + l + '</button>').join('');
}

function renderGrid() {
  const list = DE.exercises.filter((e) => filter === 'all' || e.level === filter || (filter.startsWith('area:') && e.areas.includes(filter.slice(5))));
  $('grid').innerHTML = list.map((e) =>
    '<article class="card move"><div class="stage">' + DE.renderFigure(e) + '</div><div class="info">' +
    '<h3>' + e.name + '<span class="badge">' + LEVEL_ICON[e.level] + DE.LEVEL_LABELS[e.level] + '</span></h3>' +
    '<div class="meta"><span class="chip">' + (e.seconds >= 60 ? Math.round(e.seconds / 60) + ' min' : e.seconds + ' sec') + '</span>' +
    e.areas.map((a) => '<span class="chip">' + DE.AREAS[a] + '</span>').join('') + '</div>' +
    '<p>' + e.how + '</p><div class="why"><b>Why it helps:</b> ' + e.why + '</div>' +
    '<button class="btn primary" data-try="' + e.id + '">Try it now</button></div></article>').join('');
}

let demoHost = null;
function demo(kind, id) {
  if (demoHost) demoHost.remove();
  demoHost = document.createElement('div');
  $('demo').appendChild(demoHost);
  const shadow = demoHost.attachShadow({ mode: 'open' });
  DE.createCard(shadow, {
    kind, exercise: DE.getExercise(id), demo: true,
    stats: { moves: 0, water: 3, waterGoal: 8 },
    settings: { sound: false, position: 'right' },
    onAction: (act, data) => {
      if (act === 'another') {
        const pool = DE.exercises.filter((e) => e.id !== data.exerciseId);
        return { exercise: pool[Math.floor(Math.random() * pool.length)].id };
      }
      if (act === 'drank') return { water: 4, waterGoal: 8 };
      return null;
    },
    onClose: () => { if (demoHost) demoHost.remove(); demoHost = null; }
  });
}

document.addEventListener('click', (e) => {
  const f = e.target.closest('[data-f]');
  if (f) { filter = f.dataset.f; renderFilters(); renderGrid(); return; }
  const t = e.target.closest('[data-try]');
  if (t) demo(t.dataset.try === 'eye-break' ? 'eyes' : 'move', t.dataset.try);
});
$('tryWater').addEventListener('click', () => demo('water', 'water'));

renderFilters();
renderGrid();
