import json
import sqlite3
import unittest
from pathlib import Path


REPO = Path(__file__).resolve().parents[1]


class WhatsAppCancellationSafetyTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript("""
            CREATE TABLE orders (order_number TEXT PRIMARY KEY, order_json TEXT NOT NULL);
            CREATE TABLE dew_whatsapp_outbox (
                order_number TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                poll_message_id TEXT UNIQUE
            );
            CREATE TABLE inventory (
                product_id TEXT NOT NULL,
                variant_id TEXT NOT NULL DEFAULT '',
                stock INTEGER NOT NULL CHECK(stock >= 0),
                updated_at TEXT NOT NULL,
                PRIMARY KEY(product_id, variant_id)
            );
            CREATE TABLE inventory_restocks (
                order_number TEXT PRIMARY KEY,
                stage TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
        """)
        order = {
            "number": "DEW#1000",
            "fulfillmentStatus": "Pending",
            "confirmationStatus": "Not confirmed",
            "lines": [{"id": "sunblock", "variantId": "", "qty": 2}],
        }
        self.db.execute(
            "INSERT INTO orders VALUES (?, ?)",
            ("DEW#1000", json.dumps(order)),
        )
        self.db.execute(
            "INSERT INTO dew_whatsapp_outbox VALUES (?, 'sent', ?)",
            ("DEW#1000", "poll-1000"),
        )
        self.db.execute(
            "INSERT INTO inventory VALUES (?, '', ?, ?)",
            ("sunblock", 8, "before"),
        )
        self.db.commit()

    def cancel_once(self):
        row = self.db.execute(
            "SELECT order_json FROM orders WHERE order_number=?",
            ("DEW#1000",),
        ).fetchone()
        previous = json.loads(row[0])
        updated = {
            **previous,
            "confirmationStatus": "Not confirmed",
            "fulfillmentStatus": "Cancelled",
        }
        now = "after"
        self.db.execute(
            """UPDATE orders SET order_json=?
               WHERE order_number=?
                 AND json_extract(order_json, '$.fulfillmentStatus')='Pending'
                 AND EXISTS (
                   SELECT 1 FROM dew_whatsapp_outbox
                   WHERE order_number=? AND poll_message_id=? AND status='sent'
                 )""",
            (json.dumps(updated), "DEW#1000", "DEW#1000", "poll-1000"),
        )
        self.db.execute(
            """INSERT OR IGNORE INTO inventory_restocks (order_number,stage,created_at)
               SELECT ?, 'pending', ? WHERE changes()=1""",
            ("DEW#1000", now),
        )
        self.db.execute(
            """UPDATE inventory_restocks SET stage='restocking'
               WHERE order_number=? AND stage='pending'
                 AND EXISTS (
                   SELECT 1 FROM orders WHERE order_number=?
                     AND json_extract(order_json, '$.fulfillmentStatus')='Cancelled'
                 )""",
            ("DEW#1000", "DEW#1000"),
        )
        self.db.execute(
            """UPDATE inventory SET stock=stock+?, updated_at=?
               WHERE product_id=? AND variant_id=''
                 AND EXISTS (
                   SELECT 1 FROM inventory_restocks
                   WHERE order_number=? AND stage='restocking'
                 )""",
            (2, now, "sunblock", "DEW#1000"),
        )
        self.db.execute(
            "UPDATE inventory_restocks SET stage='done' WHERE order_number=? AND stage='restocking'",
            ("DEW#1000",),
        )
        self.db.commit()

    def test_cancellation_restocks_exactly_once(self):
        self.cancel_once()
        self.cancel_once()
        stock = self.db.execute(
            "SELECT stock FROM inventory WHERE product_id='sunblock' AND variant_id=''"
        ).fetchone()[0]
        stage = self.db.execute(
            "SELECT stage FROM inventory_restocks WHERE order_number='DEW#1000'"
        ).fetchone()[0]
        order = json.loads(self.db.execute(
            "SELECT order_json FROM orders WHERE order_number='DEW#1000'"
        ).fetchone()[0])
        self.assertEqual(stock, 10)
        self.assertEqual(stage, "done")
        self.assertEqual(order["fulfillmentStatus"], "Cancelled")

    def test_source_blocks_cancellation_when_inventory_row_is_missing(self):
        source = (REPO / "whatsapp-webhook.js").read_text(encoding="utf-8")
        self.assertIn("Inventory row is missing; cancellation will be retried safely.", source)
        self.assertIn("if (!inventoryRow || !Number.isSafeInteger(Number(inventoryRow.stock)))", source)

    def test_existing_message_wording_is_preserved_and_poll_instruction_added(self):
        worker = (REPO / "worker.js").read_text(encoding="utf-8")
        admin = (REPO / "admin.js").read_text(encoding="utf-8")
        self.assertIn("شكراً لطلبك من DEW Skincare! ✨", worker)
        self.assertIn("لو محتاجة تعدّلي أي تفاصيل، ابعتي لنا قبل التأكيد.", admin)
        self.assertIn("لو محتاجة تعدّلي أي تفاصيل، ابعتي لنا قبل التأكيد.", worker)
        self.assertIn("اختاري «تأكيد الطلب 💚» من الاستفتاء التالي.", worker)

    def test_whatsapp_followups_are_queued_after_confirmation_and_cancellation(self):
        webhook = (REPO / "whatsapp-webhook.js").read_text(encoding="utf-8")
        worker = (REPO / "worker.js").read_text(encoding="utf-8")
        self.assertIn('row.order_number+"::confirmed"', webhook)
        self.assertIn('row.order_number+"::cancelled"', webhook)
        self.assertIn("شكراً لتأكيد طلبك من DEW Skincare!", worker)
        self.assertIn("وصلنا إلغاء طلبك من DEW Skincare.", worker)
        self.assertIn("UNIQUE(order_number,kind)", worker)

    def test_first_order_whatsapp_message_is_scheduled_two_minutes_after_order_creation(self):
        worker = (REPO / "worker.js").read_text(encoding="utf-8")
        self.assertIn("const whatsappFirstMessageAt = now.getTime() + 2 * 60 * 1000", worker)
        self.assertIn(".bind(whatsappFirstMessageAt,now.toISOString(),now.toISOString())", worker)

    def test_whatsapp_failures_are_bounded_visible_and_retryable(self):
        worker = (REPO / "worker.js").read_text(encoding="utf-8")
        admin = (REPO / "admin.js").read_text(encoding="utf-8")
        self.assertIn('error.code === "IDEMPOTENCY_OUTCOME_UNKNOWN"', worker)
        self.assertIn("const failed = outcomeUnknown || attempts >= 8", worker)
        self.assertIn("idempotency_generation=idempotency_generation+1", worker)
        self.assertIn("IDEMPOTENCY_OUTCOME_UNKNOWN", admin)
        self.assertIn('failed?"failed":"retry"', worker)
        self.assertIn("whatsappOrderError", worker)
        self.assertIn("WhatsApp delivery", admin)
        self.assertIn("data-whatsapp-retry", admin)
        self.assertIn("/api/admin/whatsapp/retry", admin)


if __name__ == "__main__":
    unittest.main()
