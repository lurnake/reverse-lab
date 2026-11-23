import { advance, newDrive, scenarios } from './driving.js';
import { createWorld } from './world.js';
import { drawCabin, drawMap } from './instruments.js';

const viewport = document.querySelector('#viewport');
const parkingMap = document.querySelector('#map');
const cabin = document.querySelector('#cabin');
const speed = document.querySelector('#speed');
const gear = document.querySelector('#gear');
const objective = document.querySelector('#objective-title');
const objectiveText = document.querySelector('#objective-text');
const objectiveIcon = document.querySelector('.objective-icon use');
const finish = document.querySelector('#finish');
const finishDetails = document.querySelector('#finish-details');
const notice = document.querySelector('#scene-notice');
const direction = document.querySelector('#view-direction');
const cameraButton = document.querySelector('#camera');
const help = document.querySelector('#controls-dialog');
const scenarioButtons = [...document.querySelectorAll('[data-scenario][aria-pressed]')];
const driveButtons = [...document.querySelectorAll('[data-drive]')];
const keyActions = new Map([
  ['KeyW', 'forward'], ['ArrowUp', 'forward'], ['KeyS', 'reverse'], ['ArrowDown', 'reverse'],
  ['KeyA', 'left'], ['ArrowLeft', 'left'], ['KeyD', 'right'], ['ArrowRight', 'right'],
  ['Space', 'brake'],
]);

const pressed = new Map();
const inputs = { forward: false, reverse: false, left: false, right: false, brake: false };
let scenarioKey = 'bay';
let scenario = scenarios[scenarioKey];
let drive = newDrive(scenario);
let reverseView = true;
let needsDraw = true;
let world;

try {
  world = createWorld(document.querySelector('#world'));
} catch (error) {
  console.warn('Could not start the cockpit renderer.', error);
  document.querySelector('#world').classList.add('map-only');
}

function updateInputs() {
  const active = new Set(pressed.values());
  for (const action of Object.keys(inputs)) inputs[action] = active.has(action);
  for (const button of driveButtons) button.toggleAttribute('data-held', inputs[button.dataset.drive]);
}

function clearInputs() {
  pressed.clear();
  updateInputs();
}

function switchCamera() {
  reverseView = !reverseView;
  direction.textContent = reverseView ? 'REAR' : 'FRONT';
  cameraButton.setAttribute('aria-label', reverseView ? 'Switch to front view' : 'Switch to rear view');
  needsDraw = true;
}

function loadScenario(key) {
  scenarioKey = key;
  scenario = scenarios[key];
  drive = newDrive(scenario);
  clearInputs();
  if (!reverseView) switchCamera();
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
document.querySelector('#reset').addEventListener('click', () => loadScenario(scenarioKey));
document.querySelector('#again').addEventListener('click', () => {
  loadScenario(scenarioKey);
  document.querySelector('#reset').focus();
});
cameraButton.setAttribute('aria-label', 'Switch to front view');
cameraButton.addEventListener('click', switchCamera);
document.querySelector('#show-controls').addEventListener('click', () => {
  clearInputs();
  help.showModal();
});
document.querySelector('#close-controls').addEventListener('click', () => help.close());

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || help.open) return;
  const driving = drive.speed !== 0 || inputs.forward || inputs.reverse;
  if (event.code === 'Space' && !driving && event.target instanceof HTMLButtonElement && !event.target.dataset.drive) return;
  const action = keyActions.get(event.code);
  if (action) {
    event.preventDefault();
    pressed.set(event.code, action);
    updateInputs();
  } else if (!event.repeat && event.code === 'KeyR') {
    loadScenario(scenarioKey);
  } else if (!event.repeat && event.code === 'KeyC') {
    switchCamera();
  }
});
document.addEventListener('keyup', event => {
  if (pressed.delete(event.code)) updateInputs();
});
window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearInputs();
});

for (const button of driveButtons) {
  const release = event => {
    pressed.delete(event.pointerId);
    updateInputs();
  };
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pressed.set(event.pointerId, button.dataset.drive);
    updateInputs();
  });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', event => event.preventDefault());
}

function write(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function updateHUD() {
  write(speed, String(Math.round(Math.abs(drive.speed) * 3.6)));
  write(gear, drive.gear);
  const gearName = { N: 'Neutral gear', D: 'Drive gear', R: 'Reverse gear' }[drive.gear];
  if (gear.getAttribute('aria-label') !== gearName) gear.setAttribute('aria-label', gearName);
  const collided = drive.collisionFade > 0;
  const status = drive.complete ? 'complete' : collided ? 'collision' : 'ready';
  if (viewport.dataset.status !== status) viewport.dataset.status = status;

  finish.hidden = !drive.complete;
  if (drive.complete) {
    write(finishDetails, scenarioKey === 'bay' ? 'You’re lined up inside the bay.' : 'You’re lined up between the parked cars.');
  }

  notice.hidden = world ? !collided : drive.complete;
  if (collided) write(notice, drive.collision);
  else if (!world) write(notice, 'Cockpit unavailable. Keep driving with the top view.');
  const feedback = drive.complete ? 'Parking complete.' : collided ? drive.collision : scenario.instruction;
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

  if (needsDraw || moving || wasComplete !== drive.complete) {
    world?.draw(drive, reverseView);
    drawMap(parkingMap, scenario, drive, reverseView, scenarioKey);
    drawCabin(cabin, reverseView, drive.steering);
    needsDraw = false;
  }
  updateHUD();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
