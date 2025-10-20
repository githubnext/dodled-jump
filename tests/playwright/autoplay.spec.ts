/// <reference types="node" />

import path from "node:path";
import fs from "node:fs/promises";
import { test } from "@playwright/test";

import { autoplayScenarios, type AutoplayScenario } from "./autoplay.scenarios";

type AutomationState = {
  nextRunId: number;
  activeRunId: number | null;
  completedRuns: number;
  lastFinalScore: number;
  scoreResetCount: number;
};

const recordingsRoot = process.env.DODLED_RECORDINGS_DIR ?? "recordings/playwright";
const scenarioFilter = process.env.DODLED_SCENARIO;
const simulationSpeedEnv = process.env.DODLED_SIMULATION_SPEED;
const simulationSpeedOverride =
  simulationSpeedEnv !== undefined ? Number(simulationSpeedEnv) : undefined;

if (simulationSpeedEnv && Number.isNaN(simulationSpeedOverride)) {
  console.warn(
    `Ignoring invalid DODLED_SIMULATION_SPEED value "${simulationSpeedEnv}"`
  );
}

function selectScenarios(all: AutoplayScenario[]): AutoplayScenario[] {
  if (!scenarioFilter) {
    return all;
  }

  const filtered = all.filter((scenario) => scenario.name === scenarioFilter);
  if (filtered.length === 0) {
    console.warn(
      `No autoplay scenarios matched filter "${scenarioFilter}". Nothing will be recorded.`
    );
  }
  return filtered;
}

for (const scenario of selectScenarios(autoplayScenarios)) {
  test.describe(`Autoplay scenario: ${scenario.name}`, () => {
    test(scenario.description, async ({ page }, testInfo) => {
      test.setTimeout(180_000);

      if (process.env.DEBUG) {
        page.on("console", (msg) =>
          console.log(`[page:${msg.type()}] ${msg.text()}`)
        );
      }

      await page.goto("/");

      await page.waitForFunction(() => Boolean((window as any).dodled), undefined, {
        timeout: 30_000,
      });

      await page.evaluate(() => (window as any).dodled.resetRunTracking());

      await page.evaluate(
        ({ level }) => (window as any).dodled.setAutoplayLevel(level),
        { level: scenario.autoplayLevel }
      );

      const desiredSpeed =
        simulationSpeedOverride ?? scenario.simulationSpeed ?? 1;

      await page.evaluate(
        ({ speed }) => (window as any).dodled.setSimulationSpeed(speed),
        { speed: desiredSpeed }
      );

      const ensureRunActive = async () => {
        await page.waitForFunction(() => {
          const bridge = (window as any).dodled;
          if (!bridge) return false;
          const state: AutomationState = bridge.getAutomationState();
          return state.activeRunId !== null;
        });
      };

      await page.evaluate(() => (window as any).dodled.startGame());
      await ensureRunActive();

      let lastState: AutomationState | null = null;
      for (let target = 1; target <= scenario.gamesToPlay; target++) {
        const startTime = Date.now();
        while (true) {
          lastState = (await page.evaluate(
            () => (window as any).dodled.getAutomationState()
          )) as AutomationState;

          if (lastState.completedRuns >= target) {
            if (process.env.DEBUG) {
              console.log(
                `[autoplay] target ${target} reached with state`,
                lastState
              );
            }
            break;
          }

          const elapsed = Date.now() - startTime;
          if (scenario.maxRunTimeMs && elapsed > scenario.maxRunTimeMs) {
            if (process.env.DEBUG) {
              console.log(
                `[autoplay] forcing game over after ${elapsed}ms, current state`,
                lastState
              );
            }
            await page.evaluate(() => (window as any).dodled.forceGameOver());
            await page.waitForTimeout(100);
            continue;
          }

          await page.waitForTimeout(100);
        }

        const isFinalRun = target === scenario.gamesToPlay;
        await page.evaluate(
          ({ disable }) => {
            const bridge = (window as any).dodled;
            if (disable) {
              bridge.disableAutoplay();
            }
            bridge.forceGameOver();
          },
          { disable: isFinalRun }
        );

        if (!isFinalRun) {
          await page.evaluate(() => (window as any).dodled.startGame());
          await ensureRunActive();
        }
      }

      if (!lastState) {
        throw new Error("Autoplay runs did not complete before timeout");
      }

      const settleMs = scenario.settleMs ?? 3000;
      if (settleMs > 0) {
        await page.waitForTimeout(settleMs);
        if (process.env.DEBUG) {
          console.log(`[autoplay] settle wait (${settleMs}ms) finished`);
        }
      }

      await page.close();

      const video = await page.video();
      if (process.env.DEBUG) {
        console.log(`[autoplay] page.video() ->`, Boolean(video));
      }
      if (video) {
        const outputDir = path.resolve(recordingsRoot);
        await fs.mkdir(outputDir, { recursive: true });
        const fileName = scenario.videoFile ?? `${scenario.name}.webm`;
        const finalPath = path.join(outputDir, fileName);
        if (process.env.DEBUG) {
          console.log(`[autoplay] saving video to ${finalPath}`);
        }
        await video.saveAs(finalPath);
        if (process.env.DEBUG) {
          console.log(`[autoplay] video saved, deleting from context`);
        }
        await video.delete();
        if (process.env.DEBUG) {
          console.log(`[autoplay] video deleted after save`);
        }
        testInfo.attachments.push({
          name: "autoplay-video",
          contentType: "video/webm",
          path: finalPath,
        });
      }

      const stateJson = JSON.stringify(lastState, null, 2);
      if (process.env.DEBUG) {
        console.log(`[autoplay] final state ${stateJson}`);
      }

      testInfo.attachments.push({
        name: "run-summary",
        contentType: "application/json",
        body: Buffer.from(stateJson),
      });
      if (process.env.DEBUG) {
        console.log(`[autoplay] test for scenario "${scenario.name}" completed`);
      }
    });
  });
}
