curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{
    "version": 1,
    "event_id": "f27df27a-d267-4bd9-94ea-252310b74553",
    "customer_id": "customer-1",
    "campaign_id": "google-1",
    "kind": "purchase",
    "amount_cents": 7000,
    "occurred_at": "2026-12-06T12:00:00.000Z"
  }'
