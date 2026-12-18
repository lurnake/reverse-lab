# Reverse Lab

A browser parking simulator with a stylized Polaris RZR cab, front and rear cockpit views, and a live overhead map. Choose **Reverse bay** to back into a marked lot space or **Street side** to parallel park between two cars.

| Action | Key |
| --- | --- |
| Move forward | W or Up |
| Reverse | S or Down |
| Steer | A / D or Left / Right |
| Brake | Space |
| Look back | Hold C |
| Reset the scenario | R |

The on-screen pedals, steering, and rear-view button work with touch. Hold a pedal and a steering control together to turn while moving. Release C or the rear-view button to look forward again.

Each run starts at the entrance, with a 23 m approach for the bay or 24 m for the street. Drive forward to see the surrounding cars and pass the marked space. The parking timer starts as you pass the space or begin reversing beside it, stops when you park successfully, and clears on reset or scenario change. Engine audio crossfades between recordings of a quad idling and driving as you change speed or apply throttle. The recordings are bundled for offline play. Sound starts on your first driving input and can be muted with the Sound button. [Recording credits](dist/audio/CREDITS.txt)

The fullscreen button beside Reset expands the cockpit while keeping touch controls visible. Pair a standard Bluetooth controller with your device and press a controller button. The left stick steers, RT/R2 drives forward, LT/L2 reverses, the bottom face button brakes, and the right bumper looks back. Controls shows the connected controller.

## Run locally

Run `npm run dev` from this directory and open the address it prints. The simulator is served from `dist/` and requires WebGL2 for the cockpit view.

## Repeat the browser check

```sh
npm ci
npx playwright install chromium
npm run test:e2e
```

The browser run drives both parking scenarios and checks the timer, momentary rear view, engine audio, braking, reset, collision recovery, and simultaneous touch controls. It writes a JSON report, screenshots, and a Playwright trace to `test-results/`. Open the desktop trace with `npx playwright show-trace test-results/desktop-trace.zip`.
