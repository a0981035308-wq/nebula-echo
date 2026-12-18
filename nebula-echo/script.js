const songs = [
  { name: 'STAY', author: 'The Kid LAROI & Justin Bieber', src: 'Stay.mp3', shape: 'heart', shapeLabel: '✦ 星塵之心 · HEART', color: '#f06595' },
  { name: 'Stuck With Me', author: 'Tinashe & Little Dragon', src: 'Stuck With Me.m4a', shape: 'flower', shapeLabel: '✦ 星雲蓮花 · LOTUS', color: '#b197fc' },
  { name: 'Wake', author: 'Hillsong Young & Free', src: 'Wake.m4a', shape: 'dawn', shapeLabel: '✦ 破曉日冕 · CORONA', color: '#fcc419' },
  { name: 'Way Back Home', author: 'SHAUN', src: 'Way Back Home.aac', shape: 'compass', shapeLabel: '✦ 北極星羅盤 · POLARIS', color: '#4dabf7' },
  { name: '前前前世', author: 'RADWIMPS', src: '前前前世.m4a', shape: 'comet', shapeLabel: '✦ 雙子彗星 · TWIN COMET', color: '#63e6be' },
  { name: '玻璃', author: 'Gareth.T', src: '玻璃.m4a', shape: 'crystal', shapeLabel: '✦ 水晶稜鏡 · PRISM', color: '#a5d8ff' },
  { name: '畫中游', author: '王秋實', src: '畫中游.aac', shape: 'koi', shapeLabel: '✦ 雙魚戲水 · TWIN KOI', color: '#ff8787' },
  { name: '熱戀夏季', author: '楊郡安', src: '熱戀夏季.m4a', shape: 'summer', shapeLabel: '✦ 盛夏烈陽 · SOLSTICE', color: '#ffd43b' }
];

let curIdx = 0;
let isManaging = false;
let mode = 'home';
let isPlaying = false;
let isWarping = false;

const isLocalFile = location.protocol === 'file:';
const audio = document.getElementById('bg-audio');
if (!isLocalFile) {
  audio.crossOrigin = 'anonymous';
}

let actx, analyser, dataArr;
let audioSourceConnected = false;
let masterGain = null;
let volume = 0.8, lastVolume = 0.8;
try {
  const v = parseFloat(localStorage.getItem('ne-volume'));
  if (isFinite(v)) volume = Math.min(1, Math.max(0, v));
} catch (e) {}
let homeTimer = null;

function ensureAudio() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = actx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.55;
    dataArr = new Uint8Array(analyser.frequencyBinCount);
    masterGain = actx.createGain();
    masterGain.gain.value = volume;
    masterGain.connect(actx.destination);
    analyser.connect(masterGain);

    if (!isLocalFile) {
      try {
        const src = actx.createMediaElementSource(audio);
        src.connect(analyser);
        audioSourceConnected = true;
      } catch (e) {
        audioSourceConnected = false;
      }
    }
  }
  if (actx.state === 'suspended') actx.resume();
}

let noiseBuf;
function noise() {
  if (!noiseBuf) {
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 3, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = actx.createBufferSource();
  n.buffer = noiseBuf;
  return n;
}
function voice(src, out, t, dur, vol, attack, filterType, f0, f1) {
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (filterType) {
    const f = actx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1 || f0, t + dur);
    src.connect(f); f.connect(g);
  } else src.connect(g);
  g.connect(out);
  src.start(t); src.stop(t + dur + 0.05);
}
function tone(type, freq, to, t, dur) {
  const o = actx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  return o;
}
function playWarpSound() {
  ensureAudio();
  const t = actx.currentTime, out = masterGain;
  voice(noise(), out, t + 0.6, 2.4, 0.3, 2.1, 'bandpass', 250, 6500);
  voice(tone('sine', 110, 880, t + 0.6, 2.3), out, t + 0.6, 2.4, 0.14, 2);
  voice(tone('sine', 120, 40, t + 2.9, 0.8), out, t + 2.9, 0.8, 0.4, 0.01);
  [1174.66, 1760].forEach(f => voice(tone('sine', f, 0, t + 2.9, 1.5), out, t + 2.9, 1.5, 0.1, 0.01));
}

let homeBus = null;
function startHomeSynth() {
  ensureAudio();
  stopHomeSynth();
  const bus = homeBus = actx.createGain();
  bus.gain.value = 0.75;
  const delay = actx.createDelay(1), fb = actx.createGain(), wet = actx.createGain();
  delay.delayTime.value = 0.23; fb.gain.value = 0.28; wet.gain.value = 0.25;
  bus.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(analyser);
  const comp = actx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
  bus.connect(comp); comp.connect(analyser);
  const piano = (midi, t, vol, dur) => {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    [1, 0.42, 0.2, 0.09].forEach((amp, i) => {
      const d = dur / (1 + i * 0.6);
      voice(tone('sine', f * (i + 1) * (1 + i * i * 0.0004), 0, t, d), bus, t, d, vol * amp, 0.006);
    });
  };
  const chord = [[52, 59, 62, 66, 67], [48, 55, 59, 64, 67], [43, 55, 59, 62, 69], [50, 57, 62, 64, 69]];
  const melody = [[78, 0, 0, 79, 0, 0, 74, 0], [76, 0, 0, 0, 79, 0, 0, 0], [74, 0, 0, 71, 0, 0, 74, 0], [76, 0, 0, 0, 74, 0, 0, 0]];
  const STEP = 60 / 96 / 2;
  let step = 0, nextAt = 0;
  function tick() {
    if (actx.state !== 'running') return;
    if (nextAt < actx.currentTime) nextAt = actx.currentTime + 0.05;
    while (nextAt < actx.currentTime + 1) {
      const t = nextAt, s = step % 8, bar = Math.floor(step / 8) % 4, ch = chord[bar];
      piano(ch[[0, 1, 2, 4, 3, 4, 2, 1][s]], t, s ? 0.08 : 0.11, 2.2);
      if (melody[bar][s]) piano(melody[bar][s], t + 0.012, 0.15, 2.2);
      if (s === 0) ch.slice(1, 4).forEach(m => {
        const len = STEP * 9;
        voice(tone('sine', 440 * Math.pow(2, (m - 69) / 12), 0, t, len), bus, t, len, 0.03, 1);
      });
      if (s === 0 || s === 4) voice(tone('sine', 100, 45, t, 0.2), bus, t, 0.25, 0.2, 0.02);
      if (s % 2 === 1) voice(noise(), bus, t, 0.07, 0.014, 0.012, 'highpass', 7000);
      step++;
      nextAt += STEP;
    }
  }
  tick();
  homeTimer = setInterval(tick, 50);
}

function stopHomeSynth() {
  if (homeTimer) { clearInterval(homeTimer); homeTimer = null; }
  if (homeBus) { homeBus.disconnect(); homeBus = null; }
}

function fmtTime(sec) {
  if (!isFinite(sec)) return '00:00';
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const playBtn = document.getElementById('play-btn');
const timeEl = document.getElementById('time');
const progFill = document.getElementById('progress-fill');
const statusEl = document.getElementById('status');
const discEl = document.getElementById('vinyl-disc');
const mute2 = document.getElementById('mute-2');

function syncPlayUI() {
  playBtn.textContent = isPlaying ? '⏸' : '▶';
  statusEl.textContent = isPlaying ? '44.1 kHz · 立體聲 · 播放中' : '44.1 kHz · 立體聲 · 已暫停';
  discEl.style.animationPlayState = isPlaying ? 'running' : 'paused';
  mute2.textContent = isPlaying ? '🔊 關閉音樂' : '🔇 開啟音樂';
  mute2.classList.toggle('off', !isPlaying);
}

function togglePlay() {
  ensureAudio();
  if (isPlaying) {
    isPlaying = false;
    stopHomeSynth();
    audio.pause();
  } else {
    isPlaying = true;
    if (mode === 'home') startHomeSynth();
    else audio.play().catch(() => {});
  }
  syncPlayUI();
}

let userPaused = false;
function bootHomeMusicNow() {
  if (userPaused || mode !== 'home') return;
  if (!isPlaying) {
    isPlaying = true;
    startHomeSynth();
    syncPlayUI();
  } else if (actx && actx.state === 'suspended') {
    actx.resume();
  }
}

bootHomeMusicNow();
const gate = document.getElementById('gate');
function syncGate() { gate.classList.toggle('show', mode === 'home' && !userPaused && actx.state !== 'running'); }
actx.onstatechange = syncGate;
setTimeout(syncGate, 300);

['pointerdown', 'keydown', 'touchstart'].forEach(evt => {
  window.addEventListener(evt, function unlockAudio(e) {
    if (e.target.closest('#play-btn') || e.target.closest('#mute-2')) return;
    bootHomeMusicNow();
    if (actx && actx.state === 'running') {
      window.removeEventListener(evt, unlockAudio);
    }
  }, { passive: true });
});

playBtn.onclick = () => { userPaused = isPlaying; togglePlay(); };
mute2.onclick = () => { userPaused = isPlaying; togglePlay(); };

let homeStartT = performance.now();
audio.addEventListener('timeupdate', () => {
  if (mode !== 'track') return;
  timeEl.textContent = `${fmtTime(audio.currentTime)} / ${fmtTime(audio.duration)}`;
  if (isFinite(audio.duration) && audio.duration > 0) {
    progFill.style.width = `${(audio.currentTime / audio.duration) * 100}%`;
  }
});

const waveCv = document.getElementById('wave');
const wCtx = waveCv.getContext('2d');
const dustCv = document.getElementById('bg-dust');
const dCtx = dustCv.getContext('2d');
const warpCv = document.getElementById('warp-cv');
const wpCtx = warpCv.getContext('2d');
const skyNightEl = document.getElementById('sky-night');
const telemetryEl = document.getElementById('telemetry');

const dustPts = Array.from({ length: 65 }, () => ({
  x: Math.random() * innerWidth,
  y: Math.random() * innerHeight,
  r: 1 + Math.random() * 2.2,
  vy: -0.22 - Math.random() * 0.35,
  phase: Math.random() * Math.PI * 2,
  c: ['#f06595', '#b197fc', '#4dabf7', '#fcc419'][Math.floor(Math.random() * 4)]
}));

const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
window.addEventListener('pointermove', e => {
  pointer.x = e.clientX / innerWidth - 0.5;
  pointer.y = e.clientY / innerHeight - 0.5;
}, { passive: true });
const cosmosEl = document.getElementById('cosmos');

const homeEl = document.getElementById('home');
const orbitEl = document.getElementById('orbit');
const nextEl = document.getElementById('next');
const jumpHud = document.getElementById('jump-hud');
const jumpFill = document.getElementById('jump-fill');

document.getElementById('enter-btn').onclick = () => {
  if (isWarping) return;
  isWarping = true;
  ensureAudio();
  stopHomeSynth();
  playWarpSound();

  audio.src = songs[curIdx].src;
  audio.muted = true;
  audio.play().then(() => { if (mode !== 'track') audio.pause(); }).catch(() => {});

  gate.classList.remove('show');
  document.getElementById('jump-song').textContent = '下一首　' + songs[curIdx].name;
  buildParticles(songs[curIdx].shape);
  warpStart = performance.now();
  homeEl.classList.add('out');
  orbitEl.classList.add('out');
  warpCv.classList.add('active');
  jumpHud.classList.add('active');
  requestAnimationFrame(() => { jumpFill.style.width = '100%'; });

  setTimeout(() => {
    jumpHud.classList.remove('active');
    nextEl.classList.add('active', 'instant');
    playSong(curIdx);
  }, 3350);
  setTimeout(() => warpCv.classList.remove('active'), 3500);
  setTimeout(() => {
    isWarping = false;
    nextEl.classList.remove('instant');
    jumpFill.style.width = '0%';
  }, 4400);
};
let warpStart = 0;

function stageLayout() {
  const narrow = innerWidth <= 900;
  return {
    cx: narrow ? innerWidth / 2 : innerWidth / 2 + 220,
    cy: innerHeight * (narrow ? 0.27 : 0.49),
    fit: narrow ? Math.min(innerWidth, innerHeight * 0.55) / 470
      : Math.max(0.7, Math.min(1.6, Math.min(innerWidth - 480, innerHeight - 150) / 420))
  };
}
const warpDots = Array.from({ length: 760 }, (_, i) => ({
  a: Math.random() * Math.PI * 2,
  r: 0.06 + Math.pow(Math.random(), 0.6) * 0.94,
  size: 1.2 + Math.pow(Math.random(), 3) * 5,
  c: ['#f06595', '#fcc419', '#4dabf7', '#b197fc'][i % 4]
}));
function drawWarp() {
  if (warpCv.width !== innerWidth || warpCv.height !== innerHeight) {
    warpCv.width = innerWidth; warpCv.height = innerHeight;
  }
  const sec = (performance.now() - warpStart) / 1000;
  const w = innerWidth, h = innerHeight, cx = w / 2, cy = h / 2, R = Math.hypot(w, h) / 2;
  const rush = Math.max(0, sec - 0.9);
  const speed = Math.min(1, rush / 1.6);
  wpCtx.globalCompositeOperation = 'source-over';
  wpCtx.globalAlpha = 1;
  wpCtx.fillStyle = '#f6f5ff';
  wpCtx.fillRect(0, 0, w, h);
  const halo = wpCtx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.28);
  halo.addColorStop(0, 'rgba(240,130,180,0.35)');
  halo.addColorStop(0.5, 'rgba(110,190,225,0.28)');
  halo.addColorStop(1, 'rgba(110,190,225,0)');
  wpCtx.fillStyle = halo;
  wpCtx.fillRect(0, 0, w, h);
  wpCtx.lineCap = 'round';
  const travel = Math.pow(rush, 2.3) * 0.42;
  warpDots.forEach(d => {
    const pos = (((d.r - travel - sec * 0.012) % 1) + 1) % 1;
    const head = R * pos * pos * 0.4 + R * pos * 0.6;
    const len = R * speed * speed * (0.1 + pos * 0.6);
    const a = d.a + speed * speed * (1 - pos) * 0.5;
    const cos = Math.cos(a), sin = Math.sin(a);
    const alpha = Math.min(1, pos * 7, (1 - pos) * 9) * Math.min(1, sec * 3);
    [[d.c, 1, 0.35, 1], [d.c, 0.6, 0.95, 1.4], ['#ffffff', 0.45, 0.8, 0.4]].forEach(([color, part, al, wd]) => {
      wpCtx.strokeStyle = color;
      wpCtx.lineWidth = d.size * wd * (1 + speed * pos * 2.4);
      wpCtx.globalAlpha = alpha * al;
      wpCtx.beginPath();
      wpCtx.moveTo(cx + cos * (head + len * part), cy + sin * (head + len * part));
      wpCtx.lineTo(cx + cos * (head + 0.1), cy + sin * (head + 0.1));
      wpCtx.stroke();
    });
  });
  const flash = Math.max(0, Math.min(1, (sec - 2.6) / 0.7));
  if (flash > 0) {
    const g = wpCtx.createRadialGradient(cx, cy, 0, cx, cy, R * flash * 1.8 + 1);
    g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)');
    wpCtx.globalAlpha = 1;
    wpCtx.fillStyle = g;
    wpCtx.fillRect(0, 0, w, h);
  }
  wpCtx.globalAlpha = 1;
}

function returnToHome() {
  isWarping = false;
  warpCv.classList.remove('active');
  jumpHud.classList.remove('active');
  nextEl.classList.remove('active');
  homeEl.classList.remove('out');
  orbitEl.classList.remove('out');
  jumpFill.style.width = '0%';
  if (mode === 'track') {
    audio.pause();
    mode = 'home';
    if (isPlaying) startHomeSynth();
    syncPlayUI();
  }
}

document.getElementById('back-2').onclick = returnToHome;

const bgStars = Array.from({ length: 130 }, () => ({
  x: Math.random() * innerWidth,
  y: Math.random() * innerHeight,
  vx: (Math.random() - 0.5) * 0.14,
  vy: (Math.random() - 0.5) * 0.14,
  r: 0.7 + Math.random() * 1.7,
  phase: Math.random() * Math.PI * 2,
  c: ['#ffffff', '#a5d8ff', '#ffc9de', '#ffe066', '#b197fc'][Math.floor(Math.random() * 5)]
}));

const nebulaEl = document.querySelector('.nebula-clouds');
const stageDecoEl = document.querySelector('.stage-ring-deco');

const meteors = [];
let nextMeteor = 0;
function updateMeteors(ctx, t, ox, oy) {
  if (t > nextMeteor) {
    nextMeteor = t + 3000 + Math.random() * 4000;
    const sp = 8 + Math.random() * 5, ang = Math.PI * (0.76 + Math.random() * 0.12);
    meteors.push({
      x: innerWidth * (0.35 + Math.random() * 0.8), y: -20 + Math.random() * innerHeight * 0.4,
      vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0, max: 50 + Math.random() * 30,
      c: ['#a5d8ff', '#ffc9de', '#d0bfff', '#ffe066'][Math.floor(Math.random() * 4)]
    });
  }
  for (let n = meteors.length - 1; n >= 0; n--) {
    const m = meteors[n];
    m.x += m.vx; m.y += m.vy; m.life++;
    const p = m.life / m.max;
    if (p >= 1) { meteors.splice(n, 1); continue; }
    const a = Math.sin(p * Math.PI);
    const hx = m.x + ox, hy = m.y + oy, tx = hx - m.vx * 14, ty = hy - m.vy * 14;
    const g = ctx.createLinearGradient(hx, hy, tx, ty);
    g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
    g.addColorStop(0.3, m.c + Math.round(a * 140).toString(16).padStart(2, '0'));
    g.addColorStop(1, m.c + '00');
    ctx.globalAlpha = 1;
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
  }
}

const floraCv = document.getElementById('flora-cv');
const fCtx = floraCv.getContext('2d');
let particles = [];
let rotY = 0;
let rotX = 0.18;
let dragging = false;
let lastX = 0;
let lastY = 0;

nextEl.addEventListener('mousedown', e => {
  if (e.target.closest('.wheel-panel') || e.target.closest('.hud')) return;
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
});
window.addEventListener('mouseup', () => dragging = false);
window.addEventListener('mousemove', e => {
  if (dragging && nextEl.classList.contains('active')) {
    rotY += (e.clientX - lastX) * 0.007;
    rotX += (e.clientY - lastY) * 0.007;
    lastX = e.clientX;
    lastY = e.clientY;
  }
});

function buildParticles(shape) {
  particles = [];
  const count = 2000;
  for (let i = 0; i < count; i++) {
    const u = Math.random() * Math.PI * 2;
    const v = Math.random() * 2 - 1;
    let x = 0, y = 0, z = 0, accent = false;

    if (shape === 'heart') {
      if (i < count * 0.82) {
        const a = Math.random() * Math.PI * 2;
        const scale = i % 3 === 0 ? 6.4 : 8.6;
        const thickness = (1 - Math.abs(v)) * 42 * Math.sin(a);
        x = 16 * Math.pow(Math.sin(a), 3) * scale;
        y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * scale;
        z = v * thickness;
      } else {
        const ang = (i / (count * 0.18)) * Math.PI * 2;
        x = 168 * Math.cos(ang);
        y = 32 * Math.sin(ang * 2);
        z = 168 * Math.sin(ang);
        accent = true;
      }
    } else if (shape === 'flower') {
      if (i < count * 0.15) {
        const phi = Math.acos(v);
        x = 24 * Math.sin(phi) * Math.cos(u);
        y = 24 * Math.sin(phi) * Math.sin(u);
        z = 24 * Math.cos(phi);
        accent = true;
      } else {
        const layer = i % 3;
        const petals = 6 + layer * 2;
        const a = Math.random() * Math.PI * 2;
        const rMax = 84 + layer * 38;
        const r = rMax * Math.pow(Math.abs(Math.cos(petals * 0.5 * a)), 0.75) + 22;
        x = r * Math.cos(a);
        y = r * Math.sin(a);
        z = (layer - 1) * 26 + Math.sin(r * 0.04) * 22 + v * 10;
      }
    } else if (shape === 'dawn') {
      if (i < count * 0.48) {
        const phi = Math.acos(v);
        x = 66 * Math.sin(phi) * Math.cos(u);
        y = 66 * Math.sin(phi) * Math.sin(u);
        z = 66 * Math.cos(phi);
      } else {
        const rayIdx = i % 16;
        const rayAng = (rayIdx / 16) * Math.PI * 2;
        const dist = 76 + Math.random() * 102;
        x = dist * Math.cos(rayAng) + v * 9;
        y = dist * Math.sin(rayAng) + v * 9;
        z = (Math.random() - 0.5) * 34;
        accent = dist > 135;
      }
    } else if (shape === 'compass') {
      if (i < count * 0.55) {
        const a = Math.random() * Math.PI * 2;
        const spike = Math.pow(Math.abs(Math.cos(a * 2)), 4) * 130 + Math.pow(Math.abs(Math.cos(a * 4)), 6) * 48 + 20;
        const r = Math.random() * spike;
        x = r * Math.cos(a);
        y = r * Math.sin(a);
        z = (1 - r / 180) * 34 * v;
        accent = r > 110;
      } else {
        const ringR = i % 2 === 0 ? 120 : 148;
        x = ringR * Math.cos(u);
        y = ringR * Math.sin(u);
        z = v * 10;
      }
    } else if (shape === 'comet') {
      const strand = i % 2 === 0 ? 1 : -1;
      const prog = Math.random();
      const ang = prog * Math.PI * 2.4 + (strand === 1 ? 0 : Math.PI);
      const rad = 40 + prog * 122;
      const spread = (1 - prog * 0.65) * 30;
      x = rad * Math.cos(ang) + v * spread;
      y = (prog - 0.5) * 150 * strand + (Math.random() - 0.5) * spread;
      z = rad * Math.sin(ang) + v * spread;
      accent = prog < 0.18;
    } else if (shape === 'crystal') {
      const h = v * 148;
      const maxR = (1 - Math.abs(v)) * 94;
      const sides = 6;
      const sector = Math.floor(Math.random() * sides);
      const a1 = (sector / sides) * Math.PI * 2;
      const a2 = ((sector + 1) / sides) * Math.PI * 2;
      const mix = Math.random();
      const shell = i % 4 === 0 ? Math.random() : 1;
      x = (Math.cos(a1) * (1 - mix) + Math.cos(a2) * mix) * maxR * shell;
      z = (Math.sin(a1) * (1 - mix) + Math.sin(a2) * mix) * maxR * shell;
      y = h;
      accent = shell === 1 && (mix < 0.08 || mix > 0.92);
    } else if (shape === 'koi') {
      if (i < count * 0.55) {
        const fish = i % 2 === 0 ? 1 : -1;
        const s = Math.random() * Math.PI * 1.6;
        const bodyW = Math.sin(s * 0.85) * 24;
        const r = 84 + Math.sin(s * 2) * 16;
        const ang = s + (fish === 1 ? 0 : Math.PI);
        x = (r + v * bodyW) * Math.cos(ang);
        z = (r + v * bodyW) * Math.sin(ang);
        y = Math.sin(s * 3) * 20 + (Math.random() - 0.5) * bodyW * 0.7;
        accent = s < 0.35;
      } else {
        const wx = (Math.random() - 0.5) * 300;
        const wz = (Math.random() - 0.5) * 210;
        x = wx;
        z = wz;
        y = 66 + Math.sin(wx * 0.03 + wz * 0.02) * 22;
      }
    } else {
      if (i < count * 0.42) {
        const phi = Math.acos(v);
        x = 58 * Math.sin(phi) * Math.cos(u);
        y = -30 + 58 * Math.sin(phi) * Math.sin(u);
        z = 58 * Math.cos(phi);
        accent = true;
      } else {
        const ring = (i % 4) + 1;
        const r = 68 + ring * 28 + v * 10;
        x = r * Math.cos(u);
        z = r * Math.sin(u);
        y = 48 + Math.sin(u * 4 + ring) * 14;
      }
    }

    const jitter = 2.2;
    x += (Math.random() - 0.5) * jitter;
    y += (Math.random() - 0.5) * jitter;
    z += (Math.random() - 0.5) * jitter;

    particles.push({
      x, y, z,
      size: accent ? 1.35 + Math.random() * 0.85 : 0.65 + Math.random() * 0.75,
      accent,
      band: Math.floor((Math.abs(Math.atan2(y, x)) / Math.PI * 0.85 + Math.random() * 0.15) * 31),
      off: 0, part: 0
    });
  }
  particles.forEach(p => { p.x *= 0.68; p.y *= 0.68; p.z *= 0.68; });
  const add = o => particles.push(Object.assign({ x: 0, y: 0, z: 0, off: 0, accent: false }, o));
  for (let n = 0; n < 96; n++) {
    const a = n / 96 * Math.PI * 2;
    const band = 5 + Math.round(Math.abs(n - 48) / 48 * 20);
    for (let k = 0; k < 11; k++) {
      add({ part: 1, x: Math.cos(a) * 172, z: Math.sin(a) * 172, y: 92, h: k / 10, band, size: 1.1 });
    }
  }
  for (let n = 0; n < 260; n++) {
    const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), r = 205 + Math.random() * 55;
    add({ part: 2, x: r * Math.sin(b) * Math.cos(a), y: r * Math.cos(b), z: r * Math.sin(b) * Math.sin(a),
      band: 22 + n % 10, size: 0.5 + Math.random() * 0.8 });
  }
}

const wheelPanel = document.querySelector('.wheel-panel');
const wheelList = document.getElementById('wheel-list');
const wheelBox = document.getElementById('wheel-box');
const npTitle = document.getElementById('np-title');
const npAuthor = document.getElementById('np-author');
const shapeBadge = document.getElementById('shape-badge');

function playSong(idx) {
  curIdx = idx;
  const s = songs[curIdx];
  npTitle.textContent = s.name;
  npAuthor.textContent = `${s.author} · 按住畫面拖曳可 360° 旋轉`;
  shapeBadge.textContent = s.shapeLabel || '✦ COSMIC PARTICLE';
  ensureAudio();
  stopHomeSynth();
  mode = 'track';
  audio.src = s.src;
  audio.volume = audioSourceConnected ? 1 : volume;
  audio.muted = false;
  audio.play().catch(() => {});
  isPlaying = true;
  syncPlayUI();
  buildParticles(s.shape);
  renderWheel();
}

function renderWheel() {
  wheelList.innerHTML = '';
  const centerY = (wheelBox.clientHeight || 560) / 2;
  songs.forEach((s, i) => {
    const off = i - curIdx;
    const ang = off * 0.26;
    const x = Math.cos(ang) * 78 - 8;
    const y = centerY + Math.sin(ang) * 265 - 28;
    const scale = Math.max(0.82, 1.08 - Math.abs(off) * 0.065);
    const alpha = Math.max(0.22, 1 - Math.abs(off) * 0.22);

    const node = document.createElement('div');
    node.className = 'wheel-node' + (i === curIdx ? ' playing' : '');
    node.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    node.style.opacity = alpha;
    node.innerHTML = `
      <div class="node-dot-wrap" style="color:${s.color}">
        <div class="node-ring"></div>
        <div class="node-dot" style="background:${s.color};box-shadow:0 0 14px ${s.color}"></div>
      </div>
      <div class="node-card">
        <div class="node-info">
          <div class="node-name">${s.name}</div>
          <div class="node-author">${s.author}</div>
        </div>
        <div class="node-eq"><span></span><span></span><span></span></div>
        <button class="del-btn">刪除</button>
      </div>
    `;
    node.querySelector('.del-btn').onclick = e => {
      e.stopPropagation();
      if (songs.length <= 1) return;
      if (s.id) { dbDelete(s.id).catch(() => {}); }
      songs.splice(i, 1);
      if (curIdx >= songs.length) curIdx = songs.length - 1;
      playSong(curIdx);
    };
    node.onclick = () => { playSong(i); openResoModal(); };
    wheelList.appendChild(node);
  });
}

wheelBox.addEventListener('wheel', e => {
  e.preventDefault();
  const next = Math.min(songs.length - 1, Math.max(0, curIdx + (e.deltaY > 0 ? 1 : -1)));
  if (next !== curIdx) playSong(next);
}, { passive: false });

document.getElementById('toggle-manage').onclick = function () {
  isManaging = !isManaging;
  wheelPanel.classList.toggle('managing', isManaging);
  this.classList.toggle('active', isManaging);
  this.textContent = isManaging ? '✓ 完成' : '✎ 管理';
};

const addForm = document.getElementById('add-form');
const inFile = document.getElementById('in-file');
const fileLabelText = document.getElementById('file-label-text');
let tempUrl = '';
let tempFile = null;
let tempLrc = '';
const inLrc = document.getElementById('in-lrc');
const lrcLabelText = document.getElementById('lrc-label-text');
inLrc.onchange = () => {
  const f = inLrc.files[0];
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => { tempLrc = String(rd.result || ''); lrcLabelText.textContent = `✓ ${f.name}`; };
  rd.readAsText(f);
};

document.getElementById('toggle-add').onclick = () => addForm.classList.toggle('show');
inFile.onchange = () => {
  const f = inFile.files[0];
  if (!f) return;
  tempUrl = URL.createObjectURL(f);
  tempFile = f;
  fileLabelText.textContent = `✓ ${f.name}`;
  if (!document.getElementById('in-name').value) {
    document.getElementById('in-name').value = f.name.replace(/\.[^/.]+$/, '');
  }
};

document.getElementById('save-song').onclick = () => {
  if (!tempFile) {
    fileLabelText.textContent = '⚠ 請先選擇一個音樂檔';
    return;
  }
  const name = document.getElementById('in-name').value.trim() || '未命名星曲';
  const author = document.getElementById('in-author').value.trim() || '未知旅人';
  const shapeSel = document.getElementById('in-shape');
  const shape = shapeSel.value;
  const shapeLabel = '✦ ' + shapeSel.options[shapeSel.selectedIndex].text.replace('粒子形態：', '');
  const colors = ['#f06595', '#b197fc', '#4dabf7', '#fcc419', '#63e6be'];
  const rec = { id: 'u' + Date.now(), name, author, shape, shapeLabel, color: colors[songs.length % colors.length], lrc: tempLrc || null, added: Date.now() };
  songs.push(Object.assign({ src: tempUrl }, rec));
  dbPut(Object.assign({ blob: tempFile }, rec)).catch(() => {
    alert('這首歌已加入，但瀏覽器的儲存空間不足，下次打開網站可能看不到它');
  });
  tempFile = null;
  tempLrc = '';
  inLrc.value = '';
  lrcLabelText.textContent = '🎤 歌詞檔 .lrc（選填，沒有會自動上網找）';
  document.getElementById('in-name').value = '';
  document.getElementById('in-author').value = '';
  fileLabelText.textContent = '📁 點擊選擇本地 MP3 / 音樂檔';
  tempUrl = '';
  addForm.classList.remove('show');
  playSong(songs.length - 1);
};

const BANDS = 32;
const bandLv = new Float32Array(BANDS), bandPeak = new Float32Array(BANDS).fill(0.3);
let kick = 0, bassAvg = 0, env = 0;
const soft = new Float32Array(BANDS);
const sprites = {};
const glowCv = document.createElement('canvas'), glowCtx = glowCv.getContext('2d');
function sprite(color) {
  if (!sprites[color]) {
    const s = document.createElement('canvas');
    s.width = s.height = 32;
    const x = s.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, '#fff'); g.addColorStop(0.18, color);
    g.addColorStop(0.45, color + '55'); g.addColorStop(1, color + '00');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    sprites[color] = s;
  }
  return sprites[color];
}
function analyseBands(live) {
  let bass = 0;
  for (let b = 0; b < BANDS; b++) {
    let v = 0;
    if (live) {
      const hz = actx.sampleRate / analyser.fftSize;
      const lo = Math.floor(40 * Math.pow(225, b / BANDS) / hz);
      const hi = Math.max(lo + 1, Math.floor(40 * Math.pow(225, (b + 1) / BANDS) / hz));
      for (let k = lo; k < hi; k++) v = Math.max(v, dataArr[k] / 255);
    }
    bandPeak[b] = Math.max(0.3, v, bandPeak[b] * 0.995);
    const n = Math.pow(v / bandPeak[b], 3);
    bandLv[b] = n;
    if (b < 7) bass += v / 7;
  }
  kick = Math.max(0, bass - bassAvg - 0.02);
  bassAvg += (bass - bassAvg) * 0.12;
  env = Math.max(Math.min(1, kick * 7), env * 0.86);
  for (let b = 0; b < BANDS; b++) soft[b] += (bandLv[b] - soft[b]) * (bandLv[b] > soft[b] ? 0.45 : 0.1);
}

const CENTER_SCALE = 1.35;
let ringExp = 0, ringExp2 = 0;
let vocPeak = 0, vocSlow = 0, vocAccent = 0, ringLastT = 0;

bgStars.forEach(b => {
  b.vx = 0.12 + b.r * 0.14;
  b.vy = (Math.random() - 0.5) * 0.04;
});

const skyCv = document.getElementById('sky-cv'), sCtx = skyCv.getContext('2d');

function makePeriodicNoise(seed) {
  let a = seed * 9301 + 49297;
  const rnd = () => ((a = (a * 9301 + 49297) % 233280) / 233280);
  const val = new Float32Array(256 * 256);
  for (let k = 0; k < val.length; k++) val[k] = rnd();
  const fade = t => t * t * (3 - 2 * t);
  return (x, y, period) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = fade(x - xi), yf = fade(y - yi);
    const x0 = ((xi % period) + period) % period, x1 = (x0 + 1) % period;
    const y0 = yi & 255, y1 = (yi + 1) & 255;
    const v00 = val[y0 * 256 + x0], v10 = val[y0 * 256 + x1], v01 = val[y1 * 256 + x0], v11 = val[y1 * 256 + x1];
    const top = v00 + (v10 - v00) * xf, bot = v01 + (v11 - v01) * xf;
    return top + (bot - top) * yf;
  };
}
function pfbm(n, x, y, period, oct) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) { sum += amp * n(x * f, y * f, period * f); norm += amp; f *= 2; amp *= 0.5; }
  return sum / norm;
}
const smoothstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

function hexToRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function rgbToHue([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
function songPalette(hex) {
  const h = rgbToHue(hexToRgb(hex));
  return [hsl(h + 50, 0.5, 0.38), hsl(h + 25, 0.62, 0.54), hsl(h, 0.78, 0.66), hsl(h - 15, 0.85, 0.75), hsl(h - 40, 0.88, 0.8)];
}
function paletteAt(pal, v) {
  const p = Math.min(0.999, Math.max(0, v)) * (pal.length - 1), i = Math.floor(p), k = p - i, a = pal[i], b = pal[i + 1];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

const CLOUD_CFG = [
  { seed: 21, period: 4, vscale: 2.2, streak: 1.6, lo: 0.46, hi: 0.78, wisp: 0.25, fadeFrom: 0.3, alpha: 0.72, shift: -0.15, speed: 0.006, depth: 18, bob: 6 },
  { seed: 47, period: 6, vscale: 3.2, streak: 2.6, lo: 0.5, hi: 0.8, wisp: 0.55, fadeFrom: 0.28, alpha: 0.9, shift: 0.12, speed: 0.012, depth: 42, bob: 10 }
];
const BAND = 0.8;
let cloudFields = null, cloudFieldKey = '', cloudImgs = null, cloudImgKey = '';
function buildCloudFields() {
  const S = 3, TW = Math.ceil(innerWidth * 1.6 / S), TH = Math.ceil(innerHeight * BAND / S);
  cloudFields = CLOUD_CFG.map(cfg => {
    const nA = makePeriodicNoise(cfg.seed), nB = makePeriodicNoise(cfg.seed + 5), nC = makePeriodicNoise(cfg.seed + 11);
    const dens = new Float32Array(TW * TH), lit = new Float32Array(TW * TH);
    const P = cfg.period;
    for (let y = 0; y < TH; y++) {
      const v = y / TH, yy = v * cfg.vscale;
      const vfade = smoothstep(0, 0.1, v) * (1 - smoothstep(cfg.fadeFrom, 1, v));
      for (let x = 0; x < TW; x++) {
        const u = x / TW * P;
        const w = pfbm(nB, u * 0.5, yy * 0.5, P * 0.5, 3);
        const d = pfbm(nA, u + w * 1.4, yy * cfg.streak + w * 0.8, P, 5);
        const wisp = Math.pow(1 - Math.abs(pfbm(nC, u * 2, yy * cfg.streak * 3 + w, P * 2, 4) * 2 - 1), 3);
        const k = y * TW + x;
        dens[k] = Math.min(1, smoothstep(cfg.lo, cfg.hi, d) + wisp * cfg.wisp * smoothstep(cfg.lo - 0.12, cfg.lo + 0.05, d)) * vfade * cfg.alpha;
        lit[k] = 0.65 + 0.45 * smoothstep(cfg.lo, cfg.hi + 0.1, d);
      }
    }
    return { TW, TH, dens, lit };
  });
  cloudFieldKey = innerWidth + 'x' + innerHeight;
  cloudImgKey = '';
}
function makeCloudLum() {
  cloudImgs = cloudFields.map(f => {
    const c = document.createElement('canvas');
    c.width = f.TW; c.height = f.TH;
    const g = c.getContext('2d'), img = g.createImageData(f.TW, f.TH), px = img.data;
    for (let k = 0; k < f.dens.length; k++) {
      const l = Math.min(255, 255 * f.lit[k]), o = k * 4;
      px[o] = l; px[o + 1] = l; px[o + 2] = l; px[o + 3] = f.dens[k] * 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  });
  cloudImgKey = cloudFieldKey;
}
const fieldCv = document.createElement('canvas'), fieldCtx = fieldCv.getContext('2d');
fieldCv.width = 48; fieldCv.height = 20;
const fieldImg = fieldCtx.createImageData(48, 20);
const maskCv = document.createElement('canvas'), mCtx = maskCv.getContext('2d');
const tintCv = document.createElement('canvas'), tCtx = tintCv.getContext('2d');
function auroraPalette(hex) {
  const h = rgbToHue(hexToRgb(hex));
  return [hsl(h + 70, 0.62, 0.62), hsl(h + 35, 0.7, 0.66), hsl(h, 0.82, 0.7), hsl(h - 30, 0.85, 0.72), hsl(h - 65, 0.78, 0.7)];
}
function updateColorField(t, pal) {
  const FW = 48, FH = 20, px = fieldImg.data;
  for (let j = 0; j < FH; j++) {
    const v = j / (FH - 1);
    for (let i = 0; i < FW; i++) {
      const u = i / (FW - 1);
      let m = 0.5 + 0.28 * Math.sin(u * 3.1 + t * 0.00011) + 0.2 * Math.sin(u * 7.3 - t * 0.00017 + v * 2.2)
            + 0.15 * Math.sin(v * 4 + t * 0.00008) + (v - 0.5) * 0.35;
      const c = paletteAt(pal, Math.min(1, Math.max(0, m)));
      const bright = 0.82 + 0.28 * Math.sin(u * 9 - t * 0.0004 + v * 3);
      const o = (j * FW + i) * 4;
      px[o] = Math.min(255, c[0] * bright); px[o + 1] = Math.min(255, c[1] * bright); px[o + 2] = Math.min(255, c[2] * bright); px[o + 3] = 255;
    }
  }
  fieldCtx.putImageData(fieldImg, 0, 0);
}

function drawSky(t, psx, psy, col, cx, cy, fit) {
  const W = innerWidth, H = innerHeight;
  if (skyCv.width !== W || skyCv.height !== H) { skyCv.width = W; skyCv.height = H; }
  if (cloudFieldKey !== W + 'x' + H) buildCloudFields();
  if (cloudImgKey !== cloudFieldKey) makeCloudLum();
  const ctx = sCtx, pal = songPalette(col);
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, W, H);

  const bandH = H * BAND;
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createLinearGradient(0, 0, 0, bandH);
  glow.addColorStop(0, rgba(pal[0], 0.16));
  glow.addColorStop(0.4, rgba(pal[2], 0.12));
  glow.addColorStop(0.62, rgba(pal[4], 0.08));
  glow.addColorStop(1, rgba(pal[4], 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, bandH);

  const LW = W * 1.6, TWc = Math.ceil(W / 2), THc = Math.ceil(bandH / 2);
  if (maskCv.width !== TWc || maskCv.height !== THc) { maskCv.width = tintCv.width = TWc; maskCv.height = tintCv.height = THc; }
  mCtx.setTransform(1, 0, 0, 1, 0, 0);
  mCtx.clearRect(0, 0, TWc, THc);
  mCtx.setTransform(0.5, 0, 0, 0.5, 0, 0);
  CLOUD_CFG.forEach((L, n) => {
    const off = ((t * L.speed - psx * L.depth) % LW + LW) % LW;
    const y = -psy * L.depth * 0.5 + Math.sin(t * 0.00015 + L.depth) * L.bob;
    mCtx.drawImage(cloudImgs[n], off - LW, y, LW, bandH);
    mCtx.drawImage(cloudImgs[n], off, y, LW, bandH);
  });
  updateColorField(t, auroraPalette(col));
  tCtx.globalCompositeOperation = 'source-over';
  tCtx.clearRect(0, 0, TWc, THc);
  tCtx.drawImage(maskCv, 0, 0);
  tCtx.globalCompositeOperation = 'multiply';
  tCtx.drawImage(fieldCv, 0, 0, TWc, THc);
  tCtx.globalCompositeOperation = 'destination-in';
  tCtx.drawImage(maskCv, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(tintCv, 0, 0, W, bandH);

  const R = 330 * fit;
  ctx.globalCompositeOperation = 'destination-out';
  const clear = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  clear.addColorStop(0, 'rgba(0,0,0,0.78)');
  clear.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  clear.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = clear;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.globalCompositeOperation = 'source-over';
  const back = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.85);
  back.addColorStop(0, 'rgba(8,10,30,0.32)');
  back.addColorStop(1, 'rgba(8,10,30,0)');
  ctx.fillStyle = back;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

  ctx.globalCompositeOperation = 'lighter';
  const haze = ctx.createLinearGradient(0, H * 0.38, 0, H);
  haze.addColorStop(0, rgba(pal[3], 0));
  haze.addColorStop(0.3, rgba(pal[3], 0.07));
  haze.addColorStop(0.6, rgba(pal[1], 0.05));
  haze.addColorStop(1, rgba(pal[0], 0.03));
  ctx.fillStyle = haze;
  ctx.fillRect(0, H * 0.38, W, H * 0.62);
  ctx.globalCompositeOperation = 'source-over';
}
setTimeout(() => { if (cloudFieldKey !== innerWidth + 'x' + innerHeight) buildCloudFields(); }, 600);

function animate(t) {
  pointer.sx += (pointer.x - pointer.sx) * 0.07;
  pointer.sy += (pointer.y - pointer.sy) * 0.07;
  const psx = pointer.sx, psy = pointer.sy;
  cosmosEl.style.transform = `translate(${(-psx * 36).toFixed(2)}px,${(-psy * 36).toFixed(2)}px)`;
  orbitEl.style.translate = `${(psx * 22).toFixed(2)}px ${(psy * 22).toFixed(2)}px`;
  let energy = 0.15;
  const hasLiveFreq = analyser && isPlaying && (mode === 'home' || audioSourceConnected);
  if (hasLiveFreq) {
    analyser.getByteFrequencyData(dataArr);
    energy = dataArr.slice(1, 200).reduce((a, b) => a + b, 0) / (199 * 255);
  } else if (isPlaying && mode === 'track') {
    energy = 0.18 + 0.14 * Math.abs(Math.sin(t * 0.0045));
  }

  analyseBands(hasLiveFreq);
  const nightRatio = 0.5 - 0.5 * Math.cos(t * 0.00025);
  skyNightEl.style.opacity = nightRatio.toFixed(3);
  if (mode === 'home') {
    const phaseLabel = nightRatio > 0.52 ? 'NIGHTFALL NEBULA' : 'DAYLIGHT ORBIT';
    telemetryEl.textContent = 'PHASE: ' + phaseLabel + ' · 440.0 Hz';
  }
  if (mode === 'home' && isPlaying) {
    const elap = (t - homeStartT) / 1000;
    timeEl.textContent = fmtTime(elap % 32) + ' / 00:32';
    progFill.style.width = (elap % 32) / 32 * 100 + '%';
  }
  wCtx.clearRect(0, 0, waveCv.width, waveCv.height);
  const bars = 44, bw = waveCv.width / bars;
  for (let i = 0; i < bars; i++) {
    const v = hasLiveFreq ? dataArr[2 + i * 4] / 255 : 0.16 + 0.1 * Math.sin(t * 0.003 + i * 0.4);
    const h = Math.max(4, v * 46);
    const g = wCtx.createLinearGradient(0, 54, 0, 54 - h);
    g.addColorStop(0, '#4dabf7');
    g.addColorStop(0.5, '#b197fc');
    g.addColorStop(1, '#f06595');
    wCtx.fillStyle = g;
    wCtx.fillRect(i * bw + 2, (54 - h) / 2, bw - 4, h);
  }
  dustCv.width = innerWidth;
  dustCv.height = innerHeight;
  dustPts.forEach(p => {
    p.y += p.vy;
    if (p.y < -5) p.y = innerHeight + 5;
    const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(t * 0.002 + p.phase));
    dCtx.fillStyle = p.c;
    dCtx.globalAlpha = (0.45 + nightRatio * 0.45) * twinkle;
    dCtx.beginPath();
    dCtx.arc(p.x - psx * p.r * 16, p.y - psy * p.r * 16, p.r * (1 + nightRatio * 0.35), 0, Math.PI * 2);
    dCtx.fill();
  });
  if (isWarping) drawWarp();
  if (nextEl.classList.contains('active')) {
    floraCv.width = innerWidth;
    floraCv.height = innerHeight;
    const { cx, cy, fit } = stageLayout();
    const col = songs[curIdx]?.color || '#f06595';
    drawSky(t, psx, psy, col, cx, cy, fit);
    nebulaEl.style.translate = `${(-psx * 50).toFixed(2)}px ${(-psy * 50).toFixed(2)}px`;
    stageDecoEl.style.translate = `${(-psx * 18).toFixed(2)}px ${(-psy * 18).toFixed(2)}px`;
    for (let i = 0; i < bgStars.length; i++) {
      const bs = bgStars[i];
      bs.x += bs.vx;
      bs.y += bs.vy;
      if (bs.x < 0) bs.x = innerWidth;
      if (bs.x > innerWidth) bs.x = 0;
      if (bs.y < 0) bs.y = innerHeight;
      if (bs.y > innerHeight) bs.y = 0;
      const depth = bs.r * 14;
      bs.px = bs.x - psx * depth;
      bs.py = bs.y - psy * depth;
    }
    fCtx.lineWidth = 0.8;
    for (let i = 0; i < bgStars.length; i++) {
      const bs = bgStars[i];
      for (let j = i + 1; j < bgStars.length; j++) {
        const bs2 = bgStars[j];
        const dx = bs.px - bs2.px;
        const dy = bs.py - bs2.py;
        const distSq = dx * dx + dy * dy;
        if (distSq < 13500) {
          fCtx.globalAlpha = 1;
          fCtx.strokeStyle = 'rgba(165, 216, 255, ' + (1 - distSq / 13500) * 0.14 + ')';
          fCtx.beginPath();
          fCtx.moveTo(bs.px, bs.py);
          fCtx.lineTo(bs2.px, bs2.py);
          fCtx.stroke();
        }
      }
    }
    for (let i = 0; i < bgStars.length; i++) {
      const bs = bgStars[i];
      const blink = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.0016 + bs.phase));
      fCtx.fillStyle = bs.c;
      fCtx.globalAlpha = blink * 0.8;
      fCtx.beginPath();
      fCtx.arc(bs.px, bs.py, bs.r, 0, Math.PI * 2);
      fCtx.fill();
    }
    updateMeteors(fCtx, t, -psx * 30, -psy * 30);
    const ringR = 165 + energy * 38;
    fCtx.strokeStyle = col + '33';
    fCtx.lineWidth = 1.5;
    fCtx.globalAlpha = 0.8;
    fCtx.beginPath();
    fCtx.arc(cx, cy, ringR, 0, Math.PI * 2);
    fCtx.stroke();
    const aura = fCtx.createRadialGradient(cx, cy, 12, cx, cy, 240 + energy * 90);
    aura.addColorStop(0, col + '44');
    aura.addColorStop(0.5, 'rgba(132, 94, 247, 0.14)');
    aura.addColorStop(1, 'transparent');
    fCtx.globalAlpha = 1;
    fCtx.fillStyle = aura;
    fCtx.beginPath();
    fCtx.arc(cx, cy, 320, 0, Math.PI * 2);
    fCtx.fill();
    if (!dragging) rotY += 0.0045;
    const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
    const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
    const pulse = fit * (1 + env * 0.06);
    fCtx.globalCompositeOperation = 'lighter';
    const main = sprite(col), cool = sprite('#8c7bff'), white = sprite('#cfe8ff');
    let treble = 0;
    for (let b = 22; b < 32; b++) treble += soft[b] / 10;
    particles.forEach((p, idx) => {
      let px, py, pz, d, alpha = 1, img = p.accent ? white : main;
      if (p.part === 0) {
        if (p.jx === undefined) {
          const u = Math.random() * Math.PI * 2, w = Math.random() * 2 - 1, s2 = Math.sqrt(1 - w * w);
          p.jx = s2 * Math.cos(u); p.jy = s2 * Math.sin(u); p.jz = w;
          p.jf = 0.004 + Math.random() * 0.007;
          p.jp = Math.random() * Math.PI * 2;
        }
        const lv = soft[p.band] || 0;
        const o = Math.sin(t * p.jf + p.jp) * (0.4 + lv * 2.4);
        px = (p.x + p.jx * o) * CENTER_SCALE;
        py = (p.y + p.jy * o) * CENTER_SCALE;
        pz = (p.z + p.jz * o) * CENTER_SCALE;
        d = p.size * 4.6 + lv * 1.6 + env * 1.2;
        alpha = 0.95 + lv * 0.3;
      } else if (p.part === 1) {
        const lv = soft[p.band];
        p.off += (lv - p.off) * 0.3;
        px = p.x; pz = p.z;
        py = p.y - p.h * (6 + p.off * 112);
        d = 3.5 + p.h * p.off * 4;
        alpha = 0.95 - p.h * 0.5;
        img = p.h > 0.8 ? white : cool;
      } else {
        px = p.x; py = p.y; pz = p.z;
        const tw = Math.pow(Math.abs(Math.sin(t * 0.003 + idx)), 6);
        d = 3 + treble * tw * 14 + p.size * 2;
        alpha = 0.3 + treble * tw;
        img = white;
      }
      const sc = p.part === 0 ? pulse : fit;
      px *= sc; py *= sc; pz *= sc;
      const x1 = px * cosY - pz * sinY;
      const z1 = pz * cosY + px * sinY;
      const y2 = py * cosX - z1 * sinX;
      const z2 = z1 * cosX + py * sinX;
      const fov = 385 / (540 + z2);
      if (fov > 0) {
        d *= fov;
        fCtx.globalAlpha = Math.min(1, Math.max(0.12, (fov - 0.42) * 1.8) * alpha);
        fCtx.drawImage(img, cx + x1 * fov - d / 2, cy + y2 * fov - d / 2, d, d);
      }
    });
    fCtx.globalAlpha = 1;
    let voc = 0;
    if (hasLiveFreq) {
      const hz = actx.sampleRate / analyser.fftSize;
      const lo = Math.floor(300 / hz), hi = Math.floor(3400 / hz);
      const range = analyser.maxDecibels - analyser.minDecibels;
      let pow = 0;
      for (let k = lo; k < hi; k++) {
        const db = analyser.minDecibels + dataArr[k] / 255 * range;
        pow += Math.pow(10, db / 10);
      }
      voc = Math.sqrt(pow / (hi - lo));
    } else if (isPlaying && mode === 'track') {
      voc = 0.3 + 0.7 * Math.abs(Math.sin(t * 0.003)) * Math.abs(Math.sin(t * 0.0011));
    }
    const dt = Math.min(100, Math.max(1, t - (ringLastT || t)));
    ringLastT = t;
    const ease = (base) => 1 - Math.pow(1 - base, dt / 16.7);
    vocPeak = Math.max(voc, vocPeak * Math.pow(0.999, dt / 16.7));
    const vocNorm = vocPeak > 0 ? Math.min(1, voc / vocPeak) : 0;
    const weight = vocNorm * vocNorm;
    const accent = vocNorm > 0.55 ? Math.max(0, vocNorm - vocSlow) : 0;
    vocSlow += (vocNorm - vocSlow) * ease(0.12);
    vocAccent = Math.max(Math.min(1, accent * 1.5), vocAccent * Math.pow(0.86, dt / 16.7));
    const target = weight * 0.26 + vocAccent * 0.3 + env * 0.05;
    ringExp += (target - ringExp) * ease(target > ringExp ? 0.45 : 0.12);
    ringExp2 += (ringExp - ringExp2) * ease(0.08);
    const baseY = cy + 70 * fit, spin = rotY * 0.5;
    const rings = [
      { R: 150 * fit * (1 + ringExp), n: 120, size: 4.6, a: 0.6 },
      { R: 150 * fit * (1.16 + ringExp2), n: 90, size: 3.2, a: 0.3 }
    ];
    rings.forEach((g, gi) => {
      fCtx.globalAlpha = (gi ? 0.08 : 0.16) + ringExp * 0.4;
      fCtx.strokeStyle = col;
      fCtx.lineWidth = 1;
      fCtx.beginPath();
      fCtx.ellipse(cx, baseY, g.R, g.R * 0.3, 0, 0, Math.PI * 2);
      fCtx.stroke();
      const dd = (g.size + ringExp * 6) * fit;
      for (let i = 0; i < g.n; i++) {
        const a = i / g.n * Math.PI * 2 + spin * (gi ? -0.6 : 1);
        const x = cx + Math.cos(a) * g.R, y = baseY + Math.sin(a) * g.R * 0.3;
        const big = i % 6 === 0;
        fCtx.globalAlpha = Math.min(1, g.a + ringExp * 1.2);
        const sz = big ? dd * 1.5 : dd;
        fCtx.drawImage(big ? white : main, x - sz / 2, y - sz / 2, sz, sz);
      }
    });
    fCtx.globalAlpha = 1;
    glowCv.width = Math.ceil(floraCv.width / 8);
    glowCv.height = Math.ceil(floraCv.height / 8);
    glowCtx.drawImage(floraCv, 0, 0, glowCv.width, glowCv.height);
    fCtx.globalAlpha = 0.55 + Math.min(0.4, energy);
    fCtx.drawImage(glowCv, 0, 0, floraCv.width, floraCv.height);
    fCtx.globalAlpha = 1;
    fCtx.globalCompositeOperation = 'source-over';
  }
  requestAnimationFrame(animate);
}
npTitle.textContent = songs[0].name;
npAuthor.textContent = songs[0].author + ' · 按住畫面拖曳可 360° 旋轉';
shapeBadge.textContent = songs[0].shapeLabel;
syncPlayUI();
renderWheel();
buildParticles(songs[0].shape);
requestAnimationFrame(animate);
document.getElementById('local-tip').classList.toggle('show', isLocalFile);
window.addEventListener('resize', renderWheel);

const resoModal = document.getElementById('reso-modal');
const rmMsg = document.getElementById('rm-msg');
const rmYes = document.getElementById('rm-yes');
function openResoModal() {
  const s = songs[curIdx];
  if (!s) return;
  document.getElementById('rm-name').textContent = s.name;
  document.getElementById('rm-artist').textContent = s.author;
  resoModal.style.setProperty('--rm-c', s.color || '#8ce9ff');
  rmMsg.textContent = '';
  rmYes.disabled = false; rmYes.textContent = '前往星港 →';
  resoModal.classList.add('show');
  resoModal.setAttribute('aria-hidden', 'false');
  setTimeout(() => rmYes.focus(), 50);
}
function closeResoModal() {
  resoModal.classList.remove('show');
  resoModal.setAttribute('aria-hidden', 'true');
}
rmYes.onclick = async () => {
  if (typeof window.enterThird !== 'function') {
    rmMsg.textContent = '找不到 third.js，請確認它和 index.html 放在同一個資料夾';
    return;
  }
  rmYes.disabled = true; rmYes.textContent = '載入中…';
  try {
    await window.enterThird();
    closeResoModal();
  } catch (err) {
    console.error(err);
    rmMsg.textContent = (err && err.message) || '進入星港時發生錯誤';
    rmYes.disabled = false; rmYes.textContent = '再試一次';
  }
};
document.getElementById('rm-no').onclick = closeResoModal;
resoModal.addEventListener('click', e => { if (e.target === resoModal) closeResoModal(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape' && resoModal.classList.contains('show')) closeResoModal(); });

function openDB() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no indexedDB'));
    const r = indexedDB.open('nebula-echo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function dbRun(mode, fn) {
  return openDB().then(db => new Promise((res, rej) => {
    const tx = db.transaction('songs', mode), st = tx.objectStore('songs');
    const req = fn(st);
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  }));
}
const dbPut = rec => dbRun('readwrite', st => st.put(rec));
const dbDelete = id => dbRun('readwrite', st => st.delete(id));
const dbAll = () => dbRun('readonly', st => st.getAll());

dbAll().then(list => {
  (list || []).sort((a, b) => a.added - b.added).forEach(r => {
    if (!r.blob || songs.some(x => x.id === r.id)) return;
    songs.push({ id: r.id, name: r.name, author: r.author, shape: r.shape, shapeLabel: r.shapeLabel, color: r.color, lrc: r.lrc || null, src: URL.createObjectURL(r.blob) });
  });
  renderWheel();
}).catch(() => {});

const volBoxes = [...document.querySelectorAll('[data-vol]')];
const npVol = document.getElementById('np-vol');
function setVolume(v) {
  volume = Math.min(1, Math.max(0, v));
  if (volume > 0) lastVolume = volume;
  if (masterGain) masterGain.gain.setTargetAtTime(volume, actx.currentTime, 0.03);
  if (!audioSourceConnected) audio.volume = volume;
  try { localStorage.setItem('ne-volume', String(volume)); } catch (e) {}
  const pct = Math.round(volume * 100);
  volBoxes.forEach(b => {
    b.querySelector('.vol-range').value = pct;
    b.querySelector('.vol-range').style.setProperty('--v', pct + '%');
    b.querySelector('.vol-num').textContent = pct;
    b.querySelector('.vol-ico').textContent = pct === 0 ? '🔇' : pct < 40 ? '🔈' : pct < 75 ? '🔉' : '🔊';
  });
  npVol.style.setProperty('--vol', volume);
  npVol.classList.toggle('muted', pct === 0);
  npVol.querySelectorAll('.nv-bars i').forEach((bar, k) => bar.classList.toggle('on', volume > k * 0.25 + 0.01));
  document.getElementById('nv-num').textContent = pct;
  document.getElementById('nv-mute').textContent = pct === 0 ? '恢復' : '靜音';

}
volBoxes.forEach(b => {
  b.querySelector('.vol-range').addEventListener('input', e => setVolume(e.target.value / 100));
  b.querySelector('.vol-ico').addEventListener('click', () => setVolume(volume > 0 ? 0 : (lastVolume || 0.8)));
  b.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); setVolume(volume + (e.deltaY < 0 ? 0.05 : -0.05)); }, { passive: false });
  b.addEventListener('mousedown', e => e.stopPropagation());
});

{
  const track = document.getElementById('nv-track');
  const fromY = e => { const r = track.getBoundingClientRect(); setVolume(1 - (e.clientY - r.top) / r.height); };
  let draggingVol = false;
  track.addEventListener('pointerdown', e => { draggingVol = true; track.setPointerCapture(e.pointerId); fromY(e); });
  track.addEventListener('pointermove', e => { if (draggingVol) fromY(e); });
  track.addEventListener('pointerup', () => { draggingVol = false; });
  document.getElementById('np-vol-btn').addEventListener('click', () => npVol.classList.toggle('open'));
  document.getElementById('nv-mute').addEventListener('click', () => setVolume(volume > 0 ? 0 : (lastVolume || 0.8)));
  npVol.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); setVolume(volume + (e.deltaY < 0 ? 0.05 : -0.05)); }, { passive: false });
  npVol.addEventListener('mousedown', e => e.stopPropagation());
  document.addEventListener('pointerdown', e => { if (!npVol.contains(e.target)) npVol.classList.remove('open'); });
}
setVolume(volume);