'use strict';
function mountCloud(sample, rows) {
  const mountEl = document.querySelector('#ndl-mount');
  const axisEl = document.querySelector('#ndl-axis');
  const props = { density: 1 };
  const state = { measuring: false };

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let hoverBrand = null;
  let targetsBase, baseColors, clusterRanges, sceneMode;
  let renderer, scene, camera, group, sprite, material, points, targets, dirs, meta, ro, rafId, resizeDebounceT;
  let measureStart = performance.now(), reduced = motion.matches;

  const ZLO = Math.max(0, Math.floor((Math.min(...rows.map(row => row.s - row.m)) - 4) / 10) * 10);
  const ZHI = Math.min(100, Math.ceil((Math.max(...rows.map(row => row.s + row.m)) + 4) / 10) * 10);
  const labels = document.querySelector('#score-labels');
  rows.forEach(row => {
    const label = document.createElement('span');
    label.style.left = (100 * (row.s - ZLO) / (ZHI - ZLO)) + '%';
    label.textContent = row.n + ' ' + row.s;
    labels.append(label);
  });
  function clusterRows() { return rows; }
  function clusterFocus() { return sample.brand; }
  function gauss() { return Math.random() + Math.random() + Math.random() - 1.5; }
  function initScene() {
    var THREE = window.THREE;
    var r;
    try {
      r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      if (!r.getContext()) throw new Error('no gl');
    } catch (e) { return; }
    renderer = r;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.style.display = 'block';
    mountEl.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(0, 0, 16);
    camera.lookAt(0, 0, 0);
    group = new THREE.Group();
    scene.add(group);
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,0.45)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    sprite = new THREE.CanvasTexture(c);
    material = new THREE.PointsMaterial({ size: 0.175, vertexColors: true, map: sprite, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    resize();
    /* Debounced: a live window/container resize (dragging the browser edge)
       fires this callback many times a second, and each one used to rebuild
       the ENTIRE particle geometry (buildClusters allocates and uploads a
       fresh BufferGeometry for every point in the cloud). Coalescing to the
       last event in a 120ms quiet window keeps the resize itself smooth
       instead of stalling on repeated full rebuilds mid-drag. */
    ro = new ResizeObserver(function () {
      clearTimeout(resizeDebounceT);
      resizeDebounceT = setTimeout(resize, 120);
    });
    ro.observe(mountEl);
    ro.observe(axisEl);
    buildClusters(clusterRows(), true, clusterFocus());
    if (reduced) renderResolved(); else startLoop();
  }

  function pxToWorld(px, py) {
    var W = mountEl.clientWidth || 1, H = mountEl.clientHeight || 1;
    var worldH = 2 * 16 * Math.tan(camera.fov / 2 * Math.PI / 180);
    var wpp = worldH / H;
    return [(px - W / 2) * wpp, (H / 2 - py) * wpp, wpp];
  }

  function resize() {
    if (!renderer || !mountEl) return;
    var w = mountEl.clientWidth || 1, h = mountEl.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (points) buildClusters(clusterRows(), false, clusterFocus());
    if (renderer && points) renderResolved();
  }

  function clusterState(rows, i) {
    /* Single cluster (no rival, or the loading cloud): treat as settled/calm.
       During measuring the frame() loop overrides calmness anyway (measuring=1). */
    if (rows.length < 2) return 'proven';
    var l = rows[0], s2 = rows[1], r = rows[i];
    /* Never render "proven" (a confident, settled cluster) or "behind" from an
       UNBOUNDED read (half_width was null - a single successful run). Two bare
       points are not disjoint confidence bands; the honest visual state is the
       same "contested" (higher-motion, undecided) look computeVerdict now also
       falls back to for that case. */
    var bothBounded = l.bounded !== false && s2.bounded !== false;
    var proven = bothBounded && (l.s - l.m) > (s2.s + s2.m);
    if (i === 0) return proven ? 'proven' : 'contested';
    if (i === 1 && !proven) return 'contested';
    if (bothBounded && (l.s - l.m) > (r.s + r.m)) return 'behind';
    return 'contested';
  }

  function buildClusters(rowsIn, scattered, focusName) {
    var THREE = window.THREE;
    if (!THREE || !axisEl || !mountEl || !camera) return;
    if (!rowsIn || !rowsIn.length) return;
    var density = props.density != null ? props.density : 1;
    var mrect = mountEl.getBoundingClientRect();
    var arect = axisEl.getBoundingClientRect();
    if (arect.width < 10) return;
    var axL = arect.left - mrect.left, axW = arect.width, axY = arect.top - mrect.top;
    /* recompute the adaptive window here too: buildClusters is called from
       initScene / resize / runReal independently of renderVals, so the 3D cloud
       must project on the SAME [ZLO,ZHI] as the brackets/region/ticks. It depends
       only on currentResult (null while loading -> 0..100). */

    var zspan = ZHI - ZLO;
    clusterRanges = {};
    var pts = [];

    /* Three distinct readings, never one generic "loading" look (owner: "la
       partie animatique 3D ne sert a rien" - the cloud must always encode
       what is actually true right now, never decorate):
         - 'result'    a real settled or settling measurement - the existing
                       cluster-per-brand projection below (UNCHANGED): position
                       IS the score, spread IS the interval, agitation IS
                       instability. rowsIn carries real, named rows.
         - 'measuring' a run is actually in flight (state.measuring) but no
                       rows exist yet (rowsIn is the loadingRows() sentinel,
                       n:'') - readings streaming in: a directional flow that
                       gathers toward the axis line as the run goes on (see
                       frame()'s flowK, driven by state.elapsedS), brightening
                       with it. It never gathers onto any ONE position - there
                       is nothing to position yet.
         - 'dormant'   nothing running, nothing measured (idle boot, or a
                       failed measurement) - a calm, thin, low-intensity field
                       along the whole axis. No cluster, no position, no claim.
       Derived here, fresh, on every call - never cached - so a live resize or
       a Stripe-return resume mid-boot always reads the true current state. */
    var isRealResult = !!(rowsIn[0] && rowsIn[0].n !== '');
    var mode = isRealResult ? 'result' : (state.measuring ? 'measuring' : 'dormant');
    sceneMode = mode;

    if (mode === 'result') {
      var rows = rowsIn.slice().sort(function (a, b) { return b.s - a.s; });
      var l = rows[0], s2 = rows[1];
      var hasOverlap = false, oLo = 0, oHi = 0;
      if (rows.length >= 2) { oLo = Math.max(l.s - l.m, s2.s - s2.m); oHi = Math.min(l.s + l.m, s2.s + s2.m); hasOverlap = oLo < oHi; }
      var brass = [1, 0.72, 0.57], hot = [0.82, 0.65, 0.94];
      rows.forEach(function (r, i) {
        var st = clusterState(rows, i);
        /* clamp the cluster centre to the visible window so an out-of-range real
           score never throws the cloud off-canvas; the axis spans 0..100. */
        var sClamped = Math.max(ZLO, Math.min(ZHI, r.s));
        var cxPx = axL + (sClamped - ZLO) / zspan * axW;
        var w0 = pxToWorld(cxPx, axY);
        var x = w0[0], y = w0[1], wpp = w0[2];
        var R = Math.max(r.m / zspan * axW * wpp, 0.12);
        var isFocus = !!focusName && r.n === focusName;
        var dimK = 1;
        var base;
        if (isFocus) base = [brass[0] * dimK, brass[1] * dimK, brass[2] * dimK];
        else { var k = (i === 0 ? 0.75 : i === 1 ? 0.88 : 0.3) * dimK; base = [0.91 * k, 0.87 * k, 0.82 * k]; }
        var calm = st === 'proven' ? 0.3 : st === 'contested' ? 1.7 : 0.75;
        var ringRes = st === 'proven' ? 0.014 : st === 'contested' ? 0.035 : 0.045;
        var nMul = st === 'behind' ? 0.5 : 1;
        var nRing = Math.round((isFocus ? 1600 : 1000) * density * nMul);
        var nCore = Math.round((isFocus ? 800 : 500) * density * nMul);
        var rangeStart = pts.length;
        for (var j = 0; j < nRing + nCore; j++) {
          var ring = j < nRing;
          var tx, ty, tz;
          if (ring) {
            var a = Math.random() * Math.PI * 2;
            var rr = R + gauss() * 0.03;
            tx = x + Math.cos(a) * rr; ty = y + Math.sin(a) * rr; tz = gauss() * 0.05;
          } else {
            tx = x + gauss() * R * 0.34; ty = y + gauss() * R * 0.34; tz = gauss() * 0.06;
          }
          var col = base;
          if (ring && i < 2 && hasOverlap) {
            var score = ZLO + ((tx / wpp) + (mountEl.clientWidth / 2) - axL) / axW * zspan;
            if (score > oLo && score < oHi) col = hot;
          }
          var dir = [gauss(), gauss(), gauss()];
          var len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
          pts.push({
            t: [tx, ty, tz], c: col,
            d: [dir[0] / len, dir[1] / len, dir[2] / len],
            res: ring ? ringRes : 0.06,
            burst: 1.2 + Math.random() * 2.0,
            ph: Math.random() * Math.PI * 2,
            fq: 0.5 + Math.random() * 1.2,
            stag: Math.random() * 0.35,
            calm: calm
          });
        }
        /* brand -> particle range + cluster centre, for the settled hover
           highlight (setClusterHighlight/clearClusterHighlight below) - one
           directional, field row -> cloud, never the reverse (the canvas
           keeps pointer-events:none, no raycasting). */
        clusterRanges[r.n] = { start: rangeStart, count: pts.length - rangeStart, cx: x, cy: y };
      });
    } else if (mode === 'measuring') {
      /* Same total budget as the dormant field (1500 * density) - a run in
         flight never costs more particles than idle. Spread across the FULL
         axis width (nothing has arrived, so nothing is positioned), each
         particle's own drift direction biased horizontal for a "current"
         feel; the actual gather-toward-the-axis and the brightening-with-
         elapsed-time both live in frame() (sceneMode==='measuring' branch),
         driven by state.elapsedS - never a fabricated percentage. */
      var N = Math.round(1500 * density);
      var flowCol = [0.6, 0.5, 0.36];
      for (var fj = 0; fj < N; fj++) {
        var fx = Math.random();
        var fcxPx = axL + fx * axW;
        var fw0 = pxToWorld(fcxPx, axY);
        var fdir = [gauss() * 1.6, gauss() * 0.8, gauss() * 0.6];
        var flen = Math.hypot(fdir[0], fdir[1], fdir[2]) || 1;
        /* the vertical spread is baked into the TARGET itself (not only into
           the per-frame breathing jitter below) - otherwise the static
           prefers-reduced-motion frame (which renders raw targets, no dir*amp
           applied - see renderResolved) would collapse the whole field onto
           the exact axis line, invisible against the DOM axis hairline
           already drawn there. This is the loose, pre-gather spread; frame()
           still shrinks the ADDITIONAL per-frame jitter toward it over
           elapsed time for the animated case. */
        pts.push({
          t: [fw0[0], fw0[1] + gauss() * 0.55, gauss() * 0.05], c: flowCol,
          d: [fdir[0] / flen, fdir[1] / flen, fdir[2] / flen],
          res: 0.32 + Math.random() * 0.9,
          burst: scattered ? (0.9 + Math.random() * 1.3) : 0,
          ph: Math.random() * Math.PI * 2,
          fq: 0.6 + Math.random() * 1.3,
          stag: Math.random() * 0.3,
          calm: 1
        });
      }
    } else {
      /* Dormant: idle boot AND a failed measurement read identically - not
         measured, full stop. A thin, low-intensity field loosely gathered
         along the axis's full width, slow drift, never converging to a
         point - the opposite of the old sparse ring (which spread a single
         fake "score:50" cluster wide enough to fill the axis, and once
         still read as a real, if very uncertain, measurement). This is not
         a cluster at all: no rival, no bounded/unbounded state, no score. */
      var Nd = Math.round(1500 * density);
      var dormCol = [0.32, 0.29, 0.24];
      for (var dj = 0; dj < Nd; dj++) {
        var dx = Math.random();
        var dcxPx = axL + dx * axW;
        var dw0 = pxToWorld(dcxPx, axY);
        var ddir = [gauss(), gauss(), gauss()];
        var dlen = Math.hypot(ddir[0], ddir[1], ddir[2]) || 1;
        /* baked into the target itself, same reasoning as the measuring
           branch above - the reduced-motion static frame renders raw
           targets, no per-frame jitter, so the spread has to already be
           there or the field collapses onto the invisible axis line. */
        pts.push({
          t: [dw0[0], dw0[1] + gauss() * 0.3, gauss() * 0.05], c: dormCol,
          d: [ddir[0] / dlen, ddir[1] / dlen, ddir[2] / dlen],
          res: 0.05 + Math.random() * 0.04,
          burst: scattered ? (0.7 + Math.random() * 1.0) : 0,
          ph: Math.random() * Math.PI * 2,
          fq: 0.16 + Math.random() * 0.26,
          stag: Math.random() * 0.4,
          calm: 0.55
        });
      }
    }

    var n = pts.length;
    var pos = new Float32Array(n * 3), colA = new Float32Array(n * 3);
    targets = new Float32Array(n * 3);
    dirs = new Float32Array(n * 3);
    meta = new Float32Array(n * 6);
    pts.forEach(function (p, i) {
      targets.set(p.t, i * 3); dirs.set(p.d, i * 3); colA.set(p.c, i * 3);
      meta[i * 6] = p.res; meta[i * 6 + 1] = p.burst; meta[i * 6 + 2] = p.ph; meta[i * 6 + 3] = p.fq; meta[i * 6 + 4] = p.stag; meta[i * 6 + 5] = p.calm;
      var amp = scattered ? p.burst : p.res;
      pos[i * 3] = p.t[0] + p.d[0] * amp; pos[i * 3 + 1] = p.t[1] + p.d[1] * amp; pos[i * 3 + 2] = p.t[2] + p.d[2] * amp;
    });
    /* pristine snapshots the hover highlight mutates FROM and restores TO
       (see setClusterHighlight/clearClusterHighlight) - taken once per build,
       never touched by frame()'s per-tick animation (which only ever writes
       `pos`, and - while measuring - the geometry's own live color buffer). */
    targetsBase = new Float32Array(targets);
    baseColors = new Float32Array(colA);
    if (points) { group.remove(points); points.geometry.dispose(); }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colA, 3));
    points = new THREE.Points(geo, material);
    group.add(points);
    /* A hover in progress survives a rebuild (e.g. a live window resize while
       the pointer sits over a field row) by reapplying against the fresh
       ranges; anything else just clears it rather than risk indices that no
       longer match the new buffers. */
    if (hoverBrand && clusterRanges[hoverBrand]) setClusterHighlight(hoverBrand);
    else hoverBrand = null;
    if (reduced) renderResolved();
  }

  /* ============================ cloud <-> field hover ============================
     Settled only, one directional: hovering a #ndl-field row (see renderField's
     .ndl-field-row/data-brand, and the delegated fieldOverH/fieldOutH wired in
     componentDidMount) highlights that brand's cluster - brighter, and a touch
     larger via a radial dilation of its own particles away from their own
     cluster centre - and dims every other cluster; leaving restores both. The
     canvas itself never gets a listener and keeps pointer-events:none - this
     never raycasts, it only reads clusterRanges (built fresh in buildClusters,
     above) and mutates the EXISTING position/color buffers in place. No
     allocation here and no per-frame cost: this runs once per mouseenter/leave,
     never inside frame(). */
  function setClusterHighlight(brand) {
    if (!points || !targetsBase || !baseColors || !clusterRanges) return;
    /* The cloud only ever visualizes the two BRACKETED rows (focus + the one
       geo_rival - see buildResult's `rows`, and the axis brackets built from
       the very same list) - never the full #ndl-field table, which can list
       every measured competitor. Hovering a field row for a brand that has
       no cluster (not focus, not the bracketed rival) must be an honest
       no-op on the cloud - NOT a blanket dim of every real cluster, which
       would read as broken. */
    if (!brand || !clusterRanges.hasOwnProperty(brand)) { clearClusterHighlight(); return; }
    hoverBrand = brand;
    var colArr = points.geometry.attributes.color.array;
    colArr.set(baseColors);
    targets.set(targetsBase);
    for (var name in clusterRanges) {
      if (!clusterRanges.hasOwnProperty(name)) continue;
      var rg = clusterRanges[name];
      var isHover = name === brand;
      /* Additive blending stacks thousands of particles, so the dense cluster
         core saturates: a 0.32 per-particle dim leaves it looking almost
         untouched (verified on screenshots). 0.08 is what it actually takes
         for the de-emphasis to read; 1.5 keeps the hovered cluster clearly
         lifted without blowing out its core. */
      var mul = isHover ? 1.5 : 0.08;
      var i;
      for (i = rg.start; i < rg.start + rg.count; i++) {
        colArr[i * 3] = Math.min(1, baseColors[i * 3] * mul);
        colArr[i * 3 + 1] = Math.min(1, baseColors[i * 3 + 1] * mul);
        colArr[i * 3 + 2] = Math.min(1, baseColors[i * 3 + 2] * mul);
      }
      if (isHover) {
        var cx = rg.cx, cy = rg.cy, dil = 1.15;
        for (i = rg.start; i < rg.start + rg.count; i++) {
          targets[i * 3] = cx + (targetsBase[i * 3] - cx) * dil;
          targets[i * 3 + 1] = cy + (targetsBase[i * 3 + 1] - cy) * dil;
        }
      }
    }
    points.geometry.attributes.color.needsUpdate = true;
    if (reduced) renderResolved();
  }
  function clearClusterHighlight() {
    hoverBrand = null;
    if (!points || !targetsBase || !baseColors) return;
    points.geometry.attributes.color.array.set(baseColors);
    targets.set(targetsBase);
    points.geometry.attributes.color.needsUpdate = true;
    if (reduced) renderResolved();
  }

  function renderResolved() {
    if (!renderer || !points) return;
    var pos = points.geometry.attributes.position;
    pos.array.set(targets); pos.needsUpdate = true;
    renderer.render(scene, camera);
  }

  /* Throttled to ~30fps: this loop runs continuously the whole time the tab
     is visible (by design - the cloud is always gently "breathing"), so an
     uncapped rAF was spending full display-refresh-rate (60-120Hz) worth of
     particle-position math and draw calls on an ambient effect that reads
     identically at half that rate. requestAnimationFrame is still requested
     every frame (needed to keep sampling the clock cheaply) but the actual
     per-particle work (frame()) only runs on the frames that clear the
     interval, so the visible motion is unchanged. */
  var FRAME_INTERVAL_MS = 1000 / 30, lastFrameT = 0;
  function startLoop() {
    if (rafId || !renderer || reduced || !document.getElementById('cloud-panel').open) return;
    lastFrameT = 0;
    var tick = function (now) {
      rafId = requestAnimationFrame(tick);
      if (now - lastFrameT < FRAME_INTERVAL_MS) return;
      lastFrameT = now;
      frame(); if (now - measureStart > 2300) { stopLoop(); renderResolved(); }
    };
    rafId = requestAnimationFrame(tick);
  }
  function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = null; } }
  document.getElementById('cloud-panel').addEventListener('toggle', event => {
    if (!event.currentTarget.open) stopLoop();
    else if (!document.hidden) { resize(); renderResolved(); }
  });

  function frame() {
    if (!points) { renderer.render(scene, camera); return; }
    var now = performance.now();
    var t = now / 1000;
    var e = (now - measureStart) / 1000;
    var breath = props.breath != null ? props.breath : 1;
    var measuring = state.measuring;
    /* 'measuring' mode only: how far into the run we are, 0..1 over ~40s (a
       real run is 30-60s, see state.elapsedS/startMeasureTick) - drives both
       the gather-toward-the-axis (below) and the brightening-with-elapsed-
       time (the recolor pass after the position loop). Real wall-clock
       seconds, never a fabricated percentage. */
    var flowK = sceneMode === 'measuring' ? Math.max(0, Math.min(1, state.elapsedS / 40)) : 0;
    var pos = points.geometry.attributes.position.array;
    var n = pos.length / 3;
    for (var i = 0; i < n; i++) {
      var res = meta[i * 6], burst = meta[i * 6 + 1], ph = meta[i * 6 + 2], fq = meta[i * 6 + 3], stag = meta[i * 6 + 4], calm = meta[i * 6 + 5];
      var p = (e - 0.15 - stag) / 1.35;
      p = p < 0 ? 0 : p > 1 ? 1 : p;
      var k = Math.pow(1 - p, 3);
      /* 'result' keeps the ORIGINAL formula exactly (measuring ? 1 : calm) -
         no behaviour change there. 'dormant' just breathes at its own slow,
         calm rate. 'measuring' shrinks the breathing amplitude as the run
         goes on, so the flow visibly gathers toward the axis line without
         ever picking one position on it (the targets stay spread across the
         full width - see buildClusters). */
      var calmFactor = sceneMode === 'measuring' ? (1 - 0.72 * flowK) : (sceneMode === 'dormant' ? calm : (measuring ? 1 : calm));
      var breathe = (0.7 + 0.3 * Math.sin(t * fq + ph)) * calmFactor * breath;
      var amp = res * breathe + burst * k;
      pos[i * 3] = targets[i * 3] + dirs[i * 3] * amp;
      pos[i * 3 + 1] = targets[i * 3 + 1] + dirs[i * 3 + 1] * amp;
      pos[i * 3 + 2] = targets[i * 3 + 2] + dirs[i * 3 + 2] * amp;
    }
    points.geometry.attributes.position.needsUpdate = true;
    /* Intensity building with elapsed time (measuring only) - mutates the
       geometry's existing color buffer from the pristine baseColors snapshot,
       no allocation. Skipped entirely outside 'measuring' (dormant/result
       colors are set once in buildClusters and never touched per frame). */
    if (sceneMode === 'measuring' && baseColors) {
      var carr = points.geometry.attributes.color.array;
      var cScale = 0.42 + 0.58 * flowK;
      for (var ci = 0; ci < carr.length; ci++) carr[ci] = baseColors[ci] * cScale;
      points.geometry.attributes.color.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  if (window.THREE) initScene();
  const replay = document.querySelector('#replay');
  replay.hidden = !renderer || reduced;
  document.querySelector('#cloud-fallback').hidden = !!renderer;
  replay.addEventListener('click', () => { measureStart = performance.now(); startLoop(); });
  motion.addEventListener('change', () => {
    reduced = motion.matches;
    replay.hidden = !renderer || reduced;
    if (reduced) { stopLoop(); renderResolved(); } else if (!document.hidden) startLoop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop(); else startLoop();
  });
}

async function openExample() {
  const element = id => document.getElementById(id);
  const response = await fetch('example.json');
  if (!response.ok) throw new Error('sample unavailable');
  const sample = await response.json();
  const ranking = Array.isArray(sample.ranking) ? sample.ranking : [];
  const params = new URLSearchParams(location.search);
  const focus = ranking.find(row => row.brand === params.get('b')) || ranking.find(row => row.brand === sample.brand);
  const brand = focus?.brand || sample.brand;
  document.title = 'Nadelio | ' + brand + ' sur Google et chez Claude (exemple)';
  element('brand-name').textContent = brand;
  element('fresh-reading').hash = new URLSearchParams({marque:brand});
  const picker = element('questions');
  const source = element('archive-source').href;
  let note;
  function selectQuestion(query) {
    const google = focus?.cells?.[query];
    const mentions = ranking.filter(row => Number.isInteger(row.ai_cells?.[query]?.rank) && row.ai_cells[query].rank > 0)
      .sort((a, b) => a.ai_cells[query].rank - b.ai_cells[query].rank);
    const aiRank = focus?.ai_cells?.[query]?.rank;
    const googleRank = google?.rank;
    const googleText = Number.isInteger(googleRank) && googleRank > 0 ? 'rang ' + googleRank + ' sur Google' : 'rang Google indisponible';
    const claudeText = Number.isInteger(aiRank) && aiRank > 0 ? 'mention ' + aiRank + ' chez Claude' : 'rang de mention chez Claude indisponible';
    const summary = element('query-summary');
    const position = n => n === 1 ? 'en tête' : 'en position ' + n;
    summary.textContent = googleRank && aiRank ? 'Le site est ' + (googleRank === 1 ? 'premier' : googleRank + 'ᵉ') + ' sur Google. Claude cite ' + brand + ' ' + (aiRank === 1 ? 'en premier.' : position(aiRank) + '.') : brand + ' : ' + googleText + ', ' + claudeText + '.';
    summary.hidden = false;
    element('google-rank').textContent = Number.isInteger(googleRank) && googleRank > 0 ? 'Rang ' + googleRank : 'Rang indisponible';
    element('google-desc').textContent = google ? 'Page classée pour ' + brand : 'Aucune position conservée pour cette marque et cette recherche.';
    const captured = new Map();
    for (const page of sample.serp_landscape?.queries?.[query] || []) {
      captured.set(page.rank, {name:page.host,rank:page.rank,href:page.link});
    }
    for (const row of ranking) {
      const rank = row.cells?.[query]?.rank;
      if (Number.isInteger(rank) && rank > 0) captured.set(rank,{name:row.brand,rank,href:row.cells[query].link});
    }
    function line(name, rank, href) {
      const item = document.createElement('li');
      item.value = rank;
      item.classList.toggle('chosen',name === brand);
      if (href && /^(https?:\/\/|\/exemple\/\?)/.test(href)) {
        const link = document.createElement('a');
        link.href = href; link.textContent = name;
        if (href.startsWith('http')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
        item.append(link);
      } else item.textContent = name;
      return item;
    }
    element('google-list').replaceChildren(...Array.from(captured.values()).sort((a,b)=>a.rank-b.rank).map(row=>line(row.name,row.rank,row.href)));
    const link = element('google-link');
    link.hidden = !google;
    if (google) { link.href = google.link; link.textContent = google.title; }
    element('claude-rank').textContent = aiRank ? 'Mention ' + aiRank : 'Rang indisponible';
    const list = element('claude-list');
    element('no-mentions').hidden = mentions.length > 0;
    list.replaceChildren(...mentions.map(row => line(row.brand,row.ai_cells[query].rank,
      row.brand === brand ? '' : '/exemple/?' + new URLSearchParams({b:row.brand,q:sample.queries.indexOf(query)}))));
    note = [
      'Nadelio | ' + brand, query, '',
      'Google : ' + (googleText + (google ? ' | ' + google.title + ' | ' + google.link : '')),
      'Claude : ' + claudeText,
      'Marques dans la réponse : ' + (mentions.length ? mentions.map(row => row.ai_cells[query].rank + '. ' + row.brand).join(', ') : 'ordre indisponible'),
      '', 'Exemple préchargé sans date de collecte. Transcription indisponible. Nombre de passages par question et fréquence de mention inconnus.',
      'Source : ' + source
    ].join('\n');
  }

  const requested = Number(new URLSearchParams(location.search).get('q'));
  const selected = Number.isInteger(requested) && requested >= 0 && requested < sample.queries.length ? requested : 0;
  sample.queries.forEach((query, index) => {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'question'; radio.value = query; radio.checked = index === selected;
    radio.addEventListener('change', () => {
      selectQuestion(query);
      const current = new URL(location.href);
      current.searchParams.set('q', index);
      history.replaceState(null, '', current);
    });
    const text = document.createElement('span'); text.lang = 'en'; text.textContent = query;
    label.append(radio, text); picker.append(label);
  });
  selectQuestion(sample.queries[selected]);
  picker.hidden = element('observation').hidden = element('export').hidden = false;
  element('load-status').hidden = true;
  element('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([note + '\n'], {type:'text/plain;charset=utf-8'}));
    const download = document.createElement('a');
    download.href = url; download.download = 'nadelio-question-' + (sample.queries.indexOf(picker.querySelector(':checked').value) + 1) + '.txt';
    download.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
  const scores = [[sample.brand, sample.geo], [sample.geo_rival?.brand, sample.geo_rival]]
    .filter(([name, value]) => name && Number.isFinite(value?.point) && value.point >= 0 && value.point <= 100)
    .map(([n, value]) => ({ n, s: value.point, m: Number.isFinite(value.half_width) ? value.half_width : 0, bounded: Number.isFinite(value.half_width) }));
  if (!scores.length) {
    element('cloud-caption').textContent = 'Aucun score global disponible dans cet exemple.';
    document.querySelector('.plot').hidden = true;
    return;
  }
  element('cloud-caption').textContent = 'Scores globaux préchargés sur 100 : ' + scores.map(row => row.n + ' ' + row.s).join(', ') + '.';
  function openCloud() {
    if (!element('cloud-panel').open) return;
    element('cloud-panel').removeEventListener('toggle', openCloud);
    try { mountCloud(sample, scores); } catch { element('cloud-fallback').hidden = false; }
  }
  element('cloud-panel').addEventListener('toggle', openCloud);
  openCloud();
}
openExample().catch(() => {
  document.getElementById('load-status').textContent = 'Le rapport est indisponible. Consultez le fichier JSON dans les sources.';
});
