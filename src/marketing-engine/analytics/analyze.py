import duckdb

db = duckdb.connect()
db.execute("SET TimeZone = 'UTC'")

db.execute("""
    CREATE VIEW events AS
    SELECT *
    FROM read_parquet('data/events.parquet')
""")

# Campaign-level aggregates
db.execute("""
    CREATE VIEW campaign_metrics AS
    WITH aggregates AS (
        SELECT
            campaign_id,
            channel,

            count(*) FILTER (
                WHERE kind = 'impression'
            ) AS impressions,

            count(*) FILTER (
                WHERE kind = 'click'
            ) AS clicks,

            count(*) FILTER (
                WHERE kind = 'lead'
            ) AS leads,

            count(*) FILTER (
                WHERE kind = 'purchase'
            ) AS purchases,

            sum(CASE
                WHEN kind = 'purchase' THEN amount_cents
                WHEN kind = 'refund' THEN -amount_cents
                ELSE 0
            END) AS revenue_cents,

            sum(CASE
                WHEN kind = 'spend' THEN amount_cents
                ELSE 0
            END) AS spend_cents

        FROM events
        GROUP BY campaign_id, channel
    )

    SELECT *,
        clicks::DOUBLE
            / nullif(impressions, 0) AS ctr,

        purchases::DOUBLE
            / nullif(clicks, 0) AS conversion_ratio,

        spend_cents::DOUBLE
            / nullif(purchases, 0) / 100 AS cost_per_purchase,

        revenue_cents::DOUBLE
            / nullif(spend_cents, 0) AS roas

    FROM aggregates
""")

# Customer-level features
db.execute("""
    CREATE VIEW customer_features AS
    SELECT
        customer_id,

        count(*) FILTER (
            WHERE kind = 'purchase'
        ) AS purchase_count,

        sum(CASE
            WHEN kind = 'purchase' THEN amount_cents
            WHEN kind = 'refund' THEN -amount_cents
            ELSE 0
        END) AS lifetime_net_revenue_cents,

        date_diff(
            'day',
            max(occurred_at) FILTER (
                WHERE kind = 'purchase'
            ),
            current_timestamp
        ) AS days_since_purchase,

        count(*) FILTER (
            WHERE kind = 'click'
        ) AS total_clicks

    FROM events
    WHERE customer_id IS NOT NULL
      AND occurred_at <= current_timestamp
    GROUP BY customer_id
""")

print("Campaign metrics:")
db.sql("SELECT * FROM campaign_metrics").show()

print("Customer features:")
db.sql("""
    SELECT * FROM customer_features
    ORDER BY lifetime_net_revenue_cents DESC
    LIMIT 10
""").show()

db.close()
