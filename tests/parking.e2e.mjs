import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../serve.mjs';

const server = serve(0);
await once(server, 'listening');
const address = `http://127.0.0.1:${server.address().port}`;
const results = new URL('../test-results/', import.meta.url);
const file = path => new URL(path, results).pathname;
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

async function keys(page, ...commands) {
  for (const [milliseconds, down, up] of commands) {
    for (const key of up ?? []) await page.keyboard.up(key);
    for (const key of down ?? []) await page.keyboard.down(key);
    await page.clock.runFor(milliseconds);
  }
}

async function parked(page, scenario, screenshot) {
  assert.equal(await status(page), 'complete', `${scenario} should accept the parking maneuver.`);
  assert.equal(await number(page, '#speed'), 0);
  assert.equal(await page.getByRole('heading', { name: 'Parked successfully' }).isVisible(), true);
  assert.equal(await page.locator('#objective-text').textContent(), 'Parking complete.');
  await page.screenshot({ path: file(screenshot), fullPage: true });
  checks.push({ scenario, status: 'parked successfully', screenshot });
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

  const initialMap = await mapPixels(page);
  await page.screenshot({ path: file('reverse-bay-start.png'), fullPage: true });
  await keys(page, [833, ['s']]);
  assert.equal(await page.locator('#gear').textContent(), 'R');
  assert.ok(await number(page, '#speed') > 0);
  assert.notEqual(await mapPixels(page), initialMap, 'The overhead view should update while reversing.');
  await keys(page, [1267, ['a']], [1025, [], ['a']], [1250, [], ['s']]);
  await parked(page, 'Reverse bay', 'reverse-bay-complete.png');

  await page.getByRole('button', { name: 'Practice again' }).click();
  await page.clock.runFor(48);
  assert.equal(await status(page), 'ready');
  assert.equal(await mapPixels(page), initialMap);
  await page.getByRole('button', { name: 'Switch to front view' }).click();
  assert.equal(await page.locator('#view-direction').textContent(), 'FRONT');

  await page.getByRole('button', { name: 'Street side' }).click();
  await page.clock.runFor(48);
  assert.equal(await page.locator('#view-direction').textContent(), 'REAR');
  assert.equal(await page.locator('#gear').textContent(), 'N');
  assert.match(await page.locator('#objective-title').textContent(), /Parallel park/);
  const streetMap = await mapPixels(page);
  assert.notEqual(streetMap, initialMap);
  await page.screenshot({ path: file('street-side-start.png'), fullPage: true });
  await keys(page, [1283, ['ArrowDown', 'ArrowRight']], [1150, ['ArrowLeft'], ['ArrowRight']],
    [200, [], ['ArrowLeft']], [1250, [], ['ArrowDown']]);
  await parked(page, 'Street side', 'street-side-complete.png');

  await page.keyboard.press('r');
  await page.clock.runFor(48);
  assert.equal(await status(page), 'ready');
  assert.equal(await mapPixels(page), streetMap);
  await keys(page, [700, ['w']], [400, ['Space']]);
  assert.equal(await number(page, '#speed'), 0, 'Space should brake even if the scenario button has focus.');
  await keys(page, [50, [], ['w', 'Space']]);
  checks.push({ scenario: 'Shared controls', status: 'Forward, brake, camera toggle, scenario switch and reset passed' });

  await page.getByRole('button', { name: 'Reverse bay' }).click();
  await keys(page, [5_000, ['s']]);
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

  await desktop.tracing.stop({ path: file('desktop-trace.zip') });
  await desktop.close();

  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  const mobile = await phone.newPage();
  await load(mobile);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  const cdp = await phone.newCDPSession(mobile);
  const reverse = await mobile.getByRole('button', { name: 'Hold to reverse' }).boundingBox();
  const left = await mobile.getByRole('button', { name: 'Hold to steer left' }).boundingBox();
  const touchPoint = ({ x, y, width, height }, id) => ({ x: x + width / 2, y: y + height / 2, id });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint(reverse, 1)] });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [touchPoint(reverse, 1), touchPoint(left, 2)],
  });
  await mobile.clock.runFor(600);
  assert.equal(await mobile.locator('[data-drive][data-held]').count(), 2);
  assert.equal(await mobile.locator('#gear').textContent(), 'R');
  assert.ok(await number(mobile, '#speed') > 0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.clock.runFor(900);
  assert.equal(await mobile.locator('[data-drive][data-held]').count(), 0);
  assert.equal(await number(mobile, '#speed'), 0);
  await mobile.screenshot({ path: file('mobile-touch.png'), fullPage: true });
  checks.push({ scenario: 'Mobile', status: 'Two simultaneous touch controls and responsive layout passed', screenshot: 'mobile-touch.png' });

  assert.deepEqual(errors, [], 'The checked browser paths should have no script errors.');
  await writeFile(file('parking-report.json'), JSON.stringify({ browser: browser.version(), checks }, null, 2) + '\n');
  console.log('Passed both parking scenarios, collision recovery, keyboard controls, and mobile touch.');
  console.log(`Results: ${file('parking-report.json')}`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
