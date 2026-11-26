(function () {
  'use strict';

  var host = document.getElementById('viewer');
  var labelsEl = document.getElementById('labels');
  var errorBox = document.getElementById('viewer-error');

  function fail(msg) { errorBox.textContent = msg; errorBox.hidden = false; }

  if (typeof THREE === 'undefined' || !THREE.OrbitControls) {
    fail('Não foi possível carregar o visualizador 3D. Verifique a conexão e recarregue a página.');
    return;
  }

  // ---------- Dados simulados (gerador com semente fixa, sempre o mesmo resultado) ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var rnd = mulberry32(20261126);

  function groundH(x, z) {
    return 3.2 * Math.sin(x / 17) + 2.1 * Math.cos(z / 21) + 0.035 * x + 0.6 * Math.sin((x + z) / 6);
  }

  var trees = [];
  var tries = 0;
  while (trees.length < 26 && tries < 3000) {
    tries++;
    var x = (rnd() - 0.5) * 92, z = (rnd() - 0.5) * 92;
    var ok = trees.every(function (t) { return Math.hypot(t.x - x, t.z - z) > 9; });
    if (!ok) continue;
    var H = 6 + rnd() * 13;
    var n = trees.length + 1;
    trees.push({
      id: 'A' + (n < 10 ? '0' + n : n),
      x: x, z: z, gy: groundH(x, z), H: H,
      crown: 2 * (0.08 * H + 0.65 + rnd() * 0.4) * 1.0
    });
  }

  var pos = [], colH = [], colN = [];
  var minY = Infinity, maxY = -Infinity;

  function add(x, y, z, natural) {
    pos.push(x, y, z);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    colN.push(natural[0], natural[1], natural[2]);
  }

  // solo
  for (var gx = -50; gx <= 50; gx += 1) {
    for (var gz = -50; gz <= 50; gz += 1) {
      var px = gx + (rnd() - 0.5) * 0.8, pz = gz + (rnd() - 0.5) * 0.8;
      var j = rnd() * 0.08;
      add(px, groundH(px, pz) + (rnd() - 0.5) * 0.08, pz, [0.36 + j, 0.31 + j, 0.2 + j * 0.6]);
    }
  }
  var groundCount = pos.length / 3;

  // árvores: tronco + copa elipsoidal
  trees.forEach(function (t) {
    var rc = t.crown / 2, ry = rc * 1.15;
    var cy = t.gy + t.H - ry;
    for (var i = 0; i < 18; i++) {
      var f = i / 17;
      add(t.x + (rnd() - 0.5) * 0.2, t.gy + f * (cy - ry * 0.8 - t.gy), t.z + (rnd() - 0.5) * 0.2, [0.3, 0.2, 0.12]);
    }
    var count = Math.round(260 + t.crown * 45);
    for (var k = 0; k < count; k++) {
      var th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1), s = 0.65 + 0.35 * rnd();
      var g = rnd();
      add(
        t.x + rc * s * Math.sin(ph) * Math.cos(th),
        cy + ry * s * Math.cos(ph),
        t.z + rc * s * Math.sin(ph) * Math.sin(th),
        [0.12 + g * 0.1, 0.36 + g * 0.26, 0.14 + g * 0.08]
      );
    }
  });

  // cores por altura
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
  for (var p = 0; p < pos.length; p += 3) {
    var c = ramp((pos[p + 1] - minY) / (maxY - minY));
    colH.push(c[0], c[1], c[2]);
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
  host.insertBefore(renderer.domElement, labelsEl);

  var scene = new THREE.Scene();
  function applyBackground() {
    var bg = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#0d141b';
    scene.background = new THREE.Color(bg);
  }
  applyBackground();
  new MutationObserver(applyBackground).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  var camera = new THREE.PerspectiveCamera(50, 1, 0.1, 800);
  var HOME_POS = new THREE.Vector3(72, 52, 84), HOME_TARGET = new THREE.Vector3(0, 6, 0);
  camera.position.copy(HOME_POS);

  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.copy(HOME_TARGET);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 8;
  controls.maxDistance = 260;
  controls.update();

  var geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colH, 3));
  var points = new THREE.Points(geom, new THREE.PointsMaterial({ size: 0.42, vertexColors: true, sizeAttenuation: true }));
  scene.add(points);

  // marcadores
  var markers = new THREE.Group();
  var ORANGE = 0xff8a2a;
  trees.forEach(function (t) {
    var top = t.gy + t.H;
    var line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(t.x, top + 0.3, t.z), new THREE.Vector3(t.x, top + 5, t.z)]),
      new THREE.LineBasicMaterial({ color: ORANGE })
    );
    var ball = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 12), new THREE.MeshBasicMaterial({ color: ORANGE }));
    ball.position.set(t.x, top + 5, t.z);
    var ringPts = [];
    for (var i = 0; i < 48; i++) {
      var a = i / 48 * Math.PI * 2;
      ringPts.push(new THREE.Vector3(t.x + Math.cos(a) * t.crown / 2, t.gy + 0.12, t.z + Math.sin(a) * t.crown / 2));
    }
    var ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringPts), new THREE.LineBasicMaterial({ color: ORANGE }));
    markers.add(line, ball, ring);

    var tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = t.id;
    labelsEl.appendChild(tag);
    t.label = tag;
  });
  scene.add(markers);

  // ---------- Interface ----------
  var fmt = function (n) { return n.toFixed(1).replace('.', ','); };
  var active = null;
  var rows = document.getElementById('tree-rows');

  trees.forEach(function (t) {
    var tr = document.createElement('tr');
    tr.tabIndex = 0;
    tr.innerHTML = '<td>' + t.id + '</td><td>' + fmt(t.H) + '</td><td>' + fmt(t.crown) + '</td><td>' + fmt(t.x) + '</td><td>' + fmt(t.z) + '</td>';
    tr.addEventListener('click', function () { focusTree(t); });
    tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focusTree(t); } });
    rows.appendChild(tr);
    t.row = tr;
  });

  var avg = trees.reduce(function (s, t) { return s + t.H; }, 0) / trees.length;
  var tallest = trees.reduce(function (m, t) { return t.H > m.H ? t : m; }, trees[0]);
  document.getElementById('summary').textContent =
    trees.length + ' árvores simuladas, altura média de ' + fmt(avg) + ' m. A maior é a ' + tallest.id + ', com ' + fmt(tallest.H) + ' m.';

  function setActive(t) {
    active = t;
    trees.forEach(function (o) {
      o.label.classList.toggle('active', o === t);
      o.row.classList.toggle('active', o === t);
    });
  }

  function focusTree(t) {
    setActive(t);
    controls.target.set(t.x, t.gy + t.H * 0.5, t.z);
    camera.position.set(t.x + 24, t.gy + t.H + 12, t.z + 24);
    controls.update();
    if (t.row.scrollIntoView) t.row.scrollIntoView({ block: 'nearest' });
  }

  function press(btn, on) { btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }

  var bHeight = document.getElementById('mode-height');
  var bNatural = document.getElementById('mode-natural');
  function setMode(natural) {
    geom.setAttribute('color', new THREE.Float32BufferAttribute(natural ? colN : colH, 3));
    press(bHeight, !natural); press(bNatural, natural);
  }
  bHeight.addEventListener('click', function () { setMode(false); });
  bNatural.addEventListener('click', function () { setMode(true); });

  var bMarkers = document.getElementById('toggle-markers');
  var markersOn = true;
  bMarkers.addEventListener('click', function () {
    markersOn = !markersOn;
    markers.visible = markersOn;
    labelsEl.hidden = !markersOn;
    press(bMarkers, markersOn);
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
    setActive(null);
  });

  // ---------- Laço de desenho ----------
  var v = new THREE.Vector3();
  function updateLabels() {
    if (!markersOn) return;
    var w = host.clientWidth, h = host.clientHeight;
    trees.forEach(function (t) {
      v.set(t.x, t.gy + t.H + 5.7, t.z).project(camera);
      var vis = v.z < 1 && v.x > -1.05 && v.x < 1.05 && v.y > -1.05 && v.y < 1.05;
      t.label.style.display = vis ? 'block' : 'none';
      if (vis) {
        t.label.style.left = ((v.x + 1) / 2 * w) + 'px';
        t.label.style.top = ((1 - v.y) / 2 * h) + 'px';
      }
    });
  }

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
    updateLabels();
  })();
})();
