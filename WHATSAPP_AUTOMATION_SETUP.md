# DEW WhatsApp order automation

This feature sends the existing Arabic order-details message followed by a native WhatsApp poll after a successful checkout.

## Orders Worker configuration

The `dew-orders-api` Worker requires:
- D1 binding `DB` to the existing `dew-orders` database.
- VPC binding `VPC_SERVICE` to `dew-openwa-api` (declared in `wrangler.toml`).
- Variable `OPENWA_SESSION_ID` set to the active DEW OpenWA session ID.
- Secret `OPENWA_API_KEY` set to the OpenWA Admin API key.
- The cron trigger in `wrangler.toml` runs the durable outbox retry every minute.

The order is committed before WhatsApp delivery. A durable D1 outbox retries temporary send failures, and stable OpenWA idempotency keys prevent duplicate messages during retries.

## Webhook Worker configuration

The `dew-whatsapp-webhook` Worker source is `whatsapp-webhook.js`. It requires:
- D1 binding `DB` to the same `dew-orders` database.
- Variable `OPENWA_SESSION_ID` matching the Orders Worker.
- Secret `OPENWA_WEBHOOK_SECRET` matching the webhook signing secret configured in OpenWA.

Configure the OpenWA webhook URL as `https://dew-whatsapp-webhook.aalshari.workers.dev/webhook` and subscribe to `poll.vote`.

## Customer poll

Title: `تأكيد طلبك من DEW Skincare 💚`

Options:
- `تأكيد الطلب 💚`
- `إلغاء الطلب`

The webhook links a vote to its order using the unique poll message ID saved in `dew_whatsapp_outbox`, not the shared poll title. Cancellation restocks inventory only once.
