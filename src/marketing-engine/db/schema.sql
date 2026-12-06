CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaigns (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE marketing_events (
  event_id UUID PRIMARY KEY,
  customer_id TEXT REFERENCES customers (id),
  campaign_id TEXT NOT NULL REFERENCES campaigns (id),
  kind TEXT NOT NULL CHECK (
    kind IN (
      'impression',
      'click',
      'lead',
      'purchase',
      'refund',
      'spend'
    )
  ),
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  occurred_at TIMESTAMPTZ NOT NULL,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  schema_version SMALLINT NOT NULL CHECK (schema_version IN (1, 2)),
  CHECK (
    (
      kind IN ('purchase', 'refund', 'spend')
      AND amount_cents > 0
    )
    OR (
      kind IN ('impression', 'click', 'lead')
      AND amount_cents = 0
    )
  ),
  CHECK (
    kind NOT IN ('lead', 'purchase', 'refund')
    OR customer_id IS NOT NULL
  )
);

CREATE INDEX events_campaign_time_idx ON marketing_events (campaign_id, occurred_at DESC, event_id DESC);

CREATE INDEX events_customer_time_idx ON marketing_events (customer_id, occurred_at DESC);

CREATE INDEX events_occurred_idx ON marketing_events (occurred_at);

INSERT INTO
  campaigns (id, channel, name)
VALUES
  ('google-1', 'google', 'Search Acquisition'),
  ('meta-1', 'meta', 'Social Acquisition'),
  ('email-1', 'email', 'Customer Retention');

INSERT INTO
  customers (id)
SELECT
  'customer-' || n
FROM
  generate_series(1, 10000) AS n;
