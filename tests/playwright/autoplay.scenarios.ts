export type AutoplayScenario = {
  /** Unique identifier used for filtering and filenames */
  name: string;
  /** Human friendly description shown in Playwright reports */
  description: string;
  /** Autoplay skill level (1:LOW, 2:MEDIUM, 3:HIGH, 4:PERFECT) */
  autoplayLevel: 1 | 2 | 3 | 4;
  /** Number of completed games to capture before finishing */
  gamesToPlay: number;
  /** Optional simulation speed multiplier. Defaults to realtime (1x). */
  simulationSpeed?: number;
  /** Extra time in milliseconds to keep recording after the target run finishes. */
  settleMs?: number;
  /** Custom output filename for the captured video. */
  videoFile?: string;
  /** Optional hard stop per run. Forces game over if the run exceeds this duration. */
  maxRunTimeMs?: number;
};

export const autoplayScenarios: AutoplayScenario[] = [
  {
    name: "low-one-game",
    description: "Play one game with LOW skill autoplay",
    autoplayLevel: 1,
    gamesToPlay: 1,
    simulationSpeed: 100,
    settleMs: 2000,
    maxRunTimeMs: 5000,
    videoFile: "autoplay-low-one-game.webm",
  },
  {
    name: "high-two-games",
    description: "Play two complete games using HIGH skill autoplay",
    autoplayLevel: 3,
    gamesToPlay: 2,
    simulationSpeed: 50,
    settleMs: 4000,
    maxRunTimeMs: 15000,
    videoFile: "autoplay-high-two-games.webm",
  },
];
