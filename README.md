# Reverse Lab

A browser parking simulator with a stylized Polaris RZR cab, front and rear cockpit views, and a live overhead map. Choose **Reverse bay** to back into a marked lot space or **Street side** to parallel park between two cars.

| Action | Key |
| --- | --- |
| Move forward | W or Up |
| Reverse | S or Down |
| Steer | A / D or Left / Right |
| Brake | Space |
| Switch cockpit view | C |
| Reset the scenario | R |

The on-screen driving controls also work with touch. Hold a pedal and a steering control together to turn while moving. Parking is complete when you reverse into the marked area, align the vehicle, and stop.

## Run locally

Run `npm run dev` from this directory and open the address it prints. The simulator is served from `dist/` and requires WebGL2 for the cockpit view.

## Repeat the browser check

```sh
npm ci
npx playwright install chromium
npm run test:e2e
```

The browser run drives both parking scenarios and checks the camera toggle, braking, reset, collision recovery, and simultaneous touch controls. It writes a JSON report, screenshots, and a Playwright trace to `test-results/`. Open the desktop trace with `npx playwright show-trace test-results/desktop-trace.zip`.
