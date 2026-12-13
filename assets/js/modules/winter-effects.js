const winterDashboardEffect = {
  active: false,
  animationFrame: 0,
  canvas: null,
  context: null,
  headerTrim: null,
  fogLayers: [],
  width: 0,
  height: 0,
  flakes: [],
  lastFrameAt: 0,
  wind: 0,
  windTarget: 0,
  nextWindChange: 0,
  storageWarningShown: false
};

function isWinterEffectSeason(date = new Date()) {
  const month = date.getMonth();
  return month === 10 || month === 11 || month === 0 || month === 1;
}

function getWinterEffectPreferenceKey() {
  const uid = window.firebaseAuth?.currentUser?.uid;
  return uid ? `umrah_winter_effect_${uid}` : '';
}

function isWinterEffectEnabled() {
  const key = getWinterEffectPreferenceKey();
  if (!key) return false;
  try {
    return localStorage.getItem(key) !== 'off';
  } catch (error) {
    console.warn('Could not read the winter effect preference:', error);
    return true;
  }
}

function setWinterEffectPreference(enabled) {
  const key = getWinterEffectPreferenceKey();
  if (!key) return;
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off');
  } catch (error) {
    console.warn('Could not save the winter effect preference:', error);
    if (!winterDashboardEffect.storageWarningShown) {
      winterDashboardEffect.storageWarningShown = true;
      if (typeof toast === 'function') toast('Winter effect preference could not be saved.', 'error');
    }
  }
}

function updateWinterEffectToggle() {
  const button = document.getElementById('winterEffectToggle');
  const label = document.getElementById('winterEffectToggleLabel');
  if (!button || !label) return;
  const available = Boolean(window.firebaseAuth?.currentUser) && isWinterEffectSeason();
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  const enabled = available && isWinterEffectEnabled() && !reducedMotion;
  button.hidden = !available;
  button.disabled = reducedMotion;
  button.setAttribute('aria-pressed', String(enabled));
  button.title = reducedMotion
    ? 'Disabled because reduced motion is enabled in your device settings.'
    : 'Toggle seasonal snowfall, fog, and the top decoration across the site.';
  label.textContent = reducedMotion ? 'Motion reduced' : `Snow ${enabled ? 'on' : 'off'}`;
}

function ensureWinterEffectLayers() {
  const state = winterDashboardEffect;
  const canvas = document.getElementById('winterDashboardCanvas');
  if (canvas && canvas.parentElement !== document.body) document.body.appendChild(canvas);
  state.canvas = canvas;
  state.headerTrim = document.getElementById('winterHeaderTrim');
  state.fogLayers = ['winterFogLayer1', 'winterFogLayer2']
    .map(id => document.getElementById(id))
    .filter(Boolean);
  state.fogLayers.forEach(layer => {
    if (layer.parentElement !== document.body) document.body.appendChild(layer);
  });
}

function resizeWinterDashboardCanvas() {
  const state = winterDashboardEffect;
  const canvas = state.canvas;
  if (!canvas) return;
  const left = 0;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const ratio = Math.min(1.5, window.devicePixelRatio || 1);
  state.width = width;
  state.height = height;
  state.wind = 0;
  state.windTarget = 0;
  state.nextWindChange = 0;
  canvas.style.left = `${left}px`;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  state.context = canvas.getContext('2d');
  if (!state.context) {
    console.error('Winter effect could not create a 2D canvas context.');
    stopWinterDashboardEffect();
    return;
  }
  state.context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const count = width < 768 ? 30 : 120;
  state.flakes = Array.from({ length: count }, () => createWinterFlake(width, height));
}

const winterFlakeLayers = [
  { radius: .45, radiusRange: .65, speed: .28, speedRange: .3, sway: .3, swayRange: .55, opacity: .22, opacityRange: .26 },
  { radius: 1, radiusRange: 1, speed: .55, speedRange: .5, sway: .55, swayRange: .8, opacity: .38, opacityRange: .32 },
  { radius: 1.8, radiusRange: 1.6, speed: .95, speedRange: .85, sway: .8, swayRange: 1.05, opacity: .58, opacityRange: .36 }
];

function createWinterFlake(width, height) {
  const layer = Math.floor(Math.random() * winterFlakeLayers.length);
  const range = winterFlakeLayers[layer];
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    layer,
    radius: range.radius + Math.random() * range.radiusRange,
    speed: range.speed + Math.random() * range.speedRange,
    sway: range.sway + Math.random() * range.swayRange,
    opacity: range.opacity + Math.random() * range.opacityRange,
    angle: Math.random() * Math.PI * 2,
    rotation: Math.random() * Math.PI
  };
}

function drawWinterSnow(now) {
  const state = winterDashboardEffect;
  const ctx = state.context;
  if (!state.active || !ctx) return;
  if (document.hidden) {
    state.animationFrame = 0;
    return;
  }
  if (!window.firebaseAuth?.currentUser || !document.querySelector('.page.act')) {
    stopWinterDashboardEffect();
    return;
  }
  if (now - state.lastFrameAt < 32) {
    state.animationFrame = requestAnimationFrame(drawWinterSnow);
    return;
  }
  const delta = Math.min(2, (now - (state.lastFrameAt || now - 16)) / 16.67);
  state.lastFrameAt = now;
  if (now >= state.nextWindChange) {
    state.windTarget = (Math.random() - .5) * 1.15;
    state.nextWindChange = now + 3800 + Math.random() * 5200;
  }
  state.wind += (state.windTarget - state.wind) * Math.min(1, delta * .018);
  ctx.clearRect(0, 0, state.width, state.height);
  const lightTheme = !document.body.classList.contains('dark');
  const flakeColor = lightTheme ? '#b9d1ee' : '#fff';
  const flakeShadow = lightTheme ? 'rgba(43, 73, 110, .72)' : 'rgba(25, 45, 65, .72)';
  const flakeStroke = lightTheme ? 'rgba(83, 116, 154, .86)' : 'rgba(255, 255, 255, .98)';
  state.flakes.forEach(flake => {
    flake.angle += .01 * delta;
    flake.rotation += (.006 + flake.layer * .006) * delta;
    flake.x += (
      Math.sin(flake.angle) * flake.sway +
      state.wind * (.35 + flake.layer * .3)
    ) * delta;
    flake.y += flake.speed * delta;
    if (flake.y > state.height + 4) {
      Object.assign(flake, createWinterFlake(state.width, state.height));
      flake.y = -flake.radius;
    }
    if (flake.x > state.width + 5) flake.x = -5;
    else if (flake.x < -5) flake.x = state.width + 5;
    ctx.save();
    ctx.translate(flake.x, flake.y);
    ctx.rotate(flake.rotation);
    ctx.globalAlpha = flake.opacity;
    ctx.shadowColor = flakeShadow;
    ctx.shadowBlur = Math.min(7, 1 + flake.radius * 1.2);
    ctx.fillStyle = flakeColor;
    ctx.beginPath();
    ctx.arc(0, 0, flake.radius * .58, 0, Math.PI * 2);
    ctx.fill();
    if (flake.layer === 2) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = flakeStroke;
      ctx.lineWidth = Math.max(.7, flake.radius * .32);
      ctx.lineCap = 'round';
      ctx.beginPath();
      const armLength = flake.radius * 1.65;
      for (let arm = 0; arm < 6; arm++) {
        const angle = arm * Math.PI / 3;
        const endX = Math.cos(angle) * armLength;
        const endY = Math.sin(angle) * armLength;
        ctx.moveTo(0, 0);
        ctx.lineTo(endX, endY);
        const branchX = Math.cos(angle) * armLength * .58;
        const branchY = Math.sin(angle) * armLength * .58;
        for (const side of [-1, 1]) {
          const branchAngle = angle + side * .72;
          ctx.moveTo(branchX, branchY);
          ctx.lineTo(
            branchX - Math.cos(branchAngle) * armLength * .42,
            branchY - Math.sin(branchAngle) * armLength * .42
          );
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  });
  state.animationFrame = requestAnimationFrame(drawWinterSnow);
}

function stopWinterDashboardEffect() {
  const state = winterDashboardEffect;
  state.active = false;
  if (state.animationFrame) cancelAnimationFrame(state.animationFrame);
  state.animationFrame = 0;
  state.lastFrameAt = 0;
  state.canvas?.classList.remove('is-active');
  state.headerTrim?.classList.remove('is-active');
  state.fogLayers.forEach(layer => layer.classList.remove('is-active'));
  if (state.context) state.context.clearRect(0, 0, state.width, state.height);
  updateWinterEffectToggle();
}

function setWinterDashboardActive(isActive) {
  const state = winterDashboardEffect;
  ensureWinterEffectLayers();
  const shouldRun = Boolean(isActive && window.firebaseAuth?.currentUser &&
    isWinterEffectSeason() && isWinterEffectEnabled() &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  updateWinterEffectToggle();
  if (!shouldRun) {
    if (state.active) stopWinterDashboardEffect();
    return;
  }
  if (!state.canvas) return;
  if (!state.active) {
    state.active = true;
    resizeWinterDashboardCanvas();
    state.canvas.classList.add('is-active');
    state.headerTrim?.classList.add('is-active');
    state.fogLayers.forEach(layer => layer.classList.add('is-active'));
    state.animationFrame = requestAnimationFrame(drawWinterSnow);
  }
}

function toggleWinterDashboardEffect() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const enabled = !isWinterEffectEnabled();
  setWinterEffectPreference(enabled);
  setWinterDashboardActive(Boolean(document.querySelector('.page.act')));
}

window.addEventListener('resize', () => {
  if (winterDashboardEffect.active) resizeWinterDashboardCanvas();
});

document.addEventListener('visibilitychange', () => {
  const state = winterDashboardEffect;
  if (!state.active) return;
  if (document.hidden) {
    if (state.animationFrame) cancelAnimationFrame(state.animationFrame);
    state.animationFrame = 0;
    return;
  }
  state.lastFrameAt = 0;
  state.animationFrame = requestAnimationFrame(drawWinterSnow);
});

window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => {
  setWinterDashboardActive(Boolean(document.querySelector('.page.act')));
});
