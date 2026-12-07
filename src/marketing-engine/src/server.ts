import express, { type ErrorRequestHandler } from "express";
import { performance } from "node:perf_hooks";
import { z } from "zod";

import { pool } from "./db.js";
import { EventSchema } from "./contracts.js";
import { ingestEvent, getEvent, getCampaignEvents } from "./events.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

// Structured request observability
app.use((req, res, next) => {
  const start = performance.now();

  res.on("finish", () => {
    console.log(
      JSON.stringify({
        method: req.method,
        route: req.route?.path ?? "unmatched",
        status: res.statusCode,
        duration_ms: performance.now() - start,
      }),
    );
  });

  next();
});

app.get("/healthz", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "healthy" });
  } catch {
    res.status(503).json({ status: "unhealthy" });
  }
});

app.post("/events", async (req, res) => {
  const parsed = EventSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "invalid_event",
      details: parsed.error?.issues,
    });
    return;
  }

  const result = await ingestEvent(parsed.data);

  const status = {
    inserted: 201,
    duplicate: 200,
    conflict: 409,
  }[result];

  res.status(status).json({ status: result });
});

app.get("/events/:id", async (req, res) => {
  const parsed = z.uuid().safeParse(req.params.id);

  if (!parsed.success) {
    res.status(400).json({ error: "invalid_id" });
    return;
  }

  const event = await getEvent(parsed.data);

  if (!event) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  res.json(event);
});

app.get("/campaigns/:id/events", async (req, res) => {
  res.json(await getCampaignEvents(req.params.id));
});

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error.code === "23503") {
    res.status(422).json({
      error: "unknown_customer_or_campaign",
    });
    return;
  }

  if (error.status === 400 || error.status === 413) {
    res.status(error.status).json({
      error: "invalid_request",
    });
    return;
  }

  console.error(error);
  res.status(500).json({ error: "internal_error" });
};

app.use(handleError);

const server = app.listen(Number(process.env.PORT ?? 5500), "127.0.0.1", () =>
  console.log("Marketing engine listening"),
);

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
