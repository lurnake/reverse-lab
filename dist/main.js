import { advance, newDrive, scenarios } from './driving.js';
import { createWorld } from './world.js';
import { drawCabin, drawMap } from './instruments.js';
import { createEngineSound } from './engine.js';

const viewport = document.querySelector('#viewport');
const parkingMap = document.querySelector('#map');
const cabin = document.querySelector('#cabin');
const speed = document.querySelector('#speed');
const timer = document.querySelector('#timer');
const finishTime = document.querySelector('#finish-time');
const gear = document.querySelector('#gear');
const objective = document.querySelector('#objective-title');
const objectiveText = document.querySelector('#objective-text');
const objectiveIcon = document.querySelector('.objective-icon use');
const finish = document.querySelector('#finish');
const finishDetails = document.querySelector('#finish-details');
const notice = document.querySelector('#scene-notice');
const direction = document.querySelector('#view-direction');
const soundButton = document.querySelector('#sound');
const soundState = document.querySelector('#sound-state');
const help = document.querySelector('#controls-dialog');
const scenarioButtons = [...document.querySelectorAll('[data-scenario][aria-pressed]')];
const holdButtons = [...document.querySelectorAll('[data-drive]')];
const keyActions = new Map([
  ['KeyW', 'forward'], ['ArrowUp', 'forward'], ['KeyS', 'reverse'], ['ArrowDown', 'reverse'],
  ['KeyA', 'left'], ['ArrowLeft', 'left'], ['KeyD', 'right'], ['ArrowRight', 'right'],
  ['Space', 'brake'], ['KeyC', 'rear'],
]);

const pressed = new Map();
const inputs = { forward: false, reverse: false, left: false, right: false, brake: false, rear: false };
const engine = createEngineSound();
let scenarioKey = 'bay';
let scenario = scenarios[scenarioKey];
let drive = newDrive(scenario);
let startedAt = null;
let finishedIn = null;
let needsDraw = true;
let world;

try {
  world = createWorld(document.querySelector('#world'));
} catch (error) {
  console.warn('Could not start the cockpit renderer.', error);
  document.querySelector('#world').classList.add('map-only');
}

let padInputs = {};
let focused = true;
const padStatus = document.querySelector('#pad-status');
const pairingHint = padStatus.textContent;
function pollController() {
  let pad;
  try {
    pad = Array.from(navigator.getGamepads?.() ?? []).find(p => p?.connected && p.mapping === 'standard');
  } catch { /* Embedded pages can restrict controller access. */ }
  write(padStatus, pad ? 'Connected: ' + pad.id : pairingHint);
  const next = {};
  if (pad && focused && !document.hidden && !help.open) {
    const axis = pad.axes[0] || 0;
    const steer = Math.max(0, (Math.abs(axis) - .12) / .88);
    next.left = axis < 0 ? steer : 0;
    next.right = axis > 0 ? steer : 0;
    next.forward = pad.buttons[7]?.value || 0;
    next.reverse = pad.buttons[6]?.value || 0;
    next.brake = pad.buttons[0]?.pressed;
    next.rear = pad.buttons[5]?.pressed;
    if ((next.forward || next.reverse) && !(padInputs.forward || padInputs.reverse)) engine.unlock();
  }
  if (Object.keys(inputs).some(action => (next[action] || 0) !== (padInputs[action] || 0))) {
    padInputs = next;
    updateInputs();
  }
}

function updateInputs() {
  const active = new Set(pressed.values());
  const wasRear = inputs.rear;
  for (const action of Object.keys(inputs)) inputs[action] = active.has(action) || padInputs[action] || false;
  for (const button of holdButtons) button.toggleAttribute('data-held', inputs[button.dataset.drive]);
  if (wasRear !== inputs.rear) {
    direction.textContent = inputs.rear ? 'REAR' : 'FRONT';
    needsDraw = true;
  }
}

function clearInputs() {
  padInputs = {};
  pressed.clear();
  updateInputs();
}

function loadScenario(key) {
  scenarioKey = key;
  scenario = scenarios[key];
  drive = newDrive(scenario);
  startedAt = finishedIn = null;
  clearInputs();
  viewport.dataset.scenario = key;
  for (const button of scenarioButtons) button.setAttribute('aria-pressed', String(button.dataset.scenario === key));
  objective.textContent = scenario.title;
  objectiveIcon.setAttribute('href', key === 'bay' ? '#icon-bay' : '#icon-street');
  world?.setScenario(key);
  needsDraw = true;
  updateHUD();
}

for (const button of scenarioButtons) {
  button.addEventListener('click', () => {
    if (button.dataset.scenario !== scenarioKey) loadScenario(button.dataset.scenario);
  });
}
const screen = document.querySelector('main');
const fullscreen = document.querySelector('#fullscreen');
function immersive(enabled) {
  screen.classList.toggle('immersive', enabled);
  const label = enabled ? 'Exit fullscreen' : 'Enter fullscreen';
  fullscreen.setAttribute('aria-label', label);
  fullscreen.title = label;
}
fullscreen.addEventListener('click', async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (screen.classList.contains('immersive')) immersive(false);
  else {
    try { await screen.requestFullscreen(); }
    catch { immersive(true); }
  }
});
document.addEventListener('fullscreenchange', () => immersive(document.fullscreenElement === screen));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.fullscreenElement) immersive(false);
});
document.querySelector('#reset').addEventListener('click', () => loadScenario(scenarioKey));
document.querySelector('#again').addEventListener('click', () => {
  loadScenario(scenarioKey);
  document.querySelector('#reset').focus();
});
soundButton.addEventListener('click', () => {
  const enabled = soundButton.getAttribute('aria-pressed') !== 'true';
  soundButton.setAttribute('aria-pressed', String(enabled));
  soundState.setAttribute('href', enabled ? '#icon-sound-on' : '#icon-sound-off');
  engine.setEnabled(enabled);
});
document.querySelector('#show-controls').addEventListener('click', () => {
  clearInputs();
  help.showModal();
});
document.querySelector('#close-controls').addEventListener('click', () => help.close());

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || help.open) return;
  const driving = drive.speed !== 0 || inputs.forward || inputs.reverse;
  if (event.code === 'Space' && !driving && event.target instanceof HTMLButtonElement && !event.target.dataset.drive) return;
  const focusedControl = event.target instanceof HTMLButtonElement ? event.target.dataset.drive : undefined;
  const action = event.code === 'Enter' ? focusedControl : keyActions.get(event.code);
  if (action) {
    event.preventDefault();
    pressed.set(event.code, action);
    updateInputs();
    if (!event.repeat && (action === 'forward' || action === 'reverse')) engine.unlock();
  } else if (!event.repeat && event.code === 'KeyR') {
    loadScenario(scenarioKey);
  }
});
document.addEventListener('keyup', event => {
  if (pressed.delete(event.code)) updateInputs();
});
window.addEventListener('blur', () => { focused = false; clearInputs(); });
window.addEventListener('focus', () => { focused = true; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearInputs();
  engine.update(drive, inputs, true);
});

for (const button of holdButtons) {
  const release = event => {
    const action = pressed.get(event.pointerId);
    pressed.delete(event.pointerId);
    updateInputs();
    if (event.type === 'pointerup' && (action === 'forward' || action === 'reverse')) engine.unlock();
  };
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    const action = button.dataset.drive;
    pressed.set(event.pointerId, action);
    updateInputs();
    if (action === 'forward' || action === 'reverse') engine.unlock();
  });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', event => event.preventDefault());
}

function write(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function formatTime(milliseconds) {
  const tenths = Math.floor(milliseconds / 100);
  const minutes = String(Math.floor(tenths / 600)).padStart(2, '0');
  const seconds = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  return `${minutes}:${seconds}.${tenths % 10}`;
}

function updateHUD(now = performance.now()) {
  const time = formatTime(finishedIn ?? (startedAt === null ? 0 : now - startedAt));
  write(timer, time);
  write(speed, String(Math.round(Math.abs(drive.speed) * 3.6)));
  write(gear, drive.gear);
  const gearName = { N: 'Neutral gear', D: 'Drive gear', R: 'Reverse gear' }[drive.gear];
  if (gear.getAttribute('aria-label') !== gearName) gear.setAttribute('aria-label', gearName);
  const collided = drive.collisionFade > 0;
  const status = drive.complete ? 'complete' : collided ? 'collision' : 'ready';
  if (viewport.dataset.status !== status) viewport.dataset.status = status;

  finish.hidden = !drive.complete;
  if (drive.complete) {
    write(finishTime, time);
    write(finishDetails, scenarioKey === 'bay' ? 'You’re lined up inside the bay.' : 'You’re lined up between the parked cars.');
  }

  notice.hidden = world ? !collided : drive.complete;
  if (collided) write(notice, drive.collision);
  else if (!world) write(notice, 'Cockpit unavailable. Keep driving with the top view.');
  write(objective, drive.approaching ? 'Drive forward past the space' : scenario.title);
  const feedback = drive.complete ? 'Parking complete.' : collided ? drive.collision : drive.approaching ? 'Look over the marked space as you pass it.' : scenario.instruction;
  write(objectiveText, feedback);
}

const observer = new ResizeObserver(() => {
  world?.resize();
  needsDraw = true;
});
observer.observe(viewport);

let previous;
let accumulator = 0;
const step = 1 / 120;
function frame(now) {
  pollController();
  const elapsed = previous === undefined ? 0 : Math.min((now - previous) / 1000, .06);
  previous = now;
  accumulator += elapsed;
  const moving = Math.abs(drive.speed) > .0001 || inputs.forward || inputs.reverse || drive.steering
    || inputs.left || inputs.right;
  const wasComplete = drive.complete;
  while (accumulator >= step) {
    advance(drive, scenario, inputs, step);
    accumulator -= step;
  }

  if (startedAt === null && !drive.approaching) startedAt = now;
  if (drive.complete && !wasComplete && startedAt !== null) finishedIn = now - startedAt;

  if (needsDraw || moving || wasComplete !== drive.complete) {
    world?.draw(drive, inputs.rear);
    drawMap(parkingMap, scenario, drive, inputs.rear, scenarioKey);
    drawCabin(cabin, inputs.rear, drive.steering, drive.speed);
    needsDraw = false;
  }
  updateHUD(now);
  engine.update(drive, inputs);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
