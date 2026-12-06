import { z } from "zod";

const kind = z.enum([
  "impression",
  "click",
  "lead",
  "purchase",
  "refund",
  "spend",
]);

const cents = z.number().int().min(0).max(1_000_000_000);

const base = z.object({
  event_id: z.uuid(),
  customer_id: z.string().min(1).max(100).nullable(),
  campaign_id: z.string().min(1).max(100),
  kind,
  occurred_at: z.iso.datetime({
    offset: true,
    precision: 3,
  }),
});

const v1 = base.extend({
  version: z.literal(1),
  amount_cents: cents,
});

const v2 = base.extend({
  version: z.literal(2),
  money: z.object({
    currency: z.literal("USD"),
    cents,
  }),
});

export const EventSchema = z
  .discriminatedUnion("version", [v1, v2])
  .transform((event) => {
    const { event_id, customer_id, campaign_id, kind, occurred_at, version } =
      event;

    return {
      event_id: event_id.toLowerCase(),
      customer_id,
      campaign_id,
      kind,
      occurred_at: new Date(occurred_at).toISOString(),
      amount_cents: version === 1 ? event.amount_cents : event.money.cents,
      schema_version: version,
    };
  })
  .refine((e) => {
    const monetary = ["purchase", "refund", "spend"].includes(e.kind);

    return monetary ? e.amount_cents > 0 : e.amount_cents === 0;
  }, "Invalid monetary amount for event type")
  .refine((e) => {
    const requiresCustomer = ["lead", "purchase", "refund"].includes(e.kind);

    return !requiresCustomer || e.customer_id !== null;
  }, "Customer required");

export type MarketingEvent = z.output<typeof EventSchema>;
