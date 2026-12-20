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

function getHolidayTreePreferenceKey() {
  const uid = window.firebaseAuth?.currentUser?.uid;
  return uid ? `umrah_holiday_tree_${uid}` : '';
}

function isHolidayTreeEnabled() {
  const key = getHolidayTreePreferenceKey();
  if (!key) return true;
  try {
    return localStorage.getItem(key) !== 'off';
  } catch (error) {
    console.warn('Could not read the holiday tree preference:', error);
    return true;
  }
}

function updateHolidayTreeToggle() {
  const button = document.getElementById('holidayTreeToggle');
  const label = document.getElementById('holidayTreeToggleLabel');
  const trees = document.querySelectorAll('.holiday-tree-overlay');
  if (!button || !label || !trees.length) return;

  const available = Boolean(getHolidayTreePreferenceKey());
  const enabled = available && isHolidayTreeEnabled();
  button.hidden = !available;
  button.setAttribute('aria-pressed', String(enabled));
  button.title = 'Show or hide the festive tree on every page.';
  label.textContent = `Tree ${enabled ? 'on' : 'off'}`;
  trees.forEach(tree => {
    tree.hidden = !enabled;
  });
}

function mountHolidayDecorFooter() {
  const footer = document.getElementById('holidayDecorFooter');
  if (!footer) {
    console.error('Holiday decoration footer is missing.');
    return;
  }
  document.querySelectorAll('.holiday-tree-overlay, .holiday-nativity-scene')
    .forEach(decoration => footer.appendChild(decoration));
}

function toggleHolidayTree() {
  const key = getHolidayTreePreferenceKey();
  if (!key) return;

  const enabled = !isHolidayTreeEnabled();
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off');
  } catch (error) {
    console.warn('Could not save the holiday tree preference:', error);
    if (typeof toast === 'function') toast('Tree preference could not be saved.', 'error');
  }
  updateHolidayTreeToggle();
}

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
  updateHolidayTreeToggle();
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
  const decorFooter = document.getElementById('holidayDecorFooter');
  if (decorFooter) decorFooter.classList.toggle('is-snowing', shouldRun);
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

function mountMjolnirImpact() {
  const layer = document.getElementById('mjolnirImpactLayer');
  const hammer = document.getElementById('mjolnirImpactHammer');
  const art = layer?.querySelector('.mjolnir-impact-art');
  const grab = document.getElementById('mjolnirHammerGrab');
  const canvas = document.getElementById('mjolnirLightningCanvas');
  const groundCrack = layer?.querySelector('.mjolnir-ground-crack');
  if (!layer || !hammer || !art || !grab || !canvas || !groundCrack) {
    console.error('Mjolnir impact layer is missing required elements.');
    return;
  }

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const state = {
    started: false,
    dragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastAt: 0,
    velocityY: 0,
    x: 0,
    y: 0,
    rotation: 0,
    upwardThrowAttempts: 0,
    throwing: false,
    falling: false,
    resisting: false,
    respawnDue: false,
    context: null,
    readyObserver: null,
    unmountObserver: null,
    timers: new Set(),
    frames: new Set(),
    wobbleTimer: null,
    throwFallback: null,
    resistanceFallback: null,
    fallFallback: null,
    slipTimer: null,
    cleaned: false
  };

  function schedule(callback, delay) {
    const timer = window.setTimeout(() => {
      state.timers.delete(timer);
      if (!state.cleaned) callback();
    }, delay);
    state.timers.add(timer);
    return timer;
  }

  function clearScheduled(timer) {
    if (timer === null) return;
    window.clearTimeout(timer);
    state.timers.delete(timer);
  }

  function requestFrame(callback) {
    const frame = window.requestAnimationFrame(() => {
      state.frames.delete(frame);
      if (!state.cleaned) callback();
    });
    state.frames.add(frame);
    return frame;
  }

  function canAnimate() {
    return !reducedMotion?.matches && window.innerWidth > 480;
  }

  function clearLightning() {
    if (!state.context) return;
    state.context.clearRect(0, 0, canvas.width, canvas.height);
  }

  function drawBolt(context, width, height) {
    const edge = Math.floor(Math.random() * 4);
    const start = edge === 0 ? { x: Math.random() * width, y: 0 }
      : edge === 1 ? { x: width, y: Math.random() * height }
      : edge === 2 ? { x: Math.random() * width, y: height }
      : { x: 0, y: Math.random() * height };
    const end = { x: Math.random() * width, y: Math.random() * height };
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const points = [start];
    const segments = 11;
    for (let index = 1; index < segments; index++) {
      const progress = index / segments;
      const offset = (Math.random() - .5) * Math.min(100, width * .12);
      points.push({
        x: start.x + dx * progress - dy / length * offset,
        y: start.y + dy * progress + dx / length * offset
      });
    }
    points.push(end);

    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach(point => context.lineTo(point.x, point.y));
    context.strokeStyle = 'rgba(95, 190, 255, .72)';
    context.lineWidth = 3;
    context.shadowColor = 'rgba(105, 202, 255, .9)';
    context.shadowBlur = 14;
    context.stroke();
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach(point => context.lineTo(point.x, point.y));
    context.strokeStyle = 'rgba(240, 251, 255, .92)';
    context.lineWidth = 1.1;
    context.shadowBlur = 4;
    context.stroke();

    if (points.length > 6 && Math.random() > .35) {
      const branch = points[5];
      context.beginPath();
      context.moveTo(branch.x, branch.y);
      context.lineTo(branch.x + (Math.random() - .5) * 90, branch.y + 35 + Math.random() * 80);
      context.strokeStyle = 'rgba(174, 226, 255, .66)';
      context.lineWidth = 1;
      context.shadowBlur = 6;
      context.stroke();
    }
    context.restore();
  }

  function drawLightningBurst(brief = false) {
    if (!canAnimate()) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const ratio = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    state.context = canvas.getContext('2d');
    if (!state.context) {
      console.error('Mjolnir lightning could not create a 2D canvas context.');
      return;
    }
    state.context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const flashes = brief ? [0] : [0, 82, 168];
    flashes.forEach((delay, flashIndex) => {
      schedule(() => {
        clearLightning();
        const boltCount = brief ? 1 : (flashIndex === 1 ? 2 : 1 + Math.floor(Math.random() * 2));
        for (let index = 0; index < boltCount; index++) drawBolt(state.context, width, height);
      }, delay);
      schedule(clearLightning, delay + (brief ? 72 : 54));
    });
  }

  function triggerImpact() {
    if (!canAnimate()) return;
    layer.classList.add('is-flashing');
    drawLightningBurst();
    document.body.classList.add('mjolnir-impact-shake');
    schedule(() => {
      layer.classList.remove('is-flashing');
      document.body.classList.remove('mjolnir-impact-shake');
    }, 200);
  }

  function triggerResistanceSpark() {
    if (!canAnimate()) return;
    layer.classList.add('is-sparking');
    drawLightningBurst(true);
    document.body.classList.add('mjolnir-impact-shake');
    schedule(() => {
      layer.classList.remove('is-sparking');
      document.body.classList.remove('mjolnir-impact-shake');
    }, 150);
  }

  function startDropCycle() {
    if (state.cleaned || !canAnimate()) return;
    state.respawnDue = false;
    state.upwardThrowAttempts = 0;
    state.throwing = false;
    state.falling = false;
    state.resisting = false;
    clearScheduled(state.slipTimer);
    state.slipTimer = null;
    clearScheduled(state.fallFallback);
    state.fallFallback = null;
    hammer.hidden = false;
    layer.hidden = false;
    layer.classList.remove(
      'is-landed', 'is-dropping', 'is-falling', 'is-resisting',
      'is-ascending', 'is-flashing', 'is-sparking', 'is-visible'
    );
    hammer.classList.remove('is-dragging');
    art.classList.remove('is-wobbling');
    hammer.style.setProperty('--hammer-x', '0px');
    hammer.style.setProperty('--hammer-y', '0px');
    art.style.setProperty('--hammer-rotation', '0deg');
    state.x = 0;
    state.y = 0;
    state.rotation = 0;
    clearLightning();

    requestFrame(() => {
      layer.classList.add('is-visible');
      requestFrame(() => layer.classList.add('is-dropping'));
    });
  }

  function startWobble() {
    clearScheduled(state.wobbleTimer);
    art.classList.remove('is-wobbling');
    requestFrame(() => art.classList.add('is-wobbling'));
    state.wobbleTimer = schedule(() => {
      art.classList.remove('is-wobbling');
      state.wobbleTimer = null;
    }, 720);
  }

  function finishResistance() {
    if (!state.resisting) return;
    state.resisting = false;
    clearScheduled(state.resistanceFallback);
    state.resistanceFallback = null;
    state.x = 0;
    state.y = 0;
    state.rotation = 0;
    hammer.style.setProperty('--hammer-x', '0px');
    hammer.style.setProperty('--hammer-y', '0px');
    art.style.setProperty('--hammer-rotation', '0deg');
    layer.classList.remove('is-resisting');
    layer.classList.add('is-landed');
  }

  function resistThrow() {
    if (!layer.classList.contains('is-landed') || state.resisting || state.falling) return;
    state.resisting = true;
    clearScheduled(state.wobbleTimer);
    state.wobbleTimer = null;
    art.classList.remove('is-wobbling');
    layer.classList.remove('is-landed');
    layer.classList.add('is-resisting');
    triggerResistanceSpark();
    state.resistanceFallback = schedule(finishResistance, 950);
  }

  function attemptUpwardThrow() {
    state.upwardThrowAttempts += 1;
    if (state.upwardThrowAttempts <= 5) {
      resistThrow();
      return;
    }
    state.upwardThrowAttempts = 0;
    throwHammer();
  }

  function finishFall() {
    if (!state.falling) return;
    state.falling = false;
    clearScheduled(state.fallFallback);
    state.fallFallback = null;
    state.x = 0;
    state.y = 0;
    state.rotation = 0;
    hammer.style.setProperty('--hammer-x', '0px');
    hammer.style.setProperty('--hammer-y', '0px');
    art.style.setProperty('--hammer-rotation', '0deg');
    layer.classList.remove('is-falling');
    layer.classList.add('is-landed');
    if (state.dragging) {
      state.startX = state.lastX;
      state.startY = state.lastY;
      state.velocityY = 0;
    }
    triggerImpact();
  }

  function dropBack() {
    if (!layer.classList.contains('is-landed') || state.falling || state.throwing) return;
    clearScheduled(state.slipTimer);
    state.slipTimer = null;
    state.falling = true;
    clearScheduled(state.wobbleTimer);
    state.wobbleTimer = null;
    art.classList.remove('is-wobbling');
    layer.classList.remove('is-landed');
    layer.classList.add('is-falling');
    state.fallFallback = schedule(finishFall, 1000);
  }

  function finishThrow() {
    if (!state.throwing) return;
    state.throwing = false;
    clearScheduled(state.throwFallback);
    state.throwFallback = null;
    hammer.hidden = true;
    layer.classList.remove('is-ascending', 'is-landed', 'is-flashing', 'is-visible');
    clearLightning();
    schedule(() => {
      state.respawnDue = true;
      startDropCycle();
    }, 120000);
  }

  function throwHammer() {
    if (!layer.classList.contains('is-landed') || state.throwing || state.falling || state.resisting) return;
    state.throwing = true;
    state.upwardThrowAttempts = 0;
    clearScheduled(state.wobbleTimer);
    state.wobbleTimer = null;
    art.classList.remove('is-wobbling');
    layer.classList.remove('is-landed', 'is-flashing');
    layer.classList.add('is-ascending');
    state.throwFallback = schedule(finishThrow, 3200);
  }

  function updateDrag(event) {
    if (state.falling) {
      state.lastX = event.clientX;
      state.lastY = event.clientY;
      state.lastAt = performance.now();
      return;
    }
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    const now = performance.now();
    const elapsed = Math.max(1, now - state.lastAt);
    state.velocityY = dy / elapsed;
    const footer = document.getElementById('holidayDecorFooter');
    const footerWidth = footer?.getBoundingClientRect().width || 0;
    const hammerWidth = hammer.getBoundingClientRect().width || 240;
    const baseLeft = parseFloat(window.getComputedStyle(hammer).left) || 0;
    const safeRight = Math.max(0, window.innerWidth - footerWidth - hammerWidth - baseLeft - 12);
    const maxX = Math.min(20, safeRight);
    state.x = Math.min(maxX, Math.max(-14, state.x + dx * .18));
    state.y = Math.min(0, Math.max(-64, state.y + dy * .22));
    state.rotation += dx * .8;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastAt = now;
    hammer.style.setProperty('--hammer-x', `${state.x}px`);
    hammer.style.setProperty('--hammer-y', `${state.y}px`);
    art.style.setProperty('--hammer-rotation', `${state.rotation}deg`);
    if (state.y <= -44 && state.slipTimer === null) {
      state.slipTimer = schedule(() => {
        state.slipTimer = null;
        if (state.dragging && state.y <= -40) dropBack();
      }, 700);
    } else if (state.y > -34) {
      clearScheduled(state.slipTimer);
      state.slipTimer = null;
    }
  }

  function finishDrag(event, canThrow) {
    if (!state.dragging) return;
    if (event && event.pointerId === state.pointerId &&
        (event.clientX !== state.lastX || event.clientY !== state.lastY)) updateDrag(event);
    const pointerId = state.pointerId;
    const upwardDistance = state.lastY - state.startY;
    const shouldThrow = !state.falling && canThrow &&
      (upwardDistance < -90 || state.velocityY < -.8);
    state.dragging = false;
    state.pointerId = null;
    hammer.classList.remove('is-dragging');
    clearScheduled(state.slipTimer);
    state.slipTimer = null;
    if (pointerId !== null && grab.hasPointerCapture(pointerId)) grab.releasePointerCapture(pointerId);
    if (shouldThrow) {
      attemptUpwardThrow();
      return;
    }
    if (state.falling) return;
    if (state.y < -6) {
      dropBack();
      return;
    }
    startWobble();
  }

  function onPointerDown(event) {
    if (!event.isPrimary || !layer.classList.contains('is-landed') ||
        state.throwing || state.falling) return;
    event.preventDefault();
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.startX = state.lastX = event.clientX;
    state.startY = state.lastY = event.clientY;
    state.lastAt = performance.now();
    state.velocityY = 0;
    state.x = parseFloat(hammer.style.getPropertyValue('--hammer-x')) || 0;
    state.y = parseFloat(hammer.style.getPropertyValue('--hammer-y')) || 0;
    state.rotation = parseFloat(art.style.getPropertyValue('--hammer-rotation')) || 0;
    hammer.classList.add('is-dragging');
    grab.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    event.preventDefault();
    updateDrag(event);
  }

  function onPointerUp(event) {
    if (event.pointerId !== state.pointerId) return;
    finishDrag(event, true);
  }

  function onPointerCancel(event) {
    if (event.pointerId !== state.pointerId) return;
    finishDrag(event, false);
  }

  function onKeyboard(event) {
    if (!layer.classList.contains('is-landed') || state.throwing || state.resisting || state.falling) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      state.rotation = (parseFloat(art.style.getPropertyValue('--hammer-rotation')) || 0) +
        (event.key === 'ArrowLeft' ? -45 : 45);
      art.style.setProperty('--hammer-rotation', `${state.rotation}deg`);
      startWobble();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      attemptUpwardThrow();
    }
  }

  function onAnimationEnd(event) {
    if (event.target !== hammer) return;
    if (event.animationName === 'mjolnirImpactDrop') {
      layer.classList.remove('is-dropping');
      layer.classList.add('is-landed');
      triggerImpact();
    } else if (event.animationName === 'mjolnirFallBack') {
      finishFall();
    } else if (event.animationName === 'mjolnirResistance') {
      finishResistance();
    } else if (event.animationName === 'mjolnirAscend') {
      finishThrow();
    }
  }

  function startWhenReady() {
    if (state.cleaned || state.started ||
        !document.body.classList.contains('auth-ready') ||
        !document.body.classList.contains('app-ready')) return;
    state.readyObserver?.disconnect();
    if (!canAnimate()) return;
    state.started = true;
    startDropCycle();
  }

  function onResize() {
    if (window.innerWidth <= 480) {
      if (state.dragging) finishDrag(null, false);
      return;
    }
    startWhenReady();
    if (state.respawnDue) startDropCycle();
  }

  function onMotionChange() {
    if (reducedMotion?.matches) return;
    startWhenReady();
    if (state.respawnDue) startDropCycle();
  }

  function cleanup() {
    if (state.cleaned) return;
    state.cleaned = true;
    state.readyObserver?.disconnect();
    state.unmountObserver?.disconnect();
    controller.abort();
    state.timers.forEach(timer => window.clearTimeout(timer));
    state.timers.clear();
    state.frames.forEach(frame => window.cancelAnimationFrame(frame));
    state.frames.clear();
    if (state.pointerId !== null && grab.hasPointerCapture(state.pointerId)) {
      grab.releasePointerCapture(state.pointerId);
    }
    document.body.classList.remove('mjolnir-impact-shake');
    clearLightning();
  }

  grab.addEventListener('pointerdown', onPointerDown, { signal: controller.signal });
  grab.addEventListener('pointermove', onPointerMove, { signal: controller.signal });
  grab.addEventListener('pointerup', onPointerUp, { signal: controller.signal });
  grab.addEventListener('pointercancel', onPointerCancel, { signal: controller.signal });
  grab.addEventListener('lostpointercapture', onPointerCancel, { signal: controller.signal });
  grab.addEventListener('keydown', onKeyboard, { signal: controller.signal });
  grab.addEventListener('click', event => {
    if (event.detail === 0 && layer.classList.contains('is-landed')) startWobble();
  }, { signal: controller.signal });
  hammer.addEventListener('animationend', onAnimationEnd, { signal: controller.signal });
  window.addEventListener('resize', onResize, { signal: controller.signal });
  window.addEventListener('pagehide', cleanup, { once: true, signal: controller.signal });
  reducedMotion?.addEventListener?.('change', onMotionChange, { signal: controller.signal });
  state.readyObserver = new MutationObserver(startWhenReady);
  state.readyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  state.unmountObserver = new MutationObserver(() => {
    if (!layer.isConnected) cleanup();
  });
  state.unmountObserver.observe(document.body, { childList: true });
  startWhenReady();
}

window.addEventListener('load', updateHolidayTreeToggle);
mountHolidayDecorFooter();
mountMjolnirImpact();
