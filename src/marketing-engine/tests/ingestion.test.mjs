import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const URL = "http://localhost:3000";

function createEvent() {
  return {
    version: 1,
    event_id: randomUUID(),
    customer_id: "customer-1",
    campaign_id: "google-1",
    kind: "purchase",
    amount_cents: 7000,
    occurred_at: new Date().toISOString(),
  };
}

async function post(event) {
  return fetch(`${URL}/events`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(event),
  });
}

test("database is healthy", async () => {
  const response = await fetch(`${URL}/healthz`);
  assert.equal(response.status, 200);
});

test("insert and retrieve an event", async () => {
  const event = createEvent();

  const response = await post(event);
  assert.equal(response.status, 201);

  const stored = await fetch(`${URL}/events/${event.event_id}`).then((r) =>
    r.json(),
  );

  assert.equal(stored.amount_cents, 7000);
});

test("concurrent retries are idempotent", async () => {
  const event = createEvent();

  const responses = await Promise.all(
    Array.from({ length: 10 }, () => post(event)),
  );

  const statuses = responses.map((r) => r.status);

  assert.equal(statuses.filter((s) => s === 201).length, 1);

  assert.equal(statuses.filter((s) => s === 200).length, 9);
});

test("conflicting duplicate is rejected", async () => {
  const event = createEvent();

  assert.equal((await post(event)).status, 201);

  const response = await post({
    ...event,
    amount_cents: 8000,
  });

  assert.equal(response.status, 409);
});

test("V1 and V2 are semantically compatible", async () => {
  const event = createEvent();

  assert.equal((await post(event)).status, 201);

  const { amount_cents, ...rest } = event;

  const response = await post({
    ...rest,
    version: 2,
    money: {
      currency: "USD",
      cents: amount_cents,
    },
  });

  assert.equal(response.status, 200);
});

test("negative monetary amounts are rejected", async () => {
  const response = await post({
    ...createEvent(),
    amount_cents: -1,
  });

  assert.equal(response.status, 400);
});

test("unknown campaign is rejected", async () => {
  const response = await post({
    ...createEvent(),
    campaign_id: "unknown",
  });

  assert.equal(response.status, 422);
});
