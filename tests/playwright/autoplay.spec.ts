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
        const waitPromise = page.waitForFunction(
          ({ runTarget }) => {
            const bridge = (window as any).dodled;
            if (!bridge) return undefined;
            const state = bridge.getAutomationState();
            return state.completedRuns >= runTarget ? state : undefined;
          },
          { runTarget: target }
        ).then((handle) => handle.jsonValue());

        let timeoutHandle: NodeJS.Timeout | undefined;
        if (scenario.maxRunTimeMs) {
          timeoutHandle = setTimeout(() => {
            page
              .evaluate(() => (window as any).dodled.forceGameOver())
              .catch((error) =>
                console.warn("[dodled] forceGameOver timer error", error)
              );
          }, scenario.maxRunTimeMs);
        }

        lastState = (await waitPromise) as AutomationState;

        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }

        if (target < scenario.gamesToPlay) {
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
      }

      const video = await page.video();
      if (video) {
        const outputDir = path.resolve(recordingsRoot);
        await fs.mkdir(outputDir, { recursive: true });
        const fileName = scenario.videoFile ?? `${scenario.name}.webm`;
        const finalPath = path.join(outputDir, fileName);
        await video.saveAs(finalPath);
        await video.delete();
        testInfo.attachments.push({
          name: "autoplay-video",
          contentType: "video/webm",
          path: finalPath,
        });
      }

      const stateJson = JSON.stringify(lastState, null, 2);

      testInfo.attachments.push({
        name: "run-summary",
        contentType: "application/json",
        body: Buffer.from(stateJson),
      });
    });
  });
}
