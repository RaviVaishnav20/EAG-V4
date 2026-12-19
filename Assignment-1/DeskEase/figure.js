/* DeskEase – motion-graphics engine.
 * Turns key poses into an animated SVG (SMIL), plus hand-made scenes for
 * the eye break and the water reminder. Returns plain strings – no DOM.
 */
(function (root) {
  const DE = (root.DeskEase = root.DeskEase || {});
  let uid = 0;

  const pt = (p) => p[0] + ' ' + p[1];
  const SEGMENTS = {
    armL: ['shL', 'elL', 'haL', 'fiL'],
    armR: ['shR', 'elR', 'haR', 'fiR'],
    legL: ['hipL', 'knL', 'anL', 'toL'],
    legR: ['hipR', 'knR', 'anR', 'toR']
  };

  function segPath(pose, keys) {
    const pts = keys.filter((k) => pose[k]).map((k) => pose[k]);
    return 'M' + pts.map(pt).join(' L');
  }
  function torsoPath(p) {
    return 'M' + pt(p.shL) + ' L' + pt(p.neck) + ' L' + pt(p.shR) +
      ' M' + pt(p.neck) + ' L' + pt(p.pelvis) +
      ' M' + pt(p.hipL) + ' L' + pt(p.pelvis) + ' L' + pt(p.hipR);
  }

  function animAttrs(ex) {
    const times = ex.frames.map((f) => f.t).join(';');
    let a = ' dur="' + ex.dur + 's" repeatCount="indefinite" keyTimes="' + times + '"';
    if (ex.calc === 'linear') {
      a += ' calcMode="linear"';
    } else {
      const splines = ex.frames.slice(1).map(() => '0.45 0 0.55 1').join(';');
      a += ' calcMode="spline" keySplines="' + splines + '"';
    }
    return a;
  }

  // A path whose "d" morphs through every frame.
  function animPath(ex, cls, fn) {
    const ds = ex.frames.map((f) => fn(f.p));
    const same = ds.every((d) => d === ds[0]);
    if (same) return '<path class="' + cls + '" d="' + ds[0] + '"/>';
    return '<path class="' + cls + '" d="' + ds[0] + '"><animate attributeName="d" values="' + ds.join(';') + '"' + animAttrs(ex) + '/></path>';
  }
  function animHead(ex, r) {
    const xs = ex.frames.map((f) => f.p.head[0]);
    const ys = ex.frames.map((f) => f.p.head[1]);
    let s = '<circle class="de-head" cx="' + xs[0] + '" cy="' + ys[0] + '" r="' + r + '">';
    if (!xs.every((x) => x === xs[0])) s += '<animate attributeName="cx" values="' + xs.join(';') + '"' + animAttrs(ex) + '/>';
    if (!ys.every((y) => y === ys[0])) s += '<animate attributeName="cy" values="' + ys.join(';') + '"' + animAttrs(ex) + '/>';
    return s + '</circle>';
  }

  const CHAIR = {
    side: '<path class="de-chair" d="M60 50 L64 112 L122 112 M68 112 L68 166 M117 112 L117 166"/>',
    front: '<rect class="de-chair-back" x="91" y="52" width="58" height="62" rx="10"/><path class="de-chair" d="M86 116 L154 116 M92 116 L92 166 M148 116 L148 166"/>'
  };

  function glow(id, g) {
    if (!g) return '';
    const [x, y, rad] = g;
    return '<circle cx="' + x + '" cy="' + y + '" r="' + rad + '" fill="url(#' + id + ')">' +
      '<animate attributeName="r" values="' + rad * 0.75 + ';' + rad + ';' + rad * 0.75 + '" dur="2.2s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values="0.55;1;0.55" dur="2.2s" repeatCount="indefinite"/></circle>';
  }

  function svgOpen(id, label) {
    return '<svg class="de-fig" viewBox="0 0 240 180" role="img" aria-label="' + label + '" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><radialGradient id="' + id + '"><stop offset="0%" class="de-glow-stop" stop-opacity="0.85"/><stop offset="100%" class="de-glow-stop" stop-opacity="0"/></radialGradient></defs>';
  }

  function figureSVG(ex) {
    const id = 'deg' + ++uid;
    const headR = ex.view === 'front' ? 12 : 12;
    let s = svgOpen(id, 'Animation: ' + ex.name);
    s += '<path class="de-ground" d="M24 168 L216 168"/>';
    s += ex.under || '';
    s += glow(id, ex.glow);
    if (ex.chair !== false) s += CHAIR[ex.view] || '';
    // far limbs first, then torso, head, near limbs
    s += animPath(ex, 'de-limb de-far', (p) => segPath(p, SEGMENTS.armR));
    s += animPath(ex, 'de-limb de-far', (p) => segPath(p, SEGMENTS.legR));
    if (ex.view === 'front') {
      // In front view both sides are visible – draw them at full strength.
      s = s.replace(/de-limb de-far/g, 'de-limb');
    }
    s += animPath(ex, 'de-torso', torsoPath);
    s += animHead(ex, headR);
    s += animPath(ex, 'de-limb', (p) => segPath(p, SEGMENTS.legL));
    s += animPath(ex, 'de-limb', (p) => segPath(p, SEGMENTS.armL));
    s += ex.extra || '';
    return s + '</svg>';
  }

  function eyeSVG() {
    const id = 'deg' + ++uid;
    const eye = 'M30 92 Q62 62 94 92 Q62 122 30 92 Z';
    return svgOpen(id, 'Animation: look far away') +
      '<defs><clipPath id="' + id + 'c"><path d="' + eye + '"/></clipPath></defs>' +
      // distant scene
      '<circle class="de-sun" cx="206" cy="52" r="10"><animate attributeName="r" values="10;12;10" dur="4s" repeatCount="indefinite"/></circle>' +
      '<path class="de-hill2" d="M150 132 L176 98 L194 118 L208 104 L232 132 Z"/>' +
      '<path class="de-hill" d="M140 132 Q170 116 196 126 T236 128 L236 134 L140 134 Z"/>' +
      '<path class="de-tree" d="M168 132 L168 118"/><circle class="de-hill2" cx="168" cy="112" r="8"/>' +
      // sight line
      '<path class="de-sight" d="M100 92 L176 110"><animate attributeName="stroke-dashoffset" values="0;-20" dur="0.9s" repeatCount="indefinite"/></path>' +
      '<text class="de-svgtext" x="140" y="88" text-anchor="middle">20 ft · 6 m</text>' +
      // eye
      '<path class="de-eye-white" d="' + eye + '"/>' +
      '<g clip-path="url(#' + id + 'c)">' +
      '<g><circle class="de-iris" cx="62" cy="92" r="14"/><circle class="de-pupil" cx="62" cy="92" r="6"><animate attributeName="r" values="6;4.5;4.5;6" keyTimes="0;0.3;0.8;1" dur="6s" repeatCount="indefinite"/></circle><circle fill="#fff" cx="66" cy="87" r="2.5"/>' +
      '<animateTransform attributeName="transform" type="translate" values="0 0;10 3;10 3;0 0" keyTimes="0;0.25;0.85;1" dur="6s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0 0 1 1;0.45 0 0.55 1"/></g>' +
      '<rect class="de-lid" x="26" y="58" width="72" height="0"><animate attributeName="height" values="0;0;36;0;0" keyTimes="0;0.55;0.6;0.65;1" dur="6s" repeatCount="indefinite"/></rect>' +
      '<rect class="de-lid" x="26" y="126" width="72" height="0"><animate attributeName="y" values="126;126;92;126;126" keyTimes="0;0.55;0.6;0.65;1" dur="6s" repeatCount="indefinite"/><animate attributeName="height" values="0;0;34;0;0" keyTimes="0;0.55;0.6;0.65;1" dur="6s" repeatCount="indefinite"/></rect>' +
      '</g>' +
      '<path class="de-eye-line" d="' + eye + '"/>' +
      '<path class="de-ground" d="M24 150 L216 150"/>' +
      '</svg>';
  }

  function waterSVG() {
    const id = 'deg' + ++uid;
    const glass = 'M84 44 L156 44 L147 154 Q146 162 138 162 L102 162 Q94 162 93 154 Z';
    const wave = 'M20 0 Q35 -6 50 0 T80 0 T110 0 T140 0 T170 0 T200 0 T230 0 L230 120 L20 120 Z';
    return svgOpen(id, 'Animation: a glass filling with water') +
      '<defs><clipPath id="' + id + 'c"><path d="' + glass + '"/></clipPath></defs>' +
      '<path class="de-ground" d="M40 168 L200 168"/>' +
      '<ellipse class="de-shadow" cx="120" cy="166" rx="34" ry="3"/>' +
      '<g clip-path="url(#' + id + 'c)">' +
      '<g><path class="de-water2" d="' + wave + '" transform="translate(-30 0)"><animateTransform attributeName="transform" type="translate" values="-60 0;0 0" dur="3s" repeatCount="indefinite"/></path>' +
      '<animateTransform attributeName="transform" type="translate" values="0 150;0 82;0 82;0 150" keyTimes="0;0.4;0.9;1" dur="7s" repeatCount="indefinite" calcMode="spline" keySplines="0.3 0 0.4 1;0 0 1 1;0.6 0 1 1"/></g>' +
      '<g><path class="de-water" d="' + wave + '"><animateTransform attributeName="transform" type="translate" values="0 0;-60 0" dur="2.2s" repeatCount="indefinite"/></path>' +
      '<animateTransform attributeName="transform" type="translate" values="0 154;0 86;0 86;0 154" keyTimes="0;0.4;0.9;1" dur="7s" repeatCount="indefinite" calcMode="spline" keySplines="0.3 0 0.4 1;0 0 1 1;0.6 0 1 1"/></g>' +
      '<circle class="de-bubble" cx="108" cy="150" r="2.5"><animate attributeName="cy" values="158;96" dur="2.6s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="2.6s" repeatCount="indefinite"/></circle>' +
      '<circle class="de-bubble" cx="130" cy="150" r="2"><animate attributeName="cy" values="158;100" dur="3.2s" begin="1s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="3.2s" begin="1s" repeatCount="indefinite"/></circle>' +
      '</g>' +
      '<path class="de-glass" d="' + glass + '"/>' +
      '<path class="de-shine" d="M96 56 L102 140"/>' +
      // falling drops
      '<path class="de-water" d="M120 0 C120 0 113 9 113 13 A7 7 0 0 0 127 13 C127 9 120 0 120 0 Z"><animateTransform attributeName="transform" type="translate" values="0 6;0 70" dur="1.4s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.8;1" dur="1.4s" repeatCount="indefinite"/></path>' +
      '</svg>';
  }

  DE.renderFigure = function (ex) {
    if (!ex) return '';
    if (ex.view === 'eye') return eyeSVG();
    if (ex.view === 'water') return waterSVG();
    return figureSVG(ex);
  };

  // Shared figure styles (used inside the card's shadow root and on pages).
  DE.figureCSS = `
  .de-fig{width:100%;height:100%;display:block;overflow:visible}
  .de-fig .de-limb,.de-fig .de-torso{fill:none;stroke:var(--de-body);stroke-linecap:round;stroke-linejoin:round}
  .de-fig .de-limb{stroke-width:8}
  .de-fig .de-torso{stroke-width:11}
  .de-fig .de-far{stroke:var(--de-body-far)}
  .de-fig .de-head{fill:var(--de-body)}
  .de-fig .de-chair{fill:none;stroke:var(--de-chair);stroke-width:6;stroke-linecap:round;stroke-linejoin:round}
  .de-fig .de-chair-back{fill:var(--de-chair-fill);stroke:var(--de-chair);stroke-width:4}
  .de-fig .de-ground{stroke:var(--de-line);stroke-width:3;stroke-linecap:round}
  .de-fig .de-ground-dash{stroke:var(--de-chair);stroke-width:3;stroke-dasharray:14 22;stroke-linecap:round}
  .de-fig .de-glow-stop{stop-color:var(--de-glow)}
  .de-fig .de-guide{fill:none;stroke:var(--de-glow);stroke-width:2.5;stroke-dasharray:5 9;stroke-linecap:round}
  .de-fig .de-ring{fill:none;stroke:var(--de-glow);stroke-width:2.5}
  .de-fig .de-arrow path{fill:none;stroke:var(--de-glow);stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round}
  .de-fig .de-belly{fill:var(--de-glow);opacity:.35}
  .de-fig .de-svgtext{font:600 11px/1 system-ui,-apple-system,"Segoe UI",sans-serif;fill:var(--de-muted);letter-spacing:.02em}
  .de-fig .de-eye-white{fill:var(--de-eye-white)}
  .de-fig .de-eye-line{fill:none;stroke:var(--de-body);stroke-width:4;stroke-linejoin:round}
  .de-fig .de-iris{fill:var(--de-accent)}
  .de-fig .de-pupil{fill:#0f172a}
  .de-fig .de-lid{fill:var(--de-skin)}
  .de-fig .de-sight{stroke:var(--de-glow);stroke-width:2.5;stroke-dasharray:4 6;stroke-linecap:round}
  .de-fig .de-sun{fill:var(--de-glow);opacity:.8}
  .de-fig .de-hill{fill:var(--de-accent);opacity:.55}
  .de-fig .de-hill2{fill:var(--de-accent);opacity:.3}
  .de-fig .de-tree{stroke:var(--de-chair);stroke-width:3}
  .de-fig .de-water{fill:var(--de-water)}
  .de-fig .de-water2{fill:var(--de-water);opacity:.45}
  .de-fig .de-glass{fill:none;stroke:var(--de-body);stroke-width:4;stroke-linejoin:round}
  .de-fig .de-shine{stroke:#fff;stroke-width:4;stroke-linecap:round;opacity:.5}
  .de-fig .de-bubble{fill:#fff}
  .de-fig .de-shadow{fill:var(--de-line)}
  `;

  DE.themeCSS = `
  --de-accent:#0d9488;--de-accent-strong:#0f766e;--de-accent-soft:#ccfbf1;
  --de-body:#1e3a5f;--de-body-far:#9fb3c8;--de-skin:#f1d3b3;
  --de-chair:#b6c2cf;--de-chair-fill:#eef2f6;--de-line:#e2e8f0;
  --de-glow:#fb7185;--de-water:#38bdf8;--de-eye-white:#fff;
  --de-bg:#ffffff;--de-bg2:#f6fbfa;--de-text:#0f172a;--de-muted:#64748b;--de-border:#e5ebf0;
  `;
  DE.themeDarkCSS = `
  --de-accent:#2dd4bf;--de-accent-strong:#5eead4;--de-accent-soft:#134e4a;
  --de-body:#e2e8f0;--de-body-far:#64748b;--de-skin:#c9a27e;
  --de-chair:#475569;--de-chair-fill:#1e293b;--de-line:#334155;
  --de-glow:#fb7185;--de-water:#38bdf8;--de-eye-white:#f8fafc;
  --de-bg:#0f172a;--de-bg2:#132033;--de-text:#f1f5f9;--de-muted:#94a3b8;--de-border:#1f2d40;
  `;
})(typeof self !== 'undefined' ? self : this);
