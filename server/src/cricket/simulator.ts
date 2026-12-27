import { demoId, ensureMatch } from "./fixture.js";
import { recordDelivery, tickMs } from "./deliveries.js";
import type { Outcome } from "./scoring.js";

// Repeated outcomes supply weights. These are synthetic exhibition games.
const outcomes: Outcome[] = [
  0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6, "bowled", "bowled",
  "wide", { noBall: 0 }, { noBall: 1 },
];

export function randomOutcome() {
  return outcomes[Math.floor(Math.random() * outcomes.length)];
}

export async function startDemo() {
  await ensureMatch(demoId);

  async function tick() {
    const started = Date.now();
    try {
      const ball = await recordDelivery(demoId, randomOutcome(), true);
      // A competing process or a recent restart can leave the tick already claimed.
      const delay = ball ? tickMs - (Date.now() - started) : 100;
      setTimeout(tick, Math.max(1, delay));
    } catch (error) {
      console.error("Demo delivery failed. Retrying.", error instanceof Error ? error.name : "unknown");
      setTimeout(tick, 250);
    }
  }

  await tick();
}
