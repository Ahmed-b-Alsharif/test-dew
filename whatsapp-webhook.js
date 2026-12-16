const CONFIRM_OPTION = "تأكيد الطلب 💚";
const CANCEL_OPTION = "إلغاء الطلب";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("0020")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = "20" + digits.slice(1);
  return digits;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a[i] ^ b[i];
  return result === 0;
}

async function verifySignature(rawBody, signature, secret) {
  if (!signature || !secret || !signature.startsWith("sha256=")) return false;
  const receivedHex = signature.slice(7).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(receivedHex)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, rawBody));
  const expectedHex = Array.from(digest).map(byte => byte.toString(16).padStart(2, "0")).join("");
  return constantTimeEqual(new TextEncoder().encode(receivedHex), new TextEncoder().encode(expectedHex));
}

async function ensureTables(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS dew_whatsapp_webhook_events (idempotency_key TEXT PRIMARY KEY, processed_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS inventory_restocks (order_number TEXT PRIMARY KEY, stage TEXT NOT NULL, created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS dew_whatsapp_outbox (order_number TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL, lease_until INTEGER NOT NULL DEFAULT 0, text_message_id TEXT, poll_message_id TEXT UNIQUE, last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS dew_whatsapp_followups (id TEXT PRIMARY KEY, order_number TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL, lease_until INTEGER NOT NULL DEFAULT 0, message_id TEXT, last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(order_number,kind))").run();
}

async function handlePollVote(delivery, env) {
  const data = delivery.data || {};
  if (delivery.sessionId !== env.OPENWA_SESSION_ID) {
    return json({ ok: false, error: "Wrong session" }, 403);
  }
  if (String(data.chatId || "").endsWith("@g.us")) {
    return json({ ok: true, ignored: "Group vote" });
  }

  const pollMessageId = String(data.pollMessageId || "").trim();
  if (!pollMessageId) return json({ ok: false, error: "Missing poll message ID" }, 400);

  const selected = Array.isArray(data.selectedOptions)
    ? data.selectedOptions.map(x => String(x).trim())
    : [];
  if (selected.length !== 1) return json({ ok: true, ignored: "No single option selected" });

  const isConfirm = selected[0] === CONFIRM_OPTION;
  const isCancel = selected[0] === CANCEL_OPTION;
  if (!isConfirm && !isCancel) return json({ ok: true, ignored: "Unknown poll option" });

  const voterPhone = normalizePhone(data.voterId);
  const chatPhone = normalizePhone(data.chatId);
  if (!voterPhone || voterPhone !== chatPhone) {
    return json({ ok: true, ignored: "Invalid private-chat voter" });
  }

  await ensureTables(env.DB);
  const eventKey = String(delivery.idempotencyKey || "");
  if (!eventKey) return json({ ok: false, error: "Missing event idempotency key" }, 400);

  const alreadyProcessed = await env.DB.prepare(
    "SELECT idempotency_key FROM dew_whatsapp_webhook_events WHERE idempotency_key=?"
  ).bind(eventKey).first();
  if (alreadyProcessed) return json({ ok: true, duplicate: true });

  const row = await env.DB.prepare(
    "SELECT o.order_number,o.order_json FROM orders o JOIN dew_whatsapp_outbox w ON w.order_number=o.order_number WHERE w.poll_message_id=? AND w.status='sent'"
  ).bind(pollMessageId).first();
  if (!row) {
    // The poll may have reached the customer just before its message ID was saved.
    // Ask OpenWA to retry rather than silently losing a valid vote.
    return json({ ok: false, error: "Poll is not linked to an order yet; retry delivery." }, 503);
  }

  let previous;
  try {
    previous = JSON.parse(row.order_json);
  } catch {
    return json({ ok: false, error: "Order data could not be read" }, 500);
  }
  if (normalizePhone(previous.customer && previous.customer.phone) !== voterPhone) {
    return json({ ok: true, ignored: "Voter does not match order customer" });
  }
  if (previous.fulfillmentStatus !== "Pending") {
    return json({ ok: true, ignored: "Order is no longer pending" });
  }

  const updated = isConfirm
    ? { ...previous, confirmationStatus: "Confirmed" }
    : { ...previous, confirmationStatus: "Not confirmed", fulfillmentStatus: "Cancelled" };

  if (isConfirm) {
    const now = new Date().toISOString();
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE orders SET order_json=? WHERE order_number=? AND json_extract(order_json,'$.fulfillmentStatus')='Pending' AND EXISTS (SELECT 1 FROM dew_whatsapp_outbox WHERE order_number=? AND poll_message_id=? AND status='sent')").bind(JSON.stringify(updated), row.order_number, row.order_number, pollMessageId),
      env.DB.prepare("INSERT OR IGNORE INTO dew_whatsapp_followups (id,order_number,kind,status,attempts,next_attempt_at,lease_until,created_at,updated_at) SELECT ?,?,'confirmed','pending',0,?,0,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE order_number=? AND json_extract(order_json,'$.confirmationStatus')='Confirmed')").bind(row.order_number+"::confirmed",row.order_number,Date.now(),now,now,row.order_number)
    ]);
    if (!results[0].meta || Number(results[0].meta.changes || 0) !== 1) return json({ ok: true, ignored: "Order was already updated" });
  } else {
    const quantities = new Map();
    for (const line of Array.isArray(previous.lines) ? previous.lines : []) {
      const productId = String(line.id ?? "");
      const variantId = String(line.variantId ?? "");
      const qty = Number(line.qty);
      if (!productId || !Number.isSafeInteger(qty) || qty < 1 || qty > 99) continue;
      const key = productId + "::" + variantId;
      const existing = quantities.get(key);
      quantities.set(key, { productId, variantId, qty: (existing && existing.qty || 0) + qty });
    }

    // Do not mark an order cancelled unless every affected inventory row exists.
    // Otherwise the webhook could acknowledge cancellation while silently losing stock.
    for (const item of quantities.values()) {
      const inventoryRow = await env.DB.prepare(
        "SELECT stock FROM inventory WHERE product_id=? AND variant_id=?"
      ).bind(item.productId, item.variantId).first();
      if (!inventoryRow || !Number.isSafeInteger(Number(inventoryRow.stock))) {
        return json({ ok: false, error: "Inventory row is missing; cancellation will be retried safely." }, 503);
      }
    }

    const now = new Date().toISOString();
    const statements = [
      env.DB.prepare(
        "UPDATE orders SET order_json=? WHERE order_number=? AND json_extract(order_json,'$.fulfillmentStatus')='Pending' AND EXISTS (SELECT 1 FROM dew_whatsapp_outbox WHERE order_number=? AND poll_message_id=? AND status='sent')"
      ).bind(JSON.stringify(updated), row.order_number, row.order_number, pollMessageId),
      env.DB.prepare(
        "INSERT OR IGNORE INTO inventory_restocks (order_number,stage,created_at) SELECT ?, 'pending', ? WHERE changes()=1"
      ).bind(row.order_number, now),
      env.DB.prepare(
        "UPDATE inventory_restocks SET stage='restocking' WHERE order_number=? AND stage='pending' AND EXISTS (SELECT 1 FROM orders WHERE order_number=? AND json_extract(order_json,'$.fulfillmentStatus')='Cancelled')"
      ).bind(row.order_number, row.order_number)
    ];

    for (const item of quantities.values()) {
      statements.push(
        env.DB.prepare(
          "UPDATE inventory SET stock=stock+?, updated_at=? WHERE product_id=? AND variant_id=? AND EXISTS (SELECT 1 FROM inventory_restocks WHERE order_number=? AND stage='restocking')"
        ).bind(item.qty, now, item.productId, item.variantId, row.order_number)
      );
    }
    statements.push(
      env.DB.prepare("UPDATE inventory_restocks SET stage='done' WHERE order_number=? AND stage='restocking'")
        .bind(row.order_number)
    );
    statements.push(
      env.DB.prepare("INSERT OR IGNORE INTO dew_whatsapp_followups (id,order_number,kind,status,attempts,next_attempt_at,lease_until,created_at,updated_at) SELECT ?,?,'cancelled','pending',0,?,0,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE order_number=? AND json_extract(order_json,'$.fulfillmentStatus')='Cancelled')").bind(row.order_number+"::cancelled",row.order_number,Date.now(),now,now,row.order_number)
    );
    await env.DB.batch(statements);
  }

  const saved = await env.DB.prepare("SELECT order_json FROM orders WHERE order_number=?")
    .bind(row.order_number).first();
  if (!saved) return json({ ok: false, error: "Could not verify saved order" }, 500);
  const savedOrder = JSON.parse(saved.order_json);
  if (
    savedOrder.confirmationStatus !== updated.confirmationStatus ||
    savedOrder.fulfillmentStatus !== updated.fulfillmentStatus
  ) {
    return json({ ok: false, error: "Order update verification failed" }, 500);
  }

  await env.DB.prepare(
    "INSERT OR IGNORE INTO dew_whatsapp_webhook_events (idempotency_key,processed_at) VALUES (?,?)"
  ).bind(eventKey, new Date().toISOString()).run();

  return json({
    ok: true,
    order: row.order_number,
    action: isConfirm ? "confirmed" : "cancelled"
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") {
      return json({ ok: true, service: "DEW WhatsApp webhook" });
    }
    if (request.method !== "POST" || url.pathname !== "/webhook") {
      return json({ ok: false, error: "Not found" }, 404);
    }
    if (!env.DB || !env.OPENWA_WEBHOOK_SECRET || !env.OPENWA_SESSION_ID) {
      return json({ ok: false, error: "Worker configuration is incomplete" }, 500);
    }

    const rawBody = await request.arrayBuffer();
    if (rawBody.byteLength > 65536) return json({ ok: false, error: "Request too large" }, 413);
    const signature = request.headers.get("X-OpenWA-Signature");
    const valid = await verifySignature(rawBody, signature, env.OPENWA_WEBHOOK_SECRET);
    if (!valid) return json({ ok: false, error: "Invalid webhook signature" }, 401);

    let delivery;
    try {
      delivery = JSON.parse(new TextDecoder().decode(rawBody));
    } catch {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }
    if (delivery.event !== "poll.vote") return json({ ok: true, ignored: "Event is not poll.vote" });

    try {
      return await handlePollVote(delivery, env);
    } catch (error) {
      console.error("DEW WhatsApp webhook error:", error);
      return json({ ok: false, error: "Could not process poll vote" }, 500);
    }
  }
};
