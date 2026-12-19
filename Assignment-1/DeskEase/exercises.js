/* DeskEase – exercise library.
 * Each move is described as key poses of a simple skeleton. figure.js turns
 * the poses into a smooth SVG motion graphic. No DOM access here, so the
 * background service worker can import this file too.
 */
(function (root) {
  const DE = (root.DeskEase = root.DeskEase || {});

  // ---------- pose helpers ----------
  const P = (base, over) => Object.assign({}, base, over || {});
  const shift = (pose, keys, dx, dy, k = 1) => {
    const o = Object.assign({}, pose);
    keys.forEach((key) => {
      if (o[key]) o[key] = [o[key][0] + dx * k, o[key][1] + dy * k];
    });
    return o;
  };
  // Mirror a front-view pose around the centre line (x = 120), swapping sides.
  const mirror = (pose) => {
    const o = {};
    Object.keys(pose).forEach((key) => {
      const v = pose[key];
      let nk = key;
      if (/L$/.test(key)) nk = key.slice(0, -1) + 'R';
      else if (/R$/.test(key)) nk = key.slice(0, -1) + 'L';
      o[nk] = [240 - v[0], v[1]];
    });
    return o;
  };
  const r = (n) => Math.round(n * 10) / 10;

  // ---------- base skeletons (viewBox 0 0 240 180, ground at y=168) ----------
  // Side view, sitting, facing right. L = near side, R = far side.
  const SIDE = {
    head: [104, 36], neck: [100, 50],
    shL: [98, 60], shR: [97, 60],
    elL: [106, 86], elR: [102, 86],
    haL: [128, 100], haR: [124, 100],
    pelvis: [92, 106], hipL: [92, 106], hipR: [91, 106],
    knL: [140, 108], knR: [136, 108],
    anL: [142, 160], anR: [138, 160],
    toL: [160, 165], toR: [156, 165]
  };
  // Front view, sitting.
  const FRONT = {
    head: [120, 42], neck: [120, 58],
    shL: [104, 66], shR: [136, 66],
    elL: [99, 90], elR: [141, 90],
    haL: [107, 110], haR: [133, 110],
    pelvis: [120, 108], hipL: [112, 112], hipR: [128, 112],
    knL: [107, 126], knR: [133, 126],
    anL: [106, 162], anR: [134, 162],
    toL: [101, 166], toR: [139, 166]
  };
  // Front view, standing.
  const STAND = {
    head: [120, 46], neck: [120, 60],
    shL: [105, 67], shR: [135, 67],
    elL: [100, 89], elR: [140, 89],
    haL: [99, 109], haR: [141, 109],
    pelvis: [120, 106], hipL: [113, 108], hipR: [127, 108],
    knL: [113, 137], knR: [127, 137],
    anL: [113, 164], anR: [127, 164],
    toL: [108, 167], toR: [132, 167]
  };
  const UPPER = ['head', 'neck', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR'];

  // ---------- frame builders ----------
  const holdFrames = (a, b, dur) => [
    { t: 0, p: a }, { t: 0.3, p: b }, { t: 0.7, p: b }, { t: 1, p: a }
  ];
  const twoSided = (base, left, right) => [
    { t: 0, p: base }, { t: 0.15, p: left }, { t: 0.4, p: left }, { t: 0.5, p: base },
    { t: 0.65, p: right }, { t: 0.9, p: right }, { t: 1, p: base }
  ];

  // Ankle circles – toe traces an ellipse around the ankle.
  const ankleBase = P(SIDE, { knL: [140, 104], anL: [160, 148], toL: [176, 146] });
  const ankleFrames = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ankleFrames.push({
      t: i / 12,
      p: P(ankleBase, { toL: [r(168 + 9 * Math.cos(a)), r(149 + 14 * Math.sin(a))] })
    });
  }

  // Shoulder rolls – shoulders travel up, back, down, forward.
  const rollFrames = [];
  for (let i = 0; i <= 12; i++) {
    const th = (i / 12) * Math.PI * 2;
    const dx = -5 * Math.sin(th), dy = -5 * Math.cos(th);
    let p = shift(SIDE, ['shL', 'shR'], dx, dy);
    p = shift(p, ['elL', 'elR'], dx, dy, 0.7);
    p = shift(p, ['neck'], dx, dy, 0.25);
    p.shL = p.shL.map(r); p.shR = p.shR.map(r); p.elL = p.elL.map(r); p.elR = p.elR.map(r); p.neck = p.neck.map(r);
    rollFrames.push({ t: i / 12, p });
  }

  // Wrist stretch
  const wristNeutral = P(SIDE, {
    elL: [118, 64], haL: [140, 64], fiL: [152, 64],
    elR: [104, 86], haR: [124, 100], fiR: [131, 101]
  });
  const wristUp = P(wristNeutral, {
    fiL: [139, 52], elR: [117, 76], haR: [141, 55], fiR: [146, 51]
  });
  const wristDown = P(wristNeutral, {
    fiL: [142, 76], elR: [118, 82], haR: [143, 70], fiR: [149, 76]
  });

  // Walking (side, standing)
  const WALK = {
    head: [118, 40], neck: [116, 54], shL: [115, 62], shR: [114, 62],
    pelvis: [112, 106], hipL: [112, 106], hipR: [111, 106]
  };
  const walkA = P(WALK, {
    knL: [123, 134], anL: [131, 160], toL: [147, 164],
    knR: [103, 135], anR: [95, 156], toR: [108, 166],
    elL: [107, 84], haL: [99, 102], elR: [122, 84], haR: [135, 95]
  });
  const walkMid1 = P(WALK, {
    knL: [114, 135], anL: [112, 163], toL: [128, 166],
    knR: [119, 131], anR: [110, 154], toR: [124, 157],
    elL: [113, 86], haL: [114, 105], elR: [116, 86], haR: [119, 105]
  });
  const walkB = P(WALK, {
    knR: [123, 134], anR: [131, 160], toR: [147, 164],
    knL: [103, 135], anL: [95, 156], toL: [108, 166],
    elR: [107, 84], haR: [99, 102], elL: [122, 84], haL: [135, 95]
  });
  const walkMid2 = P(WALK, {
    knR: [114, 135], anR: [112, 163], toR: [128, 166],
    knL: [119, 131], anL: [110, 154], toL: [124, 157],
    elR: [113, 86], haR: [114, 105], elL: [116, 86], haL: [119, 105]
  });
  const bob = (p) => shift(p, ['head', 'neck', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'pelvis', 'hipL', 'hipR'], 0, -2);

  // Front poses
  const bellyBase = P(FRONT, { haL: [113, 98], haR: [127, 98], elL: [100, 93], elR: [140, 93] });
  const bellyIn = P(bellyBase, { shL: [104, 64], shR: [136, 64], neck: [120, 57], head: [120, 41], elL: [100, 92], elR: [140, 92] });
  const twistR = P(FRONT, {
    shL: [111, 66], shR: [139, 64], neck: [122, 58], head: [124, 42],
    elL: [114, 92], haL: [130, 121], elR: [149, 90], haR: [149, 72]
  });
  const standReach = P(STAND, { elL: [108, 41], haL: [112, 19], elR: [132, 41], haR: [128, 19], head: [120, 45] });

  // ---------- the library ----------
  DE.LEVELS = { invisible: 0, subtle: 1, free: 2 };
  DE.LEVEL_LABELS = { invisible: 'Invisible', subtle: 'Subtle', free: 'Free' };
  DE.AREAS = {
    neck: 'Neck & shoulders',
    back: 'Back',
    wrists: 'Wrists & hands',
    eyes: 'Eyes',
    legs: 'Legs & circulation',
    stress: 'Stress & tension'
  };

  DE.exercises = [
    {
      id: 'ankle-circles', name: 'Ankle circles', level: 'invisible', areas: ['legs'], seconds: 40,
      how: 'Lift one foot slightly and draw slow circles with your toes – 10 each way, then switch feet.',
      why: 'Moving your ankles helps pump blood back up from your legs. That flow slows down when you sit for a long time.',
      view: 'side', dur: 2.6, calc: 'linear', frames: ankleFrames,
      glow: [160, 148, 20],
      extra: '<ellipse class="de-guide" cx="168" cy="149" rx="16" ry="21"><animate attributeName="stroke-dashoffset" values="0;-28" dur="1s" repeatCount="indefinite"/></ellipse>'
    },
    {
      id: 'calf-raises', name: 'Seated calf raises', level: 'invisible', areas: ['legs'], seconds: 30,
      how: 'Keep your toes on the floor, lift both heels as high as you can, then lower slowly. Repeat 15 times.',
      why: 'Your calf muscles squeeze blood back up toward your heart – sitting still switches this pump off.',
      view: 'side', dur: 2.4,
      frames: holdFrames(SIDE, P(SIDE, { knL: [142, 101], anL: [148, 151], knR: [138, 101], anR: [144, 151] })),
      glow: [145, 132, 22],
      extra: '<g class="de-arrow"><path d="M178 150 L178 132 M172 138 L178 131 L184 138"/><animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.25;0.6;0.75;1" dur="2.4s" repeatCount="indefinite"/></g>'
    },
    {
      id: 'glute-squeeze', name: 'Glute squeeze', level: 'invisible', areas: ['back', 'legs'], seconds: 40,
      how: 'Squeeze your buttock muscles tight, hold for 5 seconds, then relax. Repeat 10 times.',
      why: 'Long sitting makes these muscles “switch off”. Waking them up supports your lower back and hips.',
      view: 'side', dur: 3,
      frames: holdFrames(SIDE, shift(SIDE, UPPER.concat(['pelvis', 'hipL', 'hipR']), 0, -3)),
      glow: [86, 104, 22],
      extra:
        '<circle class="de-ring" cx="84" cy="106" r="6"><animate attributeName="r" values="6;24" dur="1.5s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.8;0" dur="1.5s" repeatCount="indefinite"/></circle>' +
        '<circle class="de-ring" cx="84" cy="106" r="6"><animate attributeName="r" values="6;24" dur="1.5s" begin="0.75s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.8;0" dur="1.5s" begin="0.75s" repeatCount="indefinite"/></circle>'
    },
    {
      id: 'belly-breathing', name: 'Belly breathing', level: 'invisible', areas: ['stress', 'neck'], seconds: 40,
      how: 'Rest a hand on your belly. Breathe in through your nose for 4 seconds so your belly rises, then breathe out slowly for 4.',
      why: 'Slow belly breathing calms your stress response and helps tight neck and shoulder muscles let go.',
      view: 'front', dur: 8,
      frames: [
        { t: 0, p: bellyBase }, { t: 0.45, p: bellyIn }, { t: 0.5, p: bellyIn }, { t: 0.95, p: bellyBase }, { t: 1, p: bellyBase }
      ],
      under:
        '<ellipse class="de-belly" cx="120" cy="96" rx="9" ry="7"><animate attributeName="rx" values="9;16;16;9;9" keyTimes="0;0.45;0.5;0.95;1" dur="8s" repeatCount="indefinite"/><animate attributeName="ry" values="7;12;12;7;7" keyTimes="0;0.45;0.5;0.95;1" dur="8s" repeatCount="indefinite"/></ellipse>',
      extra:
        '<text class="de-svgtext" x="120" y="16" text-anchor="middle">Breathe in<animate attributeName="opacity" values="1;1;0;0;1" keyTimes="0;0.46;0.5;0.96;1" dur="8s" repeatCount="indefinite"/></text>' +
        '<text class="de-svgtext" x="120" y="16" text-anchor="middle" opacity="0">Breathe out<animate attributeName="opacity" values="0;0;1;1;0" keyTimes="0;0.46;0.5;0.96;1" dur="8s" repeatCount="indefinite"/></text>'
    },
    {
      id: 'chin-tuck', name: 'Chin tuck', level: 'subtle', areas: ['neck'], seconds: 30,
      how: 'Sit tall. Gently glide your chin straight back – like making a double chin. Hold 5 seconds. Repeat 8 times.',
      why: 'Screens pull your head forward, which strains your neck. This resets your head back over your shoulders.',
      view: 'side', dur: 3.5,
      frames: holdFrames(SIDE, P(SIDE, { head: [97, 37], neck: [97, 51] })),
      glow: [100, 48, 17],
      extra: '<g class="de-arrow"><path d="M134 36 L118 36 M124 30 L117 36 L124 42"/><animateTransform attributeName="transform" type="translate" values="0 0;-6 0;-6 0;0 0" keyTimes="0;0.3;0.7;1" dur="3.5s" repeatCount="indefinite"/></g>'
    },
    {
      id: 'shoulder-rolls', name: 'Shoulder rolls', level: 'subtle', areas: ['neck', 'stress'], seconds: 30,
      how: 'Slowly roll your shoulders up, back and down in a big smooth circle. 10 times.',
      why: 'Typing keeps your shoulders lifted and tense. Rolling them back releases that tension and resets your posture.',
      view: 'side', dur: 2.4, calc: 'linear', frames: rollFrames,
      glow: [97, 59, 17],
      extra: '<circle class="de-guide" cx="97" cy="59" r="13"><animate attributeName="stroke-dashoffset" values="0;28" dur="1s" repeatCount="indefinite"/></circle>'
    },
    {
      id: 'shoulder-squeeze', name: 'Shoulder blade squeeze', level: 'subtle', areas: ['back', 'neck'], seconds: 40,
      how: 'Sit tall and squeeze your shoulder blades together, as if holding a pencil between them. Hold 5 seconds. Repeat 8 times.',
      why: 'This wakes up the upper-back muscles that weaken when you hunch, and opens up a tight chest.',
      view: 'side', dur: 4,
      frames: holdFrames(SIDE, P(SIDE, { shL: [92, 60], shR: [91, 60], neck: [99, 50], elL: [94, 87], elR: [90, 87], haL: [116, 100], haR: [112, 100] })),
      glow: [89, 66, 18]
    },
    {
      id: 'wrist-stretch', name: 'Wrist stretch', level: 'subtle', areas: ['wrists'], seconds: 60,
      how: 'Stretch one arm out. Gently pull your fingers back for 15 seconds, then down for 15 seconds. Switch hands.',
      why: 'Typing and mouse use keep your forearm muscles tight. Stretching them helps prevent wrist pain and strain.',
      view: 'side', dur: 7,
      frames: [
        { t: 0, p: wristNeutral }, { t: 0.12, p: wristUp }, { t: 0.42, p: wristUp }, { t: 0.5, p: wristNeutral },
        { t: 0.62, p: wristDown }, { t: 0.92, p: wristDown }, { t: 1, p: wristNeutral }
      ],
      glow: [140, 64, 15]
    },
    {
      id: 'eye-break', name: '20-20-20 eye break', level: 'subtle', areas: ['eyes'], seconds: 20,
      how: 'Look at something about 20 feet (6 m) away – a window or the far wall – for 20 seconds. Blink slowly.',
      why: 'Focusing on a close screen keeps your eye muscles working nonstop. Looking far away lets them relax and eases eye strain.',
      view: 'eye'
    },
    {
      id: 'seated-twist', name: 'Seated twist', level: 'subtle', areas: ['back'], seconds: 30,
      how: 'Sit tall, hold the side of your chair and gently turn your upper body. Hold 15 seconds each side, breathing normally.',
      why: 'Sitting still stiffens your spine. A gentle twist restores movement and eases tension in your mid and lower back.',
      view: 'front', dur: 9,
      frames: twoSided(FRONT, twistR, mirror(twistR)),
      glow: [120, 84, 22]
    },
    {
      id: 'neck-tilt', name: 'Side neck stretch', level: 'subtle', areas: ['neck', 'stress'], seconds: 20,
      how: 'Slowly tilt your ear toward your shoulder until you feel a gentle stretch. Hold 10 seconds each side. Keep shoulders relaxed.',
      why: 'Holding your head still for hours tightens the sides of your neck. This releases them and may ease tension headaches.',
      view: 'front', dur: 8,
      frames: twoSided(FRONT, P(FRONT, { head: [112, 44] }), P(FRONT, { head: [128, 44] })),
      glow: [120, 60, 17]
    },
    {
      id: 'stand-reach', name: 'Stand & reach', level: 'free', areas: ['back', 'legs'], seconds: 40,
      how: 'Stand up, reach both arms overhead and stretch tall for 10 seconds. Breathe deeply, then sit back down. Repeat 3 times.',
      why: 'Sitting shortens the muscles at the front of your hips. Standing and stretching tall reverses that and gets your blood moving.',
      view: 'front', dur: 7,
      frames: [
        { t: 0, p: FRONT }, { t: 0.18, p: STAND }, { t: 0.26, p: STAND }, { t: 0.42, p: standReach },
        { t: 0.68, p: standReach }, { t: 0.8, p: STAND }, { t: 0.88, p: STAND }, { t: 1, p: FRONT }
      ],
      glow: [120, 80, 26]
    },
    {
      id: 'walk-break', name: 'Walk & refill', level: 'free', areas: ['legs', 'stress'], seconds: 120,
      how: 'Stand up and take a short walk – refill your water bottle, or walk over to a colleague instead of messaging them.',
      why: 'A few minutes of walking boosts circulation, wakes up your mind, and breaks up long stretches of sitting.',
      view: 'side', chair: false, dur: 1.2, calc: 'linear',
      frames: [
        { t: 0, p: walkA }, { t: 0.25, p: bob(walkMid1) }, { t: 0.5, p: walkB }, { t: 0.75, p: bob(walkMid2) }, { t: 1, p: walkA }
      ],
      under: '<path class="de-ground-dash" d="M20 168 L220 168"><animate attributeName="stroke-dashoffset" values="0;36" dur="1.2s" repeatCount="indefinite"/></path>',
      extra:
        '<g class="de-drop-float"><path class="de-water" d="M186 44 C186 44 176 56 176 62 A10 10 0 0 0 196 62 C196 56 186 44 186 44 Z"/>' +
        '<animateTransform attributeName="transform" type="translate" values="0 0;0 -5;0 0" dur="2.4s" repeatCount="indefinite"/></g>'
    }
  ];

  // Special cards
  DE.water = {
    id: 'water', name: 'Time for some water', level: 'invisible', areas: [], view: 'water',
    how: 'Take a few sips – or refill your bottle and turn it into a mini walk.',
    why: 'Even mild dehydration can leave you tired, unfocused and headachy. Small, regular sips keep your energy steady.'
  };

  DE.getExercise = (id) => (id === 'water' ? DE.water : DE.exercises.find((e) => e.id === id));
})(typeof self !== 'undefined' ? self : this);
