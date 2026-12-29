import crypto from 'node:crypto';

function sanitizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function formatINR(amount) {
  const num = Math.round(Number(amount) || 0);
  return `₹${num.toLocaleString('en-IN')}`;
}

export async function dispatchWhatsApp(db, {
  restaurant,
  recipientType, // 'owner' | 'guest'
  toPhone,
  messageType,   // 'new_order' | 'daily_summary' | 'review_request' | 'test'
  bodyText,
  consentVerified = false,
  broadcast,
}) {
  // Playbook Compliance Rule (Page 14 & 23): NEVER send to a guest without explicit opt-in consent
  if (recipientType === 'guest' && !consentVerified) {
    return { ok: false, skipped: true, reason: 'Guest did not opt in to WhatsApp messages.' };
  }

  const normalized = sanitizePhone(toPhone);
  const now = Date.now();
  let mode = 'demo';
  let status = 'logged_demo';
  let providerResponse = null;

  const hasLiveCreds =
    restaurant.wa_enabled &&
    restaurant.wa_phone_number_id &&
    restaurant.wa_access_token &&
    normalized;

  if (hasLiveCreds) {
    mode = 'live_meta_api';
    try {
      const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(restaurant.wa_phone_number_id)}/messages`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${restaurant.wa_access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: normalized,
          type: 'text',
          text: { preview_url: true, body: bodyText },
        }),
      });
      const data = await res.json().catch(() => ({}));
      providerResponse = JSON.stringify(data);
      status = res.ok ? 'sent' : 'failed';
    } catch (err) {
      providerResponse = JSON.stringify({ error: err.message });
      status = 'failed';
    }
  } else {
    providerResponse = JSON.stringify({
      note: 'Demo simulator mode. Add Meta WhatsApp Business Cloud API credentials in Settings to send live.',
    });
  }

  const info = db
    .prepare(
      `INSERT INTO whatsapp_logs
       (restaurant_id, recipient_type, to_phone, message_type, body_text, status, mode, consent_verified, provider_response, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      restaurant.id,
      recipientType,
      normalized || 'owner-demo',
      messageType,
      bodyText,
      status,
      mode,
      consentVerified ? 1 : 0,
      providerResponse,
      now
    );

  const logEntry = db.prepare('SELECT * FROM whatsapp_logs WHERE id = ?').get(Number(info.lastInsertRowid));
  if (broadcast) broadcast(restaurant.id, 'whatsapp', logEntry);
  return { ok: status !== 'failed', mode, status, log: logEntry };
}

export async function dispatchWebhook(db, { restaurant, event, payload }) {
  if (!restaurant.webhook_url) return;
  const body = JSON.stringify({
    event,
    restaurant: { id: restaurant.id, slug: restaurant.slug, name: restaurant.name },
    timestamp: new Date().toISOString(),
    data: payload,
  });
  const sig = restaurant.webhook_secret
    ? crypto.createHmac('sha256', restaurant.webhook_secret).update(body).digest('hex')
    : '';
  try {
    await fetch(restaurant.webhook_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Event': event,
        ...(sig ? { 'X-Webhook-Signature': `sha256=${sig}` } : {}),
      },
      body,
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Non-blocking outbound webhook
  }
}

export function buildNewOrderMessage(restaurant, order, items) {
  const summary = items.map((i) => `${i.quantity} ${i.name}`).join(', ');
  return `New order, Table ${order.table_number}\n${summary}\nTotal ${formatINR(order.total)}`;
}

export function buildDailySummaryMessage(restaurant, stats) {
  return `Today at ${restaurant.name}\n${stats.ordersCount} orders, ${formatINR(stats.totalSales)} in sales\nTop dish: ${stats.topDish || '—'}`;
}

export function buildReviewMessage(restaurant, reviewUrl) {
  return `Thank you for eating with us today at ${restaurant.name}. How was it?\nRate your visit: ${reviewUrl}`;
}
