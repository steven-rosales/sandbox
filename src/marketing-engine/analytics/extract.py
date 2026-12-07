import os
import tempfile
from pathlib import Path

import duckdb
import psycopg

DATABASE_URL = os.environ["DATABASE_URL"]

output = Path("data/events.parquet").resolve()
output.parent.mkdir(exist_ok=True)

QUERY = """
    SELECT
        e.event_id,
        e.customer_id,
        e.campaign_id,
        c.channel,
        e.kind,
        e.amount_cents,
        e.occurred_at,
        e.ingested_at,
        e.schema_version
    FROM marketing_events e
    JOIN campaigns c ON c.id = e.campaign_id
"""

with tempfile.TemporaryDirectory(dir=output.parent) as directory:
    csv_path = Path(directory) / "events.csv"
    parquet_path = Path(directory) / "events.parquet"

    # Extract one consistent statement-level snapshot.
    with (
        psycopg.connect(DATABASE_URL) as pg,
        pg.cursor() as cursor,
        cursor.copy(f"COPY ({QUERY}) TO STDOUT WITH (FORMAT CSV, HEADER TRUE)") as copy,
        csv_path.open("wb") as file,
    ):
        for block in copy:
            file.write(block)

    # Transform and encode columnar data.
    with duckdb.connect() as analytics:
        analytics.execute("SET TimeZone = 'UTC'")

        analytics.execute(
            """
            CREATE TABLE events AS
            SELECT *
            FROM read_csv(
                ?,
                header = true,
                columns = {
                    'event_id': 'UUID',
                    'customer_id': 'VARCHAR',
                    'campaign_id': 'VARCHAR',
                    'channel': 'VARCHAR',
                    'kind': 'VARCHAR',
                    'amount_cents': 'INTEGER',
                    'occurred_at': 'TIMESTAMPTZ',
                    'ingested_at': 'TIMESTAMPTZ',
                    'schema_version': 'SMALLINT'
                }
            )
        """,
            [str(csv_path)],
        )

        path = str(parquet_path).replace("'", "''")

        analytics.execute(f"""
            COPY (
                SELECT * FROM events
                ORDER BY occurred_at
            )
            TO '{path}'
            (FORMAT PARQUET, COMPRESSION ZSTD)
        """)

        # count(*) always returns exactly one row; fetchall() is typed as a list, not Optional
        count = analytics.execute("SELECT count(*) FROM events").fetchall()[0][0]

    # Publish only after the complete export succeeds.
    os.replace(parquet_path, output)

print(
    {
        "rows": count,
        "bytes": output.stat().st_size,
        "output": str(output),
    }
)
