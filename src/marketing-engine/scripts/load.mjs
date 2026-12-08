import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";

const URL = "http://localhost:3000/events";
const RATE = Number(process.env.RATE ?? 100);
const SECONDS = Number(process.env.SECONDS ?? 60);
const CONCURRENCY = 20;

const latencies = [];
let failures = 0;
let sent = 0;

async function send() {
  const start = performance.now();

  try {
    const response = await fetch(URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(5_000),
      body: JSON.stringify({
        version: 1,
        event_id: randomUUID(),
        campaign_id: "google-1",
        customer_id: "customer-1",
        kind: "click",
        amount_cents: 0,
        occurred_at: new Date().toISOString(),
      }),
    });

    const body = await response.text();

    if (response.status !== 201) {
      failures++;
      console.error(response.status, body);
    }
  } catch {
    failures++;
  } finally {
    latencies.push(performance.now() - start);
  }
}

const started = performance.now();
const pending = new Set();

for (let i = 0; i < RATE * SECONDS; i++) {
  const scheduled = started + (i * 1000) / RATE;
  await sleep(Math.max(0, scheduled - performance.now()));

  if (pending.size >= CONCURRENCY) {
    await Promise.race(pending);
  }

  const task = send().finally(() => {
    pending.delete(task);
  });

  pending.add(task);
  sent++;
}

await Promise.all(pending);

const elapsed = (performance.now() - started) / 1000;

latencies.sort((a, b) => a - b);

const percentile = (p) => latencies[Math.ceil(p * latencies.length) - 1];

console.log({
  requests: sent,
  failures,
  successful_rps: (sent - failures) / elapsed,
  p50_ms: percentile(0.5),
  p95_ms: percentile(0.95),
  p99_ms: percentile(0.99),
  max_ms: latencies.at(-1),
});
