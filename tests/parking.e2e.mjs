import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../serve.mjs';

const server = serve(0);
await once(server, 'listening');
const address = `http://127.0.0.1:${server.address().port}`;
const results = new URL('../test-results/', import.meta.url);
const file = path => fileURLToPath(new URL(path, results));
await mkdir(results, { recursive: true });

const checks = [];
const errors = [];
let browser;

async function pauseClock(page) {
  const now = new Date('2026-01-01T12:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1_000));
}

async function load(page) {
  page.on('pageerror', error => errors.push(error.message));
  await pauseClock(page);
  await page.goto(address);
  await page.clock.runFor(100);
  assert.equal(await page.locator('#world canvas').count(), 1, 'The 3D cockpit should render.');
}

const mapPixels = page => page.locator('#map').evaluate(canvas => canvas.toDataURL());
const number = async (page, selector) => Number(await page.locator(selector).textContent());
const status = page => page.locator('#viewport').getAttribute('data-status');
const time = page => page.locator('#timer').textContent();
const view = page => page.locator('#view-direction').textContent();

async function keys(page, ...commands) {
  for (const [milliseconds, down, up] of commands) {
    for (const key of up ?? []) await page.keyboard.up(key);
    for (const key of down ?? []) await page.keyboard.down(key);
    await page.clock.runFor(milliseconds);
  }
}

async function approachSpace(page, scenario) {
  assert.match(await page.locator('#objective-title').textContent(), /Drive forward/);
  await keys(page, [250, ['s']], [50, [], ['s']]);
  assert.equal(await number(page, '#speed'), 0);
  assert.equal(await time(page), '00:00.0');
  await keys(page, [800, ['w']]);
  assert.ok(await number(page, '#speed') > 0);
  assert.equal(await time(page), '00:00.0');
  await page.clock.runFor(4000);
  assert.equal(await time(page), '00:00.0', 'There should be time to survey the scene before passing the space.');
  assert.match(await page.locator('#objective-title').textContent(), /Drive forward/);
  await keys(page, [scenario === 'bay' ? 2016 : 2304], [500, ['Space'], ['w']], [48, [], ['Space']]);
  assert.doesNotMatch(await page.locator('#objective-title').textContent(), /Drive forward/);
}

async function parked(page, scenario, screenshot) {
  assert.equal(await status(page), 'complete', `${scenario} should accept the parking maneuver.`);
  assert.equal(await number(page, '#speed'), 0);
  assert.equal(await page.getByRole('heading', { name: 'Parked successfully' }).isVisible(), true);
  assert.equal(await page.locator('#objective-text').textContent(), 'Parking complete.');
  const finalTime = await time(page);
  assert.match(finalTime, /^00:0[2-5]\.[0-9]$/);
  assert.equal(await page.locator('#finish-time').textContent(), finalTime);
  await page.clock.runFor(1_500);
  assert.equal(await time(page), finalTime, 'The clock should stop when the driver parks.');
  await page.screenshot({ path: file(screenshot), fullPage: true });
  checks.push({ scenario, status: 'parked successfully', finalTime, screenshot });
}

try {
  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHANNEL && { channel: process.env.PLAYWRIGHT_CHANNEL }),
    args: ['--enable-unsafe-swiftshader'],
  });
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  await desktop.tracing.start({ screenshots: true, snapshots: true });
  const page = await desktop.newPage();
  await load(page);

  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  await page.waitForFunction(() => document.fullscreenElement === document.querySelector('main'), undefined, { polling: 50, timeout: 4000 });
  await page.clock.runFor(100);
  await page.screenshot({path: file('fullscreen.png')});
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await page.clock.runFor(100);
  checks.push({scenario: 'Fullscreen', status: 'Entered and exited native fullscreen', screenshot: 'fullscreen.png'});
  const initialMap = await mapPixels(page);
  assert.equal(await view(page), 'FRONT');
  await page.clock.runFor(1500);
  assert.equal(await time(page), '00:00.0', 'The timer should wait for movement.');
  await keys(page, [50, ['c']]);
  assert.equal(await view(page), 'REAR');
  await page.screenshot({ path: file('reverse-bay-start.png'), fullPage: true });
  await keys(page, [50, [], ['c']]);
  assert.equal(await view(page), 'FRONT');
  assert.equal(await mapPixels(page), initialMap);
  await approachSpace(page, 'bay');
  await keys(page, [450, ['s', 'c']]);
  assert.equal(await view(page), 'REAR');
  assert.notEqual(await time(page), '00:00.0');
  assert.equal(await page.locator('#gear').textContent(), 'R');
  assert.ok(await number(page, '#speed') > 0);
  assert.notEqual(await mapPixels(page), initialMap, 'The overhead view should update while reversing.');
  await keys(page, [1550, ['a']], [1300, [], ['a']], [1250, [], ['s']]);
  await parked(page, 'Reverse bay', 'reverse-bay-complete.png');
  await keys(page, [50, [], ['c']]);
  assert.equal(await view(page), 'FRONT');

  await page.getByRole('button', { name: 'Practice again' }).click();
  await page.clock.runFor(48);
  assert.equal(await status(page), 'ready');
  assert.equal(await time(page), '00:00.0');
  assert.equal(await mapPixels(page), initialMap);
  const rearButton = page.getByRole('button', { name: 'Hold for rear view' });
  await rearButton.hover();
  await page.mouse.down();
  assert.equal(await view(page), 'REAR');
  await page.mouse.up();
  assert.equal(await view(page), 'FRONT');
  await keys(page, [33, ['c']]);
  assert.equal(await view(page), 'REAR');

  await page.getByRole('button', { name: 'Street side' }).click();
  await page.clock.runFor(48);
  assert.equal(await view(page), 'FRONT');
  await keys(page, [33, [], ['c']]);
  assert.equal(await page.locator('#gear').textContent(), 'N');

  const streetMap = await mapPixels(page);
  assert.notEqual(streetMap, initialMap);
  await keys(page, [48, ['c']]);
  await page.screenshot({ path: file('street-side-start.png'), fullPage: true });
  await approachSpace(page, 'street');
  await keys(page, [1283, ['ArrowDown', 'ArrowRight']], [1150, ['ArrowLeft'], ['ArrowRight']],
    [200, [], ['ArrowLeft']], [1250, [], ['ArrowDown']]);
  await parked(page, 'Street side', 'street-side-complete.png');

  await page.keyboard.press('r');
  await keys(page, [48, [], ['c']]);
  assert.equal(await status(page), 'ready');
  assert.equal(await view(page), 'FRONT');
  assert.equal(await time(page), '00:00.0');
  assert.equal(await mapPixels(page), streetMap);
  await keys(page, [6650, ['w']], [500, ['Space'], ['w']], [48, [], ['Space']]);
  assert.equal(await time(page), '00:00.0');
  assert.match(await page.locator('#objective-title').textContent(), /Drive forward/, 'This run should stop short of passing the space.');
  await keys(page, [1300, ['s', 'd']], [1100, ['a'], ['d']], [1250, [], ['a', 's']]);
  await parked(page, 'Street side, reversing early', 'street-side-early-reverse.png');

  await page.keyboard.press('r');
  await page.clock.runFor(48);
  await approachSpace(page, 'street');
  await keys(page, [700, ['w']], [400, ['Space']]);
  assert.equal(await number(page, '#speed'), 0, 'Space should brake even if the scenario button has focus.');
  await keys(page, [50, [], ['w', 'Space']]);
  const stoppedTime = await time(page);
  await page.clock.runFor(1_000);
  assert.notEqual(await time(page), stoppedTime, 'The clock should keep running when stopped mid-maneuver.');
  checks.push({ scenario: 'Shared controls', status: 'Forward, brake, held camera, scenario switch and timer lifecycle passed' });

  await page.getByRole('button', { name: 'Reverse bay' }).click();
  await approachSpace(page, 'bay');
  await keys(page, [1000, ['s', 'a']], [2100, [], ['a']]);
  for (let attempt = 0; attempt < 10 && await status(page) !== 'collision'; attempt++) {
    await page.clock.runFor(200);
  }
  assert.equal(await status(page), 'collision');
  assert.equal(await number(page, '#speed'), 0);
  assert.match(await page.locator('#objective-text').textContent(), /Contact with a parked car/);
  await page.screenshot({ path: file('collision-stop.png'), fullPage: true });
  await keys(page, [600, ['w'], ['s']], [60, [], ['w']]);
  assert.ok(await number(page, '#speed') > 0, 'The car should be able to pull away after contact.');
  checks.push({ scenario: 'Collision', status: 'Contact stopped the vehicle and it could pull away', screenshot: 'collision-stop.png' });

  await page.keyboard.press('r');
  await page.evaluate(() => {
    const buttons = Array.from({length: 17}, () => ({pressed: false, value: 0}));
    window.pad = {id: 'E2E Bluetooth controller', mapping: 'standard', connected: true, axes: [0], buttons};
    Object.defineProperty(navigator, 'getGamepads', {value: () => [window.pad]});
    buttons[7].value = .5;
  });
  await page.clock.runFor(1500);
  assert.equal(await number(page, '#speed'), 6);
  await page.clock.runFor(12000);
  assert.match(await page.locator('#objective-title').textContent(), /Reverse into/);
  await page.evaluate(() => { pad.buttons[7].value = 0; pad.buttons[0].pressed = true; });
  await page.clock.runFor(500);
  assert.equal(await number(page, '#speed'), 0);
  await page.evaluate(() => {
    pad.buttons[0].pressed = false;
    pad.buttons[6].value = .55;
    pad.buttons[5].pressed = true;
    pad.axes[0] = -.6;
  });
  await page.clock.runFor(400);
  assert.equal(await view(page), 'REAR');
  assert.equal(await page.locator('#gear').textContent(), 'R');
  assert.equal(await page.locator('[data-drive="left"][data-held]').count(), 1);
  await page.evaluate(() => { pad.connected = false; });
  await page.clock.runFor(700);
  assert.equal(await view(page), 'FRONT');
  assert.equal(await number(page, '#speed'), 0);
  checks.push({scenario: 'Standard gamepad', status: 'Simulated analog triggers, steering, brake, rear view and disconnect passed'});
  await desktop.tracing.stop({ path: file('desktop-trace.zip') });
  await desktop.close();

  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  const mobile = await phone.newPage();
  await load(mobile);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await mobile.screenshot({ path: file('mobile-front-cockpit.png'), fullPage: true });
  await approachSpace(mobile, 'bay');
  const cdp = await phone.newCDPSession(mobile);
  const reverse = await mobile.getByRole('button', { name: 'Hold to reverse' }).boundingBox();
  const left = await mobile.getByRole('button', { name: 'Hold to steer left' }).boundingBox();
  const rear = await mobile.getByRole('button', { name: 'Hold for rear view' }).boundingBox();
  const touchPoint = ({ x, y, width, height }, id) => ({ x: x + width / 2, y: y + height / 2, id });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint(reverse, 1)] });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [touchPoint(reverse, 1), touchPoint(left, 2)],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [touchPoint(reverse, 1), touchPoint(left, 2), touchPoint(rear, 3)],
  });
  await mobile.clock.runFor(600);
  assert.equal(await view(mobile), 'REAR');
  assert.equal(await mobile.locator('[data-drive][data-held]').count(), 3);
  assert.equal(await mobile.locator('#gear').textContent(), 'R');
  assert.ok(await number(mobile, '#speed') > 0);
  await mobile.screenshot({ path: file('mobile-touch.png'), fullPage: true });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.clock.runFor(900);
  assert.equal(await view(mobile), 'FRONT');
  assert.equal(await mobile.locator('[data-drive][data-held]').count(), 0);
  assert.equal(await number(mobile, '#speed'), 0);
  checks.push({ scenario: 'Mobile', status: 'Rear view, reverse, and steering held together, then released', screenshot: 'mobile-touch.png' });
  await phone.close();

  const audio = await browser.newPage();
  audio.on('pageerror', error => errors.push(error.message));
  const recordings = new Map();
  audio.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/audio/')) recordings.set(path, response);
  });
  await audio.addInitScript(() => {
    // Measure the two looping voices and the signal routed to the browser's audio output.
    const connect = AudioNode.prototype.connect;
    const voices = [];
    AudioNode.prototype.connect = function (...args) {
      if (this instanceof AudioBufferSourceNode && args[0] instanceof GainNode) {
        voices.push({ source: this, volume: args[0] });
      }
      if (this instanceof GainNode && args[0] === this.context.destination) {
        const analyser = this.context.createAnalyser();
        connect.call(this, analyser);
        const samples = new Float32Array(analyser.fftSize);
        window.measureEngine = () => {
          analyser.getFloatTimeDomainData(samples);
          const squares = samples.reduce((sum, sample) => sum + sample ** 2, 0);
          return {
            level: Math.sqrt(squares / samples.length),
            voices: voices.map(({ source, volume }) => ({
              loop: source.loop,
              duration: source.buffer.duration,
              volume: volume.gain.value,
              rate: source.playbackRate.value,
            })),
          };
        };
      }
      return connect.apply(this, args);
    };
  });
  await audio.goto(address);
  const sound = audio.getByRole('button', { name: 'Engine sound' });
  await audio.keyboard.down('w');
  await audio.waitForFunction(() => {
    const sample = window.measureEngine?.();
    if (sample?.voices.length !== 2) return false;
    const [idle, load] = sample.voices;
    return idle.volume < .3 && load.volume > .85 && sample.level > .018;
  }, undefined, { timeout: 10_000 });
  const drivingAudio = await audio.evaluate(() => window.measureEngine());
  await audio.keyboard.up('w');
  await audio.waitForFunction(() => {
    const sample = window.measureEngine();
    const [idle, load] = sample.voices;
    return idle.volume > .94 && load.volume < .08 && sample.level > .012;
  }, undefined, { timeout: 10_000 });
  const idleAudio = await audio.evaluate(() => window.measureEngine());
  assert.ok(drivingAudio.voices[1].rate > idleAudio.voices[1].rate);
  assert.ok(drivingAudio.voices.every(voice => voice.loop && voice.duration > 3));
  for (const state of ['idle', 'load']) {
    const response = recordings.get(`/audio/engine-${state}.wav`);
    assert.ok(response?.ok());
    assert.equal((await response.allHeaders())['content-type'], 'audio/wav');
  }
  await sound.click();
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  await audio.waitForFunction(() => window.measureEngine().level < .001);
  await sound.click();
  await audio.waitForFunction(() => window.measureEngine().level > .012);
  checks.push({
    scenario: 'Engine sound',
    status: 'Recorded idle and load loops crossfaded, changed pitch with speed, and muted',
    drivingAudio,
    idleAudio,
  });

  assert.deepEqual(errors, [], 'The checked browser paths should have no script errors.');
  await writeFile(file('parking-report.json'), JSON.stringify({ browser: browser.version(), checks }, null, 2) + '\n');
  console.log('Passed both parking scenarios, timer, held rear view, engine sound, and mobile touch.');
  console.log(`Results: ${file('parking-report.json')}`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
