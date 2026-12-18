'use strict';
(function () {
  const thirdEl = document.getElementById('third');
  const host = document.getElementById('reso-stage');
  const nextPage = document.getElementById('next');
  const $t = id => document.getElementById(id);
  const tName = $t('t-name'), tArtist = $t('t-artist'), tShape = $t('t-shape'), tOrb = $t('t-orb');
  const tProg = $t('t-prog'), tProgBar = $t('t-progress'), tTime = $t('t-time'), tPlay = $t('t-play');
  const listEl = $t('t-l-list'), lStatus = $t('t-status');
  const tip = $t('t-tip'), tipHz = $t('t-tip-hz'), tipLv = $t('t-tip-lv');
  const meters = [...document.querySelectorAll('.t-meter')].map(m => ({
    el: m, k: m.dataset.k, fill: m.querySelector('.t-m-fill'), val: m.querySelector('.t-m-val'), v: 0
  }));

  const RINGS = 32, HEX_R = 0.64, GAP = 1.1;
  const ROW = 1.5 * HEX_R * GAP, COLW = Math.sqrt(3) * HEX_R * GAP, MAX_R = RINGS * ROW;
  const hexes = [];
  const RING_R = MAX_R * 1.1, RING_N = 360;
  const WAVE_LIFE = 4200, WAVE_SPEED = 0.022;
  let renderer, composer, bloom, scene, camera, cols, caps, core, coreIn, groundGlow;
  let ringGrp, ringLine, ringSoft, beadsS, beadsL, motes, moteData, floaters, floatData, reticle, beam;
  let shockGeo, thinGeo, hoverSpot, colHover = null, bgCv, bgTex, raycaster, hitPlane, dummy, ndc;
  let built = false, running = false, lastT = 0, introT = 0, lastUI = 0;
  let colLow, colMid, colGlow, colWhite, tmp, tmp2;
  let accentHex = '';

  let camAngle = 0.75, camTilt = 0, dragging3 = false, downX = 0, downY = 0, lastX = 0, lastY = 0, pressed = false;
  let overStage = false, hoverAmt = 0, hoverRaw = null, nearest = -1;
  const hoverPt = { x: 0, z: 0 };
  const waves = [];
  let coreFlash = 0, ringKick = 0, zoom = 1, zoomT = 1;
  let eSlow = 0, fluxAvg = 0.02, nextAuto = 0;
  let viewMode = 'spectrum';
  let multiColor = true, cruise = false, shotPending = false;
  let tSlow = 0, tAvg = 0.02;
  const hist = new Float32Array(90); let histT = 0;
  const PAL = [], SIDE = [];
  let colSpark = null;
  let zoneK = '', zoneAmt = 0;

  function glowTexture(soft) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(soft ? 0.5 : 0.22, soft ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function hexOutline(arr, o, cx, cy, cz, r, rot) {
    for (let k = 0; k < 6; k++) {
      const a0 = rot + k * Math.PI / 3, a1 = a0 + Math.PI / 3;
      arr[o++] = cx + Math.sin(a0) * r; arr[o++] = cy; arr[o++] = cz + Math.cos(a0) * r;
      arr[o++] = cx + Math.sin(a1) * r; arr[o++] = cy; arr[o++] = cz + Math.cos(a1) * r;
    }
    return o;
  }

  function build() {
    dummy = new THREE.Object3D();
    ndc = new THREE.Vector2();
    raycaster = new THREE.Raycaster();
    hitPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
    for (let k = 0; k < 3; k++) { PAL.push(new THREE.Color()); SIDE.push(new THREE.Color()); }
    colSpark = new THREE.Color();
    colHover = new THREE.Color(); colLow = new THREE.Color(); colMid = new THREE.Color(); colGlow = new THREE.Color('#8ce9ff');
    colWhite = new THREE.Color('#ffffff'); tmp = new THREE.Color(); tmp2 = new THREE.Color();

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    host.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x060917, 0.0085);
    camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);

    bgCv = document.createElement('canvas'); bgCv.width = bgCv.height = 512;
    bgTex = new THREE.CanvasTexture(bgCv);
    scene.background = bgTex;

    scene.add(new THREE.AmbientLight(0x7d8bc4, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 0.75);
    key.position.set(-30, 50, 25);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8ce9ff, 0.35);
    rim.position.set(35, 18, -30);
    scene.add(rim);

    for (let q = -RINGS; q <= RINGS; q++) {
      for (let r = -RINGS; r <= RINGS; r++) {
        const s = -q - r;
        if (Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) > RINGS) continue;
        const x = COLW * (q + r / 2), z = ROW * r;
        const dist = Math.hypot(x, z);
        if (dist > MAX_R) continue;
        const dn = dist / MAX_R, ang = Math.atan2(z, x), seed = Math.random() * Math.PI * 2;
        const f = 45 * Math.pow(160, dn) * (0.72 + Math.random() * 0.56) * (1 + 0.12 * Math.sin(ang * 3 + seed));
        const rc = Math.random(), wWarm = 0.32 * Math.max(0, 1 - dn / 0.45), wCool = 0.32 * Math.max(0, (dn - 0.45) / 0.55);
        const slot = rc < wWarm + 0.06 ? 1 : rc > 1 - wCool - 0.06 ? 2 : 0;
        hexes.push({ x, z, dn, f, h: 0.4, v: 0, vs: 0, glow: 0, hov: 0, sp: 0, slot, seed, g: 0.55 + Math.random() * 0.65, fr: 0.004 + Math.random() * 0.006 });
      }
    }
    const n = hexes.length;
    const geo = new THREE.CylinderGeometry(HEX_R * 0.92, HEX_R * 0.92, 1, 6);
    geo.translate(0, 0.5, 0);
    cols = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
    cols.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const capGeo = new THREE.CylinderGeometry(HEX_R * 0.86, HEX_R * 0.86, 0.06, 6);
    caps = new THREE.InstancedMesh(capGeo, new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }), n);
    caps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) { cols.setColorAt(i, tmp.set(0x1a2348)); caps.setColorAt(i, tmp.set(0x000000)); }
    scene.add(cols, caps);

    const tex = glowTexture(false), softTex = glowTexture(true);

    groundGlow = new THREE.Mesh(new THREE.PlaneGeometry(MAX_R * 2.8, MAX_R * 2.8), new THREE.MeshBasicMaterial({
      map: softTex, color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    groundGlow.rotation.x = -Math.PI / 2; groundGlow.position.y = 0.02;
    scene.add(groundGlow);

    const spr = (t, c) => new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    core = spr(softTex, 0xffffff); core.position.set(0, 9, 0);
    coreIn = spr(tex, 0xffffff); coreIn.position.set(0, 9, 0);
    scene.add(core, coreIn);

    ringGrp = new THREE.Group();
    ringGrp.position.y = 0.4;
    ringLine = new THREE.Mesh(new THREE.TorusGeometry(RING_R, 0.05, 6, 360), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    ringSoft = new THREE.Mesh(new THREE.TorusGeometry(RING_R, 0.04, 6, 360), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }));
    ringLine.rotation.x = ringSoft.rotation.x = Math.PI / 2;
    const pp = new Float32Array(RING_N * 3);
    for (let i = 0; i < RING_N; i++) {
      const a = -Math.PI / 2 + i / RING_N * Math.PI * 2;
      pp.set([Math.cos(a) * RING_R, 0, Math.sin(a) * RING_R], i * 3);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RING_N * 3), 3));
    beadsS = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.85, map: tex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    beadsL = spr(tex, 0xffffff);
    ringGrp.add(ringLine, beadsS, beadsL);
    scene.add(ringGrp);
    ringSoft.position.y = 0.4;
    scene.add(ringSoft);

    const FN = 230;
    floatData = [];
    for (let i = 0; i < FN; i++) {
      const a = Math.random() * Math.PI * 2, rr = MAX_R * (0.7 + Math.pow(Math.random(), 0.7) * 0.95);
      floatData.push({ kick: 0, x: Math.cos(a) * rr, z: Math.sin(a) * rr, y: 0.5 + Math.random() * 16, s: 0.35 + Math.random() * 0.6,
        rot: Math.random() * 6, spin: (Math.random() - 0.5) * 0.0006, ph: Math.random() * 6.28, sp: 0.0006 + Math.random() * 0.0012 });
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FN * 36), 3));
    fg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FN * 36), 3));
    floaters = new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(floaters);

    const MN = 420, mp = new Float32Array(MN * 3);
    moteData = [];
    for (let i = 0; i < MN; i++) {
      const a = Math.random() * Math.PI * 2, rr = 4 + Math.random() * MAX_R * 1.3;
      const m = { x: Math.cos(a) * rr, y: Math.random() * 30, z: Math.sin(a) * rr, v: 0.008 + Math.random() * 0.025 };
      moteData.push(m); mp.set([m.x, m.y, m.z], i * 3);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    motes = new THREE.Points(mg, new THREE.PointsMaterial({ size: 0.4, map: tex, color: 0xffffff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(motes);

    const rp = new Float32Array(36); hexOutline(rp, 0, 0, 0, 0, 1.7, 0);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    reticle = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 9, 0]), 3));
    beam = new THREE.Line(bg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    hoverSpot = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({
      map: softTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    hoverSpot.rotation.x = -Math.PI / 2;
    scene.add(reticle, beam, hoverSpot);

    shockGeo = new THREE.RingGeometry(0.985, 1, 128);
    shockGeo.rotateX(-Math.PI / 2);
    thinGeo = new THREE.RingGeometry(0.995, 1, 160);
    thinGeo.rotateX(-Math.PI / 2);

    if (THREE.EffectComposer && THREE.RenderPass && THREE.UnrealBloomPass) {
      try {
        composer = new THREE.EffectComposer(renderer);
        composer.addPass(new THREE.RenderPass(scene, camera));
        bloom = new THREE.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.62, 0.5, 0.58);
        composer.addPass(bloom);
      } catch (e) { composer = null; bloom = null; }
    }

    bindPointer();
    window.addEventListener('resize', resize);
    built = true;
    resize();
  }

  function resize() {
    if (!built) return;
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    camera.aspect = w / h;
    camera.fov = w <= 900 ? 58 : 38;
    camera.updateProjectionMatrix();
  }

  function setNdc(e) {
    const r = host.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  }
  function groundHit(anywhere) {
    raycaster.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(hitPlane, p)) return null;
    const d = Math.hypot(p.x, p.z);
    if (anywhere) { if (d > MAX_R * 1.5) p.multiplyScalar(MAX_R * 1.5 / d); return p; }
    return d < MAX_R + 3 ? p : null;
  }
  function bindPointer() {
    host.addEventListener('pointerenter', () => { overStage = true; });
    host.addEventListener('pointerleave', () => { overStage = false; hoverRaw = null; });
    host.addEventListener('pointerdown', e => {
      pressed = true; dragging3 = false;
      downX = lastX = e.clientX; downY = lastY = e.clientY;
      try { host.setPointerCapture(e.pointerId); } catch (err) {}
    });
    host.addEventListener('pointermove', e => {
      overStage = true;
      setNdc(e);
      hoverRaw = groundHit();
      if (!pressed) return;
      if (!dragging3 && Math.hypot(e.clientX - downX, e.clientY - downY) > 6) { dragging3 = true; host.classList.add('drag'); }
      if (dragging3) {
        camAngle -= (e.clientX - lastX) * 0.006;
        camTilt = Math.max(-0.5, Math.min(0.6, camTilt + (e.clientY - lastY) * 0.004));
      }
      lastX = e.clientX; lastY = e.clientY;
    });
    const up = e => {
      if (pressed && !dragging3) {
        setNdc(e);
        const p = groundHit(true);
        pulseAt(p ? p.x : 0, p ? p.z : 0);
      }
      pressed = false; dragging3 = false; host.classList.remove('drag');
      if (e.pointerType !== 'mouse') hoverRaw = null;
    };
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', () => { pressed = false; dragging3 = false; host.classList.remove('drag'); });

    host.addEventListener('wheel', e => {
      e.preventDefault();
      zoomT = Math.max(0.45, Math.min(1.6, zoomT * Math.exp(e.deltaY * 0.0012)));
    }, { passive: false });
    host.addEventListener('dblclick', () => { zoomT = 1; });

    meters.forEach(m => {
      m.el.addEventListener('pointerenter', () => { zoneK = m.k; });
      m.el.addEventListener('pointerleave', () => { if (zoneK === m.k) zoneK = ''; });
    });
  }
  function pulseAt(x, z, thin) {
    const mesh = new THREE.Mesh(thin ? thinGeo : shockGeo, new THREE.MeshBasicMaterial({
      color: thin ? colWhite.clone().lerp(colMid, 0.4) : colGlow, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    mesh.position.set(x, 0.3, z);
    scene.add(mesh);
    waves.push({ x, z, t: performance.now(), mesh, wd: thin ? 1.4 : 10, k: thin ? 0.75 : 1, mo: thin ? 0.45 : 0.75 });
    if (waves.length > 8) { const o = waves.shift(); scene.remove(o.mesh); o.mesh.material.dispose(); }
    if (thin) ringKick = Math.max(ringKick, 0.04);
    else { coreFlash = 1; ringKick = Math.max(ringKick, 0.12); }
  }
  const ZONES = { bass: [20, 150], mid: [150, 2000], treble: [2000, 8000], vocal: [300, 3400] };

  function bandAvg(f0, f1) {
    if (!analyser || !dataArr) return 0;
    const hz = actx.sampleRate / analyser.fftSize;
    const lo = Math.max(1, Math.floor(f0 / hz)), hi = Math.max(lo + 1, Math.floor(f1 / hz));
    let s = 0;
    for (let k = lo; k < hi; k++) s += dataArr[k];
    return s / ((hi - lo) * 255);
  }
  let vPeak = 0, vSlow = 0, vAccent = 0, haloExp = 0, haloExp2 = 0;

  function songColor() { return (songs[curIdx] && songs[curIdx].color) || '#f06595'; }

  function updatePalette() {
    const hsl = {}; tmp.set(accentHex).getHSL(hsl);
    PAL[0].set(accentHex);
    PAL[1].setHSL((hsl.h + 0.93) % 1, Math.min(1, hsl.s * 1.05), Math.min(0.68, hsl.l * 1.02));
    PAL[2].setHSL((hsl.h + 0.13) % 1, Math.min(1, hsl.s * 0.95), Math.min(0.7, hsl.l * 1.05));
    if (!multiColor) { PAL[1].copy(PAL[0]); PAL[2].copy(PAL[0]); }
    for (let k = 0; k < 3; k++) SIDE[k].copy(PAL[k]).multiplyScalar(0.55).lerp(tmp.set(0x2a3366), 0.35);
    colSpark.set('#ffffff').lerp(colGlow, 0.25);
  }
  function applyAccent(hex) {
    if (hex === accentHex) return;
    accentHex = hex;
    colMid.set(hex);
    colGlow.set(hex).lerp(tmp.set('#7fe7ff'), 0.62);
    const hsl = {}; tmp.set(hex).getHSL(hsl);
    colHover.setHSL((hsl.h + 0.45) % 1, 0.9, 0.62);
    thirdEl.style.setProperty('--t-accent', hex);
    thirdEl.style.setProperty('--t-glow', '#' + colGlow.getHexString());
    colLow.set(hex).multiplyScalar(0.1).lerp(tmp.set(0x0c1230), 0.6);
    updatePalette();
    core.material.color.set(hex);
    coreIn.material.color.copy(colWhite).lerp(colGlow, 0.3);
    groundGlow.material.color.set(hex).multiplyScalar(0.32);
    ringLine.material.color.copy(colGlow);
    ringSoft.material.color.copy(colGlow);
    beadsL.material.color.copy(colGlow).lerp(colWhite, 0.55);
    reticle.material.color.copy(colHover);
    beam.material.color.copy(colHover);
    hoverSpot.material.color.copy(colHover);
    const g = bgCv.getContext('2d');
    const base = g.createLinearGradient(0, 0, 0, 512);
    base.addColorStop(0, '#04060f'); base.addColorStop(0.55, '#0a0f27'); base.addColorStop(1, '#05070f');
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    const rg = g.createRadialGradient(256, 230, 0, 256, 230, 300);
    rg.addColorStop(0, hexA(hex, 0.26)); rg.addColorStop(0.45, hexA(hex, 0.08)); rg.addColorStop(1, hexA(hex, 0));
    g.fillStyle = rg; g.fillRect(0, 0, 512, 512);
    const cg = g.createRadialGradient(420, 70, 0, 420, 70, 220);
    cg.addColorStop(0, 'rgba(110,200,255,0.10)'); cg.addColorStop(1, 'rgba(110,200,255,0)');
    g.fillStyle = cg; g.fillRect(0, 0, 512, 512);
    bgTex.needsUpdate = true;
  }
  function hexA(hex, a) {
    const c = new THREE.Color(hex);
    return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
  }

  function frame(t) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(100, Math.max(1, t - (lastT || t)));
    lastT = t;
    const ease = b => 1 - Math.pow(1 - b, dt / 16.7);
    const live = !!analyser && isPlaying && audioSourceConnected;
    const fake = !live && isPlaying;
    const hzBin = analyser ? actx.sampleRate / analyser.fftSize : 21.5;
    const now = performance.now();
    applyAccent(songColor());
    introT = Math.min(1, introT + dt / 2600);

    const vals = live ? {
      bass: bandAvg(20, 150), mid: bandAvg(150, 2000), treble: bandAvg(2000, 8000), vocal: bandAvg(300, 3400)
    } : fake ? {
      bass: 0.5 + 0.3 * Math.sin(t * 0.004), mid: 0.45 + 0.2 * Math.sin(t * 0.003), treble: 0.35 + 0.2 * Math.sin(t * 0.006), vocal: 0.4 + 0.3 * Math.sin(t * 0.0025)
    } : { bass: 0, mid: 0, treble: 0, vocal: 0 };

    if (live || fake) {
      const eNow = vals.bass * 0.55 + vals.mid * 0.45;
      const flux = eNow - eSlow;
      eSlow += (eNow - eSlow) * ease(0.025);
      fluxAvg += (Math.abs(flux) - fluxAvg) * ease(0.01);
      if (introT >= 1 && now > nextAuto && (flux > Math.max(0.045, fluxAvg * 2.8) || vAccent > 0.75)) {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * MAX_R * 0.6;
        pulseAt(Math.cos(a) * rr, Math.sin(a) * rr, true);
        nextAuto = now + 3500 + Math.random() * 4500;
      }
    }

    const hovering = overStage && hoverRaw && !dragging3;
    hoverAmt += ((hovering ? 1 : 0) - hoverAmt) * ease(hovering ? 0.18 : 0.08);
    if (hoverRaw) { hoverPt.x += (hoverRaw.x - hoverPt.x) * ease(0.3); hoverPt.z += (hoverRaw.z - hoverPt.z) * ease(0.3); }
    zoneAmt += ((zoneK ? 1 : 0) - zoneAmt) * ease(0.12);
    const zr = ZONES[zoneK] || null;
    while (waves.length && now - waves[0].t > WAVE_LIFE) { const o = waves.shift(); scene.remove(o.mesh); o.mesh.material.dispose(); }
    waves.forEach(w => {
      w.age = (now - w.t) / WAVE_LIFE; w.r = (now - w.t) * WAVE_SPEED;
      w.amp = Math.pow(1 - w.age, 1.3);
      w.mesh.scale.set(Math.max(0.1, w.r), 1, Math.max(0.1, w.r));
      w.mesh.position.y = 3.4;
      w.mesh.material.opacity = w.amp * w.mo;
      const dc = Math.hypot(w.x, w.z);
      if (!w.hitRing && w.r > RING_R - dc) { w.hitRing = true; ringKick = Math.max(ringKick, 0.07 * w.amp); }
    });

    {
      const tf = vals.treble - tSlow;
      tSlow += (vals.treble - tSlow) * ease(0.05);
      tAvg += (Math.abs(tf) - tAvg) * ease(0.01);
      let n = Math.random() < dt * (viewMode === 'stars' ? 0.012 : 0.004) ? 1 : 0;
      if ((live || fake) && tf > Math.max(0.025, tAvg * 2.2)) n += Math.round(6 + tf * 90);
      if (viewMode === 'stars') n *= 2;
      for (let k = 0; k < n; k++) {
        const hx = hexes[(Math.random() * hexes.length) | 0];
        hx.sp = Math.max(hx.sp, 0.7 + Math.random() * 0.3);
      }
    }
    histT += dt;
    while (histT > 40) {
      histT -= 40;
      hist.copyWithin(1, 0);
      hist[0] = live || fake ? Math.min(1, vals.bass * 0.7 + vals.mid * 0.5) : 0.05;
    }
    const spDecay = Math.pow(0.9, dt / 16.7);

    let best = 1e9; nearest = -1;
    for (let i = 0; i < hexes.length; i++) {
      const hx = hexes[i];
      let v;
      if (live) {
        const bin = Math.min(dataArr.length - 1, Math.floor(hx.f / hzBin));
        v = dataArr[bin] / 255;
      } else if (fake) {
        v = 0.35 + 0.3 * Math.sin(t * 0.003 - hx.dn * 8 + Math.sin(hx.seed) * 1.5);
      } else {
        v = 0.07 + 0.04 * Math.sin(t * 0.001 + hx.seed);
      }
      hx.v = v;
      const dome = 0.3 + 1.5 * Math.pow(1 - hx.dn * hx.dn, 1.5);
      hx.vs += (v - hx.vs) * ease(0.035);
      const vr = Math.max(0, (v - 0.3) / 0.7), rise = Math.max(0, v - hx.vs - 0.02);
      const flick = 0.78 + 0.22 * Math.sin(t * hx.fr + hx.seed);
      let sound = (Math.pow(vr, 2.3) * 8 + rise * 18) * hx.g * flick * (1 - hx.dn * 0.4);
      if (viewMode === 'ripple') {
        const hv = hist[Math.min(hist.length - 1, Math.floor(hx.dn * (hist.length - 1)))];
        sound = Math.pow(hv, 1.6) * 9 * (0.75 + hx.g * 0.35) * (1 - hx.dn * 0.35) + rise * 6 * hx.g;
      } else if (viewMode === 'stars') sound *= 0.22;
      hx.sp *= spDecay;
      const dxh = hx.x - hoverPt.x, dzh = hx.z - hoverPt.z, d2 = dxh * dxh + dzh * dzh;
      const hb = hoverAmt * Math.exp(-d2 / 16);
      if (hovering && d2 < best) { best = d2; nearest = i; }
      let wv = 0;
      for (let k = 0; k < waves.length; k++) {
        const w = waves[k], dw = Math.hypot(hx.x - w.x, hx.z - w.z);
        wv += Math.exp(-(dw - w.r) * (dw - w.r) / w.wd) * w.amp * w.k;
      }
      const zn = zr && hx.f >= zr[0] && hx.f < zr[1] ? zoneAmt : 0;
      const target = (viewMode === 'stars' ? dome * 0.45 : dome) + sound + hb * 3.2 + wv * 5.5 + zn * 1.4 + hx.sp * 0.8;
      hx.h += (target - hx.h) * ease(target > hx.h ? 0.45 : 0.1);
      const gl = Math.min(1.8, wv * 1.6 + zn * 0.7);
      hx.glow += (gl - hx.glow) * ease(0.25);
      hx.hov += (hb - hx.hov) * ease(0.3);

      dummy.position.set(hx.x, 0, hx.z);
      dummy.scale.set(1, hx.h, 1);
      dummy.updateMatrix();
      cols.setMatrixAt(i, dummy.matrix);
      dummy.position.set(hx.x, hx.h + 0.03, hx.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);

      const k = Math.min(1, (hx.h - dome * 0.6) / 8);
      const pc = PAL[hx.slot], sc = SIDE[hx.slot];
      tmp.copy(colLow).lerp(sc, Math.min(1, 0.1 + k * 1.3));
      if (k > 0.7) tmp.lerp(colWhite, (k - 0.7) * 0.5);
      tmp.lerp(colGlow, Math.min(0.7, hx.glow * 0.5));
      tmp.lerp(colHover, Math.min(0.85, hx.hov * 0.9));
      cols.setColorAt(i, tmp);
      let lum = 0.1 + Math.pow(k, 1.4) * 0.8 + hx.glow * 0.85;
      if (viewMode === 'stars') lum = 0.12 + Math.pow(Math.max(0, hx.v), 1.5) * 1.3 + hx.glow * 0.85;
      tmp2.copy(pc).lerp(colWhite, Math.min(0.35, Math.max(0, 0.3 - hx.dn) + k * 0.15)).lerp(colGlow, Math.min(1, hx.glow * 0.7)).lerp(colHover, Math.min(1, hx.hov * 1.1)).lerp(colSpark, Math.min(1, hx.sp)).multiplyScalar(lum + hx.hov * 0.9 + hx.sp * 1.6);
      caps.setColorAt(i, tmp2);
    }
    cols.instanceMatrix.needsUpdate = true; cols.instanceColor.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true; caps.instanceColor.needsUpdate = true;

    meters.forEach(m => { m.v += (vals[m.k] - m.v) * ease(0.25); m.fill.style.transform = `scaleX(${m.v.toFixed(3)})`; });
    if (t - lastUI > 90) {
      lastUI = t;
      meters.forEach(m => { m.val.textContent = (m.v * 100).toFixed(1); });
    }

    coreFlash *= Math.pow(0.93, dt / 16.7);
    const coreHover = hoverAmt * Math.exp(-(hoverPt.x * hoverPt.x + hoverPt.z * hoverPt.z) / 30);
    const cs = 6 + vals.bass * 6 + env * 2 + coreFlash * 6 + coreHover * 4;
    core.scale.setScalar(cs);
    core.material.opacity = 0.22 + vals.bass * 0.22 + coreFlash * 0.3;
    coreIn.scale.setScalar(cs * 0.28);
    coreIn.material.opacity = 0.35 + vals.bass * 0.25;
    core.position.y = coreIn.position.y = 9.5 + vals.bass * 2;

    const voc = vals.vocal;
    vPeak = Math.max(voc, vPeak * Math.pow(0.999, dt / 16.7));
    const vn = vPeak > 0 ? Math.min(1, voc / vPeak) : 0;
    const accent = vn > 0.55 ? Math.max(0, vn - vSlow) : 0;
    vSlow += (vn - vSlow) * ease(0.12);
    vAccent = Math.max(Math.min(1, accent * 1.5), vAccent * Math.pow(0.86, dt / 16.7));
    ringKick *= Math.pow(0.9, dt / 16.7);
    const tgt = vn * vn * 0.1 + vAccent * 0.14 + ringKick;
    haloExp += (tgt - haloExp) * ease(tgt > haloExp ? 0.45 : 0.12);
    haloExp2 += (haloExp - haloExp2) * ease(0.08);
    ringGrp.scale.setScalar(1 + haloExp * 0.7);
    ringSoft.scale.setScalar(1 + 0.04 + haloExp2 * 1.2);
    ringLine.material.opacity = 0.18 + haloExp * 1.5;
    ringSoft.material.opacity = 0.05 + haloExp2 * 1.2;
    const dur = audio.duration, prog = isFinite(dur) && dur > 0 ? (audio.currentTime || 0) / dur : 0;
    const rc = beadsS.geometry.attributes.color.array, headI = prog * RING_N;
    for (let i = 0; i < RING_N; i++) {
      let b;
      if (i <= headI) {
        const near = Math.max(0, 1 - (headI - i) / 40);
        b = 0.55 + near * 0.8 + vAccent * 0.4 + 0.12 * Math.sin(t * 0.004 + i * 0.35);
      } else b = 0.1;
      rc[i * 3] = colGlow.r * b; rc[i * 3 + 1] = colGlow.g * b; rc[i * 3 + 2] = colGlow.b * b;
    }
    beadsS.geometry.attributes.color.needsUpdate = true;
    const ha = -Math.PI / 2 + prog * Math.PI * 2;
    beadsL.position.set(Math.cos(ha) * RING_R, 0, Math.sin(ha) * RING_R);
    beadsL.scale.setScalar(4 + vAccent * 4 + haloExp * 8);
    tOrb.style.setProperty('--b', vals.bass.toFixed(2));
    tOrb.style.setProperty('--v', Math.min(1, vAccent + haloExp * 2).toFixed(2));

    const fp = floaters.geometry.attributes.position.array, fc = floaters.geometry.attributes.color.array;
    for (let i = 0, o = 0; i < floatData.length; i++) {
      const f = floatData[i];
      f.rot += f.spin * dt;
      let wk = 0;
      for (let k = 0; k < waves.length; k++) {
        const w = waves[k], dw = Math.hypot(f.x - w.x, f.z - w.z);
        wk += Math.exp(-(dw - w.r) * (dw - w.r) / (w.wd * 0.6)) * w.amp * w.k;
      }
      f.kick += (Math.min(1.5, wk) - f.kick) * ease(wk > f.kick ? 0.5 : 0.06);
      const y = f.y + Math.sin(t * f.sp + f.ph) * 0.8 + f.kick * 3;
      hexOutline(fp, i * 36, f.x, y, f.z, f.s * (1 + f.kick * 0.6), f.rot + f.kick);
      const tw = 0.12 + (0.5 + 0.5 * Math.sin(t * f.sp * 3 + f.ph)) * (0.15 + vals.treble * 0.9) + f.kick * 1.2;
      for (let k = 0; k < 12; k++) { fc[o++] = colGlow.r * tw; fc[o++] = colGlow.g * tw; fc[o++] = colGlow.b * tw; }
    }
    floaters.geometry.attributes.position.needsUpdate = true;
    floaters.geometry.attributes.color.needsUpdate = true;

    const arr = motes.geometry.attributes.position.array;
    const lift = 1 + (vals.mid + vals.treble) * 2;
    for (let i = 0; i < moteData.length; i++) {
      const m = moteData[i];
      let mk = 0;
      for (let k = 0; k < waves.length; k++) {
        const w = waves[k], dw = Math.hypot(m.x - w.x, m.z - w.z);
        mk += Math.exp(-(dw - w.r) * (dw - w.r) / (w.wd * 0.5)) * w.amp * w.k;
      }
      m.y += (m.v * lift + mk * 0.35) * dt / 16.7;
      if (m.y > 32) m.y = 0;
      arr[i * 3 + 1] = m.y;
    }
    motes.geometry.attributes.position.needsUpdate = true;

    if (nearest >= 0) {
      const hx = hexes[nearest];
      reticle.position.set(hx.x, hx.h + 0.12, hx.z);
      beam.position.set(hx.x, hx.h, hx.z);
      const s = 1.15 + Math.sin(t * 0.008) * 0.12;
      reticle.scale.set(s, 1, s);
      reticle.rotation.y += 0.0015 * dt;
    }
    hoverSpot.position.set(hoverPt.x, 0.05, hoverPt.z);
    hoverSpot.material.opacity = hoverAmt * 0.55;
    reticle.material.opacity = hoverAmt;
    beam.material.opacity = hoverAmt * 0.6;

    if (!dragging3) camAngle += (cruise ? 0.00042 : 0.000085) * dt;
    const px = pointer.sx, py = pointer.sy;
    const ie = 1 - Math.pow(1 - introT, 3);
    zoom += (zoomT - zoom) * ease(0.12);
    const cz = cruise ? 1 + 0.16 * Math.sin(t * 0.00035) : 1;
    const dist = (150 + (76 - 150) * ie) * zoom * cz;
    const height = (100 + (34 - 100) * ie + camTilt * 30 - py * 5 + (cruise ? 9 * Math.sin(t * 0.00027) : 0)) * zoom * cz;
    const ang = camAngle + px * 0.18 - (1 - ie) * 0.9;
    camera.position.set(Math.cos(ang) * dist, height, Math.sin(ang) * dist);
    camera.lookAt(0, -1.5, 0);

    if (composer) {
      bloom.strength = 0.62 + vals.bass * 0.22 + coreFlash * 0.3;
      composer.render();
    } else renderer.render(scene, camera);
    if (shotPending) { shotPending = false; saveShot(); }

    if (nearest >= 0 && hoverAmt > 0.4) {
      const hx = hexes[nearest];
      const v3 = new THREE.Vector3(hx.x, hx.h, hx.z).project(camera);
      const sx = (v3.x * 0.5 + 0.5) * innerWidth, sy = (-v3.y * 0.5 + 0.5) * innerHeight;
      tip.style.transform = `translate(${(sx + 16).toFixed(0)}px, ${(sy - 34).toFixed(0)}px)`;
      tipHz.textContent = hx.f >= 1000 ? (hx.f / 1000).toFixed(1) + ' kHz' : Math.round(hx.f) + ' Hz';
      tipLv.textContent = (hx.v * 100).toFixed(1);
      tip.classList.add('show');
    } else tip.classList.remove('show');

    updateInfo();
    updateLyrics(dt);
  }

  let infoIdx = -1;
  function updateInfo() {
    const s = songs[curIdx];
    if (!s) return;
    if (infoIdx !== curIdx || tName.textContent !== s.name) {
      infoIdx = curIdx;
      tName.textContent = s.name;
      tArtist.textContent = s.author;
      tShape.textContent = s.shapeLabel || '✦ NOW RESONATING';
      loadLyrics(s);
    }
    const cur = audio.currentTime || 0, dur = audio.duration;
    tTime.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    tProg.style.width = (isFinite(dur) && dur > 0 ? cur / dur * 100 : 0) + '%';
    tPlay.textContent = isPlaying ? '⏸' : '▶';
  }
  tProgBar.addEventListener('click', e => {
    const dur = audio.duration;
    if (!isFinite(dur) || dur <= 0) return;
    const r = tProgBar.getBoundingClientRect();
    audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur;
  });

  const lyricCache = {};
  let lyricKey = '', lines = [], lyricMode = 'none', lineIdx = -2, lineEls = [], listY = 0;
  let lyricOffset = 0;

  function parseLRC(text) {
    const out = [];
    const om = String(text).match(/\[offset:\s*([+-]?\d+)\s*\]/i);
    const shift = om ? parseInt(om[1], 10) / 1000 : 0;
    String(text).split(/\r?\n/).forEach(row => {
      const stamps = [...row.matchAll(/\[(\d{1,2}):(\d{1,2}(?:\.\d{1,3})?)\]/g)];
      if (!stamps.length) return;
      const words = row.replace(/\[[^\]]*\]/g, '').trim();
      stamps.forEach(m => out.push({ t: Math.max(0, parseInt(m[1], 10) * 60 + parseFloat(m[2]) - shift), text: words }));
    });
    return out.sort((a, b) => a.t - b.t);
  }

  function setStatus(msg) { lStatus.textContent = msg || ''; }

  function renderList(arr, mode) {
    listEl.className = 't-l-list ' + mode;
    listEl.innerHTML = '';
    arr.forEach((ln, i) => {
      const d = document.createElement('div');
      d.className = 't-ln';
      d.textContent = ln.text || '♪';
      if (mode === 'synced') d.title = '跳到這一句';
      d.addEventListener('click', () => seekLine(i));
      listEl.appendChild(d);
    });
    lineEls = [...listEl.children];
    lineIdx = -2;
  }
  function seekLine(i) {
    if (lyricMode !== 'synced' || !lines[i]) return;
    audio.currentTime = Math.max(0, lines[i].t + lyricOffset - 0.05);
    if (!isPlaying) { userPaused = false; togglePlay(); }
  }
  function setCur(i) {
    lineEls.forEach((el, k) => {
      el.classList.toggle('cur', k === i);
      el.classList.toggle('near', i >= 0 && Math.abs(k - i) === 1);
      if (k !== i) el.style.removeProperty('--p');
    });
  }

  const offEl = $t('t-l-off');
  function offKey() { return 'ne-lrc-offset:' + lyricKey; }
  function showOffset() {
    const v = lyricOffset;
    offEl.textContent = v === 0 ? '歌詞時間 ±0.0 秒' : (v > 0 ? '歌詞延後 ' : '歌詞提早 ') + Math.abs(v).toFixed(1) + ' 秒';
    offEl.classList.toggle('changed', v !== 0);
  }
  function nudgeOffset(d) {
    lyricOffset = Math.round((lyricOffset + d) * 10) / 10;
    try { lyricOffset === 0 ? localStorage.removeItem(offKey()) : localStorage.setItem(offKey(), String(lyricOffset)); } catch (e) {}
    showOffset();
  }
  $t('t-l-early').addEventListener('click', () => nudgeOffset(-0.2));
  $t('t-l-late').addEventListener('click', () => nudgeOffset(0.2));
  offEl.addEventListener('click', () => nudgeOffset(-lyricOffset));

  async function loadLyrics(song) {
    const key = song.name + '|' + song.author;
    lyricKey = key; lines = []; lyricMode = 'loading';
    try { lyricOffset = parseFloat(localStorage.getItem(offKey())) || 0; } catch (e) { lyricOffset = 0; }
    showOffset();
    renderList([{ text: '♪' }], 'solo'); setCur(0);
    if (song.lrc) {
      lines = parseLRC(song.lrc);
      if (lines.length) { lyricMode = 'synced'; renderList(lines, 'synced'); setStatus('使用你匯入的歌詞檔'); }
      else { lyricMode = 'none'; setStatus('歌詞檔裡沒有時間標記'); }
      return;
    }
    if (lyricCache[key]) return useRecord(lyricCache[key]);
    setStatus('正在尋找同步歌詞…');
    try {
      const dur = await waitDuration();
      if (lyricKey !== key) return;
      const artist = song.author && song.author !== '未知旅人' ? song.author : '';
      let rec = null;
      if (artist) {
        const p = new URLSearchParams({ track_name: song.name, artist_name: artist });
        if (dur > 0) p.set('duration', Math.round(dur));
        const r = await fetch('https://lrclib.net/api/get?' + p);
        if (r.status === 429) throw new Error('busy');
        if (r.ok) rec = await r.json();
      }
      if (!rec || (!rec.syncedLyrics && !rec.instrumental)) {
        await new Promise(res => setTimeout(res, 300));
        const p = new URLSearchParams({ q: (song.name + ' ' + artist).trim() });
        const r = await fetch('https://lrclib.net/api/search?' + p);
        if (r.status === 429) throw new Error('busy');
        if (r.ok) {
          const list = await r.json();
          const a0 = artist.split(/[&,、]/)[0].trim().toLowerCase();
          const score = x => (x.syncedLyrics ? 0 : x.plainLyrics ? 1000 : 2000)
            + (dur > 0 && x.duration ? Math.abs(x.duration - dur) : 30)
            + (a0 && String(x.artistName || '').toLowerCase().includes(a0) ? 0 : 15);
          const best = list.filter(x => x.syncedLyrics || x.plainLyrics || x.instrumental).sort((a, b) => score(a) - score(b))[0];
          rec = best || rec;
        }
      }
      lyricCache[key] = rec || { none: true };
      if (lyricKey === key) useRecord(lyricCache[key]);
    } catch (e) {
      if (lyricKey !== key) return;
      lyricMode = 'none';
      setStatus(e.message === 'busy' ? '歌詞資料庫忙碌中，稍後切回這首再試' : '無法連線到歌詞資料庫（需要網路）');
    }
  }
  function waitDuration() {
    return new Promise(res => {
      if (isFinite(audio.duration) && audio.duration > 0) return res(audio.duration);
      const done = () => { audio.removeEventListener('loadedmetadata', done); clearTimeout(tm); res(isFinite(audio.duration) ? audio.duration : 0); };
      const tm = setTimeout(done, 4000);
      audio.addEventListener('loadedmetadata', done);
    });
  }
  function useRecord(rec) {
    if (rec.instrumental) { lyricMode = 'none'; renderList([{ text: '♪ 純音樂' }], 'solo'); setCur(0); setStatus(''); return; }
    if (rec.syncedLyrics) {
      lines = parseLRC(rec.syncedLyrics);
      lyricMode = 'synced'; renderList(lines, 'synced');
      const dur = audio.duration;
      if (rec.duration && isFinite(dur) && Math.abs(rec.duration - dur) > 3)
        setStatus('找到的歌詞和你的音樂檔長度不同，可能是不同版本；對不上時可以用下面的提早 / 延後調整');
      else setStatus('歌詞來源：LRCLIB · 點一句可以跳過去');
      return;
    }
    if (rec.plainLyrics) {
      lines = rec.plainLyrics.split(/\r?\n/).filter(x => x.trim()).map(text => ({ text }));
      lyricMode = 'plain'; renderList(lines, 'plain'); setStatus('這首只找到沒有時間標記的歌詞，依進度大略顯示'); return;
    }
    lyricMode = 'none';
    renderList([{ text: '找不到這首歌的同步歌詞' }], 'solo'); setCur(0);
    setStatus('可以在第二頁匯入時附上 .lrc 歌詞檔');
  }

  function updateLyrics(dt) {
    const ct = (audio.currentTime || 0) + 0.15 - lyricOffset;
    let i = lyricMode === 'none' || lyricMode === 'loading' ? 0 : -1;
    if (lyricMode === 'synced' && lines.length) {
      for (let k = 0; k < lines.length; k++) { if (lines[k].t <= ct) i = k; else break; }
    } else if (lyricMode === 'plain' && lines.length) {
      const dur = audio.duration;
      i = isFinite(dur) && dur > 0 ? Math.min(lines.length - 1, Math.floor(ct / dur * lines.length)) : 0;
    }
    if (i !== lineIdx) { lineIdx = i; setCur(i); }
    const el = lineEls[i];
    if (el) {
      let p = 1;
      if (lyricMode === 'synced') {
        const end = lines[i + 1] ? lines[i + 1].t : lines[i].t + 5;
        p = Math.max(0, Math.min(1, (ct - lines[i].t) / Math.max(0.3, end - lines[i].t)));
      }
      el.style.setProperty('--p', (p * 100).toFixed(1) + '%');
    }
    const focus = lineEls[Math.max(0, i)];
    if (focus) {
      const view = listEl.parentElement.clientHeight;
      const target = view / 2 - (focus.offsetTop + focus.offsetHeight / 2);
      listY += (target - listY) * (1 - Math.pow(1 - 0.14, dt / 16.7));
      listEl.style.transform = `translateY(${listY.toFixed(1)}px)`;
    }
  }

  function ensureThree() {
    if (typeof THREE !== 'undefined') return Promise.resolve();
    return new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
      sc.onload = () => typeof THREE !== 'undefined' ? res() : rej(new Error('3D 元件載入失敗'));
      sc.onerror = () => rej(new Error('3D 元件載入失敗，請確認電腦有連上網路'));
      document.head.appendChild(sc);
    });
  }
  async function enterThird() {
    await ensureThree();
    if (!built) build();
    nextPage.classList.remove('active');
    thirdEl.classList.add('active');
    infoIdx = -1; introT = 0; nextAuto = performance.now() + 4000;
    setTimeout(() => { if (running) pulseAt(0, 0); }, 1500);
    if (!running) { running = true; lastT = 0; requestAnimationFrame(frame); }
  }
  function leaveThird() {
    thirdEl.classList.remove('active');
    nextPage.classList.add('active');
    running = false;
    tip.classList.remove('show');
  }
  window.enterThird = enterThird;

  const toast = $t('t-toast');
  let toastTimer = 0;
  function showToast(msg) {
    toast.textContent = msg; toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  }
  const MODE_NAME = { spectrum: '頻譜：中心低音、外圈高音', ripple: '漣漪：能量從中心一圈圈往外傳', stars: '星塵：晶柱壓低，頂端像星空一樣閃爍' };
  function setMode(m) {
    viewMode = m;
    document.querySelectorAll('.tm-item[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === m));
    showToast(MODE_NAME[m]);
  }
  document.querySelectorAll('.tm-item[data-v]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.v)));
  document.querySelectorAll('.tm-item[data-c]').forEach(b => b.addEventListener('click', () => {
    multiColor = b.dataset.c === 'multi';
    document.querySelectorAll('.tm-item[data-c]').forEach(x => x.classList.toggle('on', x === b));
    if (built) updatePalette();
    showToast(multiColor ? '多彩：低音區夾雜一種配色、高音區夾雜另一種' : '單色：只用這首歌的代表色');
  }));
  $t('t-cruise').addEventListener('click', e => {
    cruise = !cruise;
    e.currentTarget.classList.toggle('on', cruise);
    showToast(cruise ? '自動巡航：鏡頭自己繞著星港移動' : '巡航關閉');
  });
  $t('t-reset').addEventListener('click', () => { zoomT = 1; camTilt = 0; showToast('視角已重設'); });

  const menu = $t('t-menu'), panel = $t('tm-panel');
  let menuPanel = '';
  function openPanel(p) {
    menuPanel = menuPanel === p ? '' : p;
    menu.classList.toggle('has-panel', !!menuPanel);
    menu.querySelectorAll('.tm-orb').forEach(o => o.classList.toggle('on', o.dataset.p === menuPanel));
    if (!menuPanel) return;
    const list = menu.querySelector(`.tm-list[data-p="${p}"]`);
    menu.querySelectorAll('.tm-list').forEach(l => l.classList.toggle('show', l === list));
    $t('tm-title').textContent = list.dataset.title;
    $t('tm-sub').textContent = list.dataset.sub;
    const orb = menu.querySelector(`.tm-orb[data-p="${p}"]`);
    panel.style.setProperty('--ay', (orb.offsetTop + orb.offsetHeight / 2) + 'px');
  }
  function closeMenu() { menu.classList.remove('open', 'has-panel'); menuPanel = ''; menu.querySelectorAll('.tm-orb').forEach(o => o.classList.remove('on')); }
  $t('tm-trigger').addEventListener('click', () => {
    if (menu.classList.contains('open')) closeMenu(); else menu.classList.add('open');
  });
  menu.querySelectorAll('.tm-orb').forEach(o => o.addEventListener('click', () => openPanel(o.dataset.p)));
  document.addEventListener('pointerdown', e => { if (menu.classList.contains('open') && !menu.contains(e.target)) closeMenu(); });
  $t('t-shot').addEventListener('click', () => { if (running) shotPending = true; });
  function saveShot() {
    try {
      const a = document.createElement('a');
      a.href = renderer.domElement.toDataURL('image/png');
      a.download = '共振星港-' + ((songs[curIdx] && songs[curIdx].name) || 'resonance').replace(/[\\/:*?"<>|]/g, '') + '.png';
      a.click();
      showToast('已儲存截圖');
    } catch (err) { showToast('這個瀏覽器不能截圖'); }
  }
  $t('t-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (thirdEl.requestFullscreen) thirdEl.requestFullscreen().catch(() => showToast('這個瀏覽器不支援全螢幕'));
  });
  document.addEventListener('fullscreenchange', () => $t('t-full').classList.toggle('on', !!document.fullscreenElement));
  $t('t-back').addEventListener('click', leaveThird);
  $t('t-play').addEventListener('click', () => { userPaused = isPlaying; togglePlay(); });
  $t('t-prev').addEventListener('click', () => { if (curIdx > 0) playSong(curIdx - 1); });
  $t('t-next').addEventListener('click', () => { if (curIdx < songs.length - 1) playSong(curIdx + 1); });
  window.addEventListener('keydown', e => {
    if (!thirdEl.classList.contains('active')) return;
    if (e.key === 'Escape') { if (menu.classList.contains('open')) closeMenu(); else if (!document.fullscreenElement) leaveThird(); }
    else if (e.key === '[') nudgeOffset(-0.2);
    else if (e.key === ']') nudgeOffset(0.2);
    else if (e.key === '1') setMode('spectrum');
    else if (e.key === '2') setMode('ripple');
    else if (e.key === '3') setMode('stars');
    else if (e.code === 'Space' && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) {
      e.preventDefault(); userPaused = isPlaying; togglePlay();
    }
  });
})();