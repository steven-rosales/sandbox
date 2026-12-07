import { pool } from "./db.js";
import type { MarketingEvent } from "./contracts.js";

export type IngestResult = "inserted" | "duplicate" | "conflict";

export async function ingestEvent(
  event: MarketingEvent,
): Promise<IngestResult> {
  const values = [
    event.event_id,
    event.customer_id,
    event.campaign_id,
    event.kind,
    event.amount_cents,
    event.occurred_at,
    event.schema_version,
  ];

  const result = await pool.query(
    `INSERT INTO marketing_events (
      event_id, customer_id, campaign_id,
      kind, amount_cents, occurred_at, schema_version
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (event_id) DO NOTHING
    RETURNING event_id`,
    values,
  );

  if (result.rowCount === 1) return "inserted";

  // Distinguish a legitimate retry from ID reuse with a different business payload.
  const existing = await pool.query(
    `SELECT event_id
    FROM marketing_events
    WHERE event_id = $1
      AND customer_id IS NOT DISTINCT FROM $2
      AND campaign_id = $3
      AND kind = $4
      AND amount_cents = $5
      AND occurred_at = $6`,
    values.slice(0, 6),
  );

  return existing.rowCount === 1 ? "duplicate" : "conflict";
}

export async function getCampaignEvents(campaignId: string) {
  const result = await pool.query(
    `SELECT *
    FROM marketing_events
    WHERE campaign_id = $1
    ORDER BY occurred_at DESC, event_id DESC
    LIMIT 100`,
    [campaignId],
  );

  return result.rows;
}

export async function getEvent(eventId: string) {
  const result = await pool.query(
    `SELECT * FROM marketing_events
    WHERE event_id = $1`,
    [eventId],
  );

  return result.rows[0] ?? null;
}
