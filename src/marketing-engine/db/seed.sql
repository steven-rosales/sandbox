WITH
  generated AS MATERIALIZED (
    SELECT
      gen_random_uuid() AS event_id,
      random() AS probability,
      1 + floor(random() * 10000)::INT AS customer,
      1 + floor(random() * 3)::INT AS campaign,
      now() - random() * INTERVAL '90 days' AS occurred_at
    FROM
      generate_series(1, 1000000)
  ),
  classified AS (
    SELECT
      *,
      CASE
        WHEN probability < 0.70 THEN 'impression'
        WHEN probability < 0.85 THEN 'click'
        WHEN probability < 0.90 THEN 'lead'
        WHEN probability < 0.95 THEN 'spend'
        WHEN probability < 0.995 THEN 'purchase'
        ELSE 'refund'
      END AS kind
    FROM
      generated
  )
INSERT INTO
  marketing_events (
    event_id,
    customer_id,
    campaign_id,
    kind,
    amount_cents,
    occurred_at,
    schema_version
  )
SELECT
  event_id,
  CASE
    WHEN kind = 'spend' THEN NULL
    ELSE 'customer-' || customer
  END,
  (ARRAY['google-1', 'meta-1', 'email-1']) [campaign],
  kind,
  CASE
    WHEN kind = 'purchase' THEN 7000
    WHEN kind = 'refund' THEN 3500
    WHEN kind = 'spend' THEN 2000
    ELSE 0
  END,
  occurred_at,
  1
FROM
  classified;

ANALYZE marketing_events;
