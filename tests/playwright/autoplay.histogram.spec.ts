import path from "node:path";
import fs from "node:fs/promises";
import { test } from "@playwright/test";

const RUNS_PER_LEVEL = 50;
const SIMULATION_SPEED = 100;
const LEVELS: Array<{ level: 1 | 2 | 3; label: string }> = [
  { level: 1, label: "Low" },
  { level: 2, label: "Medium" },
  { level: 3, label: "High" },
];
const MAX_RUN_TIME_MS = 5_000;
const POLL_INTERVAL_MS = 50;
const BIN_SIZE = 5;

type HistogramEntry = {
  score: number;
  count: number;
};

type LevelSummary = {
  level: number;
  label: string;
  scores: number[];
  histogram: HistogramEntry[];
  average: number;
  min: number;
  max: number;
};

test("Autoplay histograms for levels 1-3", async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  await page.goto("/");
  await page.waitForFunction(() => Boolean((window as any).dodled), undefined, {
    timeout: 30_000,
  });

  const ensureRunActive = async () => {
    await page.waitForFunction(() => {
      const bridge = (window as any).dodled;
      if (!bridge) return false;
      const state = bridge.getAutomationState();
      return state.activeRunId !== null;
    });
  };

  const summaries: LevelSummary[] = [];

  for (const { level, label } of LEVELS) {
    await page.evaluate(() => {
      const bridge = (window as any).dodled;
      bridge.disableAutoplay();
      bridge.forceGameOver();
      bridge.resetRunTracking();
    });

    await page.evaluate(
      ({ level, speed }) => {
        const bridge = (window as any).dodled;
        bridge.resetRunTracking();
        bridge.setAutoplayLevel(level);
        bridge.setSimulationSpeed(speed);
        bridge.startGame();
      },
      { level, speed: SIMULATION_SPEED }
    );

    await ensureRunActive();

    const scores: number[] = [];
    let previousResetCount = 0;

    for (let run = 1; run <= RUNS_PER_LEVEL; run++) {
      const targetReset = previousResetCount + 1;
      const startTime = Date.now();

      while (true) {
        const state = (await page.evaluate(() =>
          (window as any).dodled.getAutomationState()
        )) as {
          nextRunId: number;
          activeRunId: number | null;
          completedRuns: number;
          lastFinalScore: number;
          scoreResetCount: number;
        };

        if (state.scoreResetCount >= targetReset) {
          scores.push(state.lastFinalScore);
          previousResetCount = state.scoreResetCount;
          if (process.env.DEBUG) {
            console.log(
              `[hist] level ${level} run ${run} finished with score ${state.lastFinalScore} (resets=${state.scoreResetCount})`
            );
          }
          break;
        }

        if (Date.now() - startTime > MAX_RUN_TIME_MS) {
          if (process.env.DEBUG) {
            console.log(
              `[hist] forcing game over level ${level} run ${run} after ${
                Date.now() - startTime
              }ms`
            );
          }
          await page.evaluate(() => (window as any).dodled.forceGameOver());
        }

        await page.waitForTimeout(POLL_INTERVAL_MS);
      }
    }

    await page.evaluate(() => {
      const bridge = (window as any).dodled;
      bridge.disableAutoplay();
      bridge.forceGameOver();
      bridge.resetRunTracking();
    });

    const histogramMap = new Map<number, number>();
    for (const score of scores) {
      const binStart = Math.floor(score / BIN_SIZE) * BIN_SIZE;
      histogramMap.set(binStart, (histogramMap.get(binStart) ?? 0) + 1);
    }

    const histogram = Array.from(histogramMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([score, count]) => ({ score, count }));

    const total = scores.reduce((sum, score) => sum + score, 0);
    const average = scores.length > 0 ? total / scores.length : 0;
    const min = scores.length > 0 ? Math.min(...scores) : 0;
    const max = scores.length > 0 ? Math.max(...scores) : 0;

    summaries.push({ level, label, scores, histogram, average, min, max });
  }

  const histogramLines: string[] = [];
  histogramLines.push(
    `Autoplay histograms (runs per level: ${RUNS_PER_LEVEL}, simulation speed: x${SIMULATION_SPEED})`
  );
  histogramLines.push("");

  for (const summary of summaries) {
    histogramLines.push(`${summary.label} skill`);
    histogramLines.push(
      `  Runs: ${summary.scores.length}, Avg: ${summary.average.toFixed(
        2
      )}, Min: ${summary.min}, Max: ${summary.max}`
    );
    for (const entry of summary.histogram) {
      const rangeStart = entry.score;
      const rangeEnd = entry.score + BIN_SIZE - 1;
      const stars = "■".repeat(entry.count);
      histogramLines.push(
        `    ${rangeStart
          .toString()
          .padStart(2, " ")}-${rangeEnd
          .toString()
          .padStart(2, " ")}: ${stars}`
      );
    }
    histogramLines.push("");
  }

  const histogramText = histogramLines.join("\n");
  console.log(histogramText);

  testInfo.attachments.push({
    name: "autoplay-histograms",
    contentType: "text/plain",
    body: Buffer.from(histogramText, "utf-8"),
  });

  try {
    const allBins = Array.from(
      new Set(
        summaries.flatMap((summary) =>
          summary.histogram.map((entry) => entry.score)
        )
      )
    ).sort((a, b) => a - b);

    const labelTexts = allBins.map(
      (binStart) => `${binStart}-${binStart + BIN_SIZE - 1}`
    );

    const datasets = summaries.map((summary, index) => {
      const colorPalette = [
        { border: "rgba(80, 227, 194, 1)", fill: "rgba(80, 227, 194, 0.25)" },
        { border: "rgba(120, 115, 245, 1)", fill: "rgba(120, 115, 245, 0.25)" },
        { border: "rgba(255, 185, 87, 1)", fill: "rgba(255, 185, 87, 0.25)" },
      ];

      const palette = colorPalette[index % colorPalette.length];
      const countsByScore = new Map(
        summary.histogram.map((entry) => [entry.score, entry.count])
      );

      return {
        type: "bar",
        label: summary.label,
        data: allBins.map((binStart) => countsByScore.get(binStart) ?? 0),
        borderColor: palette.border,
        backgroundColor: palette.fill,
        borderWidth: 1.2,
        barPercentage: 0.6,
        categoryPercentage: 0.7,
      };
    });

    const chartConfig = {
      type: "bar",
      data: {
        labels: labelTexts,
        datasets,
      },
      options: {
        responsive: false,
        plugins: {
          title: {
            display: true,
            text: "Autoplay Score Distribution (50 runs @ x100)",
            color: "#e0ffe6",
            font: { size: 20, weight: "600" },
          },
          legend: {
            labels: { color: "#e0ffe6" },
          },
        },
        scales: {
          x: {
            title: { display: true, text: "Score", color: "#e0ffe6" },
            ticks: { color: "#c8f5d6" },
            grid: { color: "rgba(255,255,255,0.1)" },
            stacked: false,
          },
          y: {
            beginAtZero: true,
            title: { display: true, text: "Count", color: "#e0ffe6" },
            ticks: { color: "#c8f5d6", precision: 0 },
            grid: { color: "rgba(255,255,255,0.1)" },
            stacked: false,
          },
        },
      },
    };

    const quickChartRequest = {
      width: 900,
      height: 520,
      devicePixelRatio: 2,
      backgroundColor: "#0b1725",
      format: "png",
      chart: chartConfig,
    };

    const response = await fetch("https://quickchart.io/chart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(quickChartRequest),
    });

    if (!response.ok) {
      throw new Error(
        `QuickChart request failed: ${response.status} ${response.statusText}`
      );
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const outputDir = path.resolve("recordings", "playwright");
    await fs.mkdir(outputDir, { recursive: true });
    const chartPath = path.join(outputDir, "autoplay-histogram.png");
    await fs.writeFile(chartPath, buffer);

    testInfo.attachments.push({
      name: "autoplay-histogram",
      contentType: "image/png",
      path: chartPath,
    });
  } catch (error) {
    console.warn("Failed to generate histogram chart:", error);
  }
});
