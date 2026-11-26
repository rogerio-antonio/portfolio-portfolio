(function () {
  'use strict';

  var host = document.getElementById('viewer');
  var errorBox = document.getElementById('viewer-error');

  function fail(msg) { errorBox.textContent = msg; errorBox.hidden = false; }

  if (typeof THREE === 'undefined' || !THREE.OrbitControls) {
    fail('Não foi possível carregar o visualizador 3D. Verifique a conexão e recarregue a página.');
    return;
  }

  // ---------- Dados simulados (semente fixa: o resultado é sempre o mesmo) ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var rnd = mulberry32(20261127);

  var HALF = 40, STEP = 0.5, CELL = STEP * STEP;
  var CONTOUR = 1.15, RING_OUT = 1.45;   // contorno desenhado ao redor da pilha e faixa usada para ajustar a base

  function ground(x, z) {
    return 0.03 * x + 0.02 * z + 0.25 * Math.sin(x / 9) * Math.cos(z / 11);
  }
  var piles = [
    { x: -6, z: 4, R: 14, H: 7 },
    { x: 18, z: -14, R: 8, H: 3.5 }
  ];
  function pileHeight(p, x, z) {
    var d = Math.hypot(x - p.x, z - p.z) / p.R;
    if (d >= 1) return 0;
    return p.H * Math.pow(1 - Math.pow(d, 1.7), 1.2);
  }

  var cells = [];
  for (var x = -HALF; x <= HALF + 1e-9; x += STEP) {
    for (var z = -HALF; z <= HALF + 1e-9; z += STEP) {
      var th = 0, owner = 0, nd = Infinity;
      piles.forEach(function (p, i) {
        th += pileHeight(p, x, z);
        var d = Math.hypot(x - p.x, z - p.z) / p.R;
        if (d < nd) { nd = d; owner = i; }
      });
      var zg = ground(x, z);
      cells.push({ x: x, z: z, zg: zg, th: th, zs: zg + th + (rnd() - 0.5) * 0.06, owner: owner, nd: nd });
    }
  }

  var trueVolume = 0;
  cells.forEach(function (c) { if (c.nd <= CONTOUR) trueVolume += c.th * CELL; });

  // ---------- Superfícies de base ----------
  function det3(m) {
    return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
         - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
         + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  }
  function solve3(m, v) {
    var d = det3(m), out = [];
    for (var k = 0; k < 3; k++) {
      var mk = m.map(function (row, r) { var c = row.slice(); c[k] = v[r]; return c; });
      out.push(det3(mk) / d);
    }
    return out;
  }

  var MODES = {
    plane: { name: 'Plano inclinado ajustado ao redor' },
    flat: { name: 'Plano horizontal na menor cota' },
    truth: { name: 'Terreno original (só simulação)' }
  };

  var bases = { plane: [], flat: [], truth: [] };
  piles.forEach(function (p, i) {
    var ring = cells.filter(function (c) { return c.owner === i && c.nd > CONTOUR && c.nd <= RING_OUT; });

    var minZ = Infinity;
    ring.forEach(function (c) { if (c.zs < minZ) minZ = c.zs; });
    bases.flat.push(function () { return minZ; });

    var s = { n: 0, sx: 0, sz: 0, sy: 0, sxx: 0, sxz: 0, szz: 0, sxy: 0, szy: 0 };
    ring.forEach(function (c) {
      s.n++; s.sx += c.x; s.sz += c.z; s.sy += c.zs;
      s.sxx += c.x * c.x; s.sxz += c.x * c.z; s.szz += c.z * c.z;
      s.sxy += c.x * c.zs; s.szy += c.z * c.zs;
    });
    var co = solve3(
      [[s.sxx, s.sxz, s.sx], [s.sxz, s.szz, s.sz], [s.sx, s.sz, s.n]],
      [s.sxy, s.szy, s.sy]
    );
    bases.plane.push(function (px, pz) { return co[0] * px + co[1] * pz + co[2]; });

    bases.truth.push(function (px, pz) { return ground(px, pz); });
  });

  // ---------- Cálculo de volume ----------
  var positions = new Float32Array(cells.length * 3);
  var colors = new Float32Array(cells.length * 3);
  cells.forEach(function (c, i) {
    positions[i * 3] = c.x; positions[i * 3 + 1] = c.zs; positions[i * 3 + 2] = c.z;
  });

  var stops = [
    [0, [0.16, 0.23, 0.56]], [0.25, [0.17, 0.53, 0.77]], [0.5, [0.24, 0.81, 0.61]],
    [0.75, [0.91, 0.85, 0.29]], [1, [1, 0.54, 0.16]]
  ];
  function ramp(t) {
    t = Math.min(1, Math.max(0, t));
    for (var i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        var a = stops[i - 1], b = stops[i], k = (t - a[0]) / (b[0] - a[0]);
        return [a[1][0] + (b[1][0] - a[1][0]) * k, a[1][1] + (b[1][1] - a[1][1]) * k, a[1][2] + (b[1][2] - a[1][2]) * k];
      }
    }
    return stops[stops.length - 1][1];
  }

  function evaluate(mode, thr, paint) {
    var vol = 0, area = 0, hmax = 0;
    cells.forEach(function (c, i) {
      var counted = false, h = 0;
      if (c.nd <= CONTOUR) {
        h = c.zs - bases[mode][c.owner](c.x, c.z);
        counted = h > thr;
      }
      if (counted) {
        vol += h * CELL; area += CELL;
        if (h > hmax) hmax = h;
      }
      if (paint) {
        var col;
        if (counted) col = ramp(h / 7.5);
        else {
          var g = 0.26 + 0.05 * Math.sin(c.x * 0.4) * Math.cos(c.z * 0.4);
          col = [g, g * 0.97, g * 0.92];
        }
        colors[i * 3] = col[0]; colors[i * 3 + 1] = col[1]; colors[i * 3 + 2] = col[2];
      }
    });
    return { vol: vol, area: area, hmax: hmax };
  }

  // ---------- Cena ----------
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (e) {
    fail('Seu navegador não conseguiu iniciar o 3D (WebGL).');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.insertBefore(renderer.domElement, errorBox);

  var scene = new THREE.Scene();
  function applyBackground() {
    var bg = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#0d141b';
    scene.background = new THREE.Color(bg);
  }
  applyBackground();
  new MutationObserver(applyBackground).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  var camera = new THREE.PerspectiveCamera(50, 1, 0.1, 800);
  var HOME_POS = new THREE.Vector3(62, 40, 72), HOME_TARGET = new THREE.Vector3(0, 0, 0);
  camera.position.copy(HOME_POS);

  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.copy(HOME_TARGET);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 8;
  controls.maxDistance = 240;
  controls.update();

  var geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  var colorAttr = new THREE.BufferAttribute(colors, 3);
  geom.setAttribute('color', colorAttr);
  scene.add(new THREE.Points(geom, new THREE.PointsMaterial({ size: 0.34, vertexColors: true, sizeAttenuation: true })));

  // discos que mostram a superfície de base de cada pilha
  var disks = piles.map(function (p) {
    var g = new THREE.CircleGeometry(p.R * CONTOUR, 64);
    g.rotateX(-Math.PI / 2);
    g.translate(p.x, 0, p.z);
    var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: 0xff8a2a, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false
    }));
    scene.add(m);
    return m;
  });
  function updateDisks(mode) {
    disks.forEach(function (m, i) {
      var pa = m.geometry.attributes.position;
      for (var k = 0; k < pa.count; k++) pa.setY(k, bases[mode][i](pa.getX(k), pa.getZ(k)));
      pa.needsUpdate = true;
    });
  }

  // ---------- Interface ----------
  var nf0 = function (n) { return Math.round(n).toLocaleString('pt-BR'); };
  var nf1 = function (n) { return n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); };
  var pct = function (v) { var d = (v - trueVolume) / trueVolume * 100; return (d >= 0 ? '+' : '−') + Math.abs(d).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; };

  var mode = 'plane', thr = 0.1, showBase = true;
  var modeButtons = { plane: document.getElementById('mode-plane'), flat: document.getElementById('mode-flat'), truth: document.getElementById('mode-true') };
  var order = ['plane', 'flat', 'truth'];
  var tbody = document.getElementById('modes-body');
  var rowEls = {};
  order.forEach(function (k) {
    var tr = document.createElement('tr');
    tr.tabIndex = 0;
    tr.innerHTML = '<td></td><td></td><td></td>';
    tr.addEventListener('click', function () { setMode(k); });
    tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMode(k); } });
    tbody.appendChild(tr);
    rowEls[k] = tr;
  });

  function refresh() {
    var res = evaluate(mode, thr, true);
    colorAttr.needsUpdate = true;
    document.getElementById('s-vol').textContent = nf0(res.vol);
    document.getElementById('s-area').textContent = nf0(res.area);
    document.getElementById('s-hmax').textContent = nf1(res.hmax);
    document.getElementById('s-true').textContent = nf0(trueVolume);
    document.getElementById('s-diff').textContent = pct(res.vol);

    order.forEach(function (k) {
      var r = evaluate(k, thr, false);
      var cellsEl = rowEls[k].children;
      cellsEl[0].textContent = MODES[k].name;
      cellsEl[1].textContent = nf0(r.vol);
      cellsEl[2].textContent = pct(r.vol);
      rowEls[k].classList.toggle('active', k === mode);
    });

    updateDisks(mode);
    disks.forEach(function (m) { m.visible = showBase && mode !== 'truth'; });
  }

  function press(btn, on) { btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }

  function setMode(k) {
    mode = k;
    order.forEach(function (o) { press(modeButtons[o], o === k); });
    refresh();
  }
  order.forEach(function (k) { modeButtons[k].addEventListener('click', function () { setMode(k); }); });

  var slider = document.getElementById('thr');
  slider.addEventListener('input', function () {
    thr = parseFloat(slider.value);
    document.getElementById('thr-out').textContent = thr.toFixed(2).replace('.', ',') + ' m';
    refresh();
  });

  var bBase = document.getElementById('toggle-base');
  bBase.addEventListener('click', function () {
    showBase = !showBase;
    press(bBase, showBase);
    refresh();
  });

  var bRotate = document.getElementById('toggle-rotate');
  bRotate.addEventListener('click', function () {
    controls.autoRotate = !controls.autoRotate;
    controls.autoRotateSpeed = 1.2;
    press(bRotate, controls.autoRotate);
  });

  document.getElementById('reset-view').addEventListener('click', function () {
    camera.position.copy(HOME_POS);
    controls.target.copy(HOME_TARGET);
    controls.update();
  });

  refresh();

  // ---------- Laço de desenho ----------
  function resize() {
    var w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(host);
  else window.addEventListener('resize', resize);
  resize();

  (function loop() {
    requestAnimationFrame(loop);
    controls.update();
    renderer.render(scene, camera);
  })();
})();
