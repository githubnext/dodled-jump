# 👾 DoDLed Jump

👯 A vibe coding experiment with GitHub Copilot agent mode in VS Code by [@terkelg](https://github.com/terkelg) and [@colebemis](https://github.com/terkelg)

**[gh.io/dodled-jump](https://gh.io/dodled-jump)**


## License

[8 Bit Game Invencibility Loop.wav](https://freesound.org/people/Mrthenoronha/sounds/653527/) by [Mrthenoronha](https://freesound.org/people/Mrthenoronha/) | License: [Attribution NonCommercial 4.0](https://creativecommons.org/licenses/by-nc/4.0/)

## Autoplay Recording

- Install Playwright browsers once with `npx playwright install --with-deps` (use `--with-deps` in CI).
- Record all scripted scenarios locally via `npm run record:scenarios`.
- Videos are written to `recordings/playwright/` (override with `DODLED_RECORDINGS_DIR=...`).
- Force turbo speed per run by setting `DODLED_SIMULATION_SPEED=50` (or `100`, clamped to 120). Defaults come from each scenario entry.
- Limit runs to a single scenario using `DODLED_SCENARIO=high-two-games npm run record:scenarios`.
- The game exposes `window.dodled` for automation (autoplay level control, run counters, etc.).
- Chromium's built-in recording currently omits audio; capturing sound requires a custom MediaRecorder pipeline.
