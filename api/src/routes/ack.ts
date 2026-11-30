import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcementAcks } from '../db/index.js';

export const ackRoute = new Hono();

// Ack routes are public token-validated endpoints — bypass RLS (app-level token validation is the gate)
ackRoute.use('*', async (c, next) => {
  const db = getDb();
  try {
    await db.execute(sql`SELECT set_config('app.admin_bypass', 'true', false)`);
  } catch {
    /* non-fatal */
  }
  await next();
  try {
    await db.execute(sql`SELECT set_config('app.admin_bypass', 'false', false)`);
  } catch {
    /* non-fatal */
  }
});

const ACK_STYLE = `font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#F7F6F3;min-height:100vh;display:flex;align-items:center;justify-content:center;margin:0`;
const CARD_STYLE = `background:#fff;border-radius:12px;padding:40px 36px;max-width:440px;width:100%;box-shadow:0 2px 16px rgba(0,0,0,0.08);text-align:center`;

// GET /ack/:token — show interactive ack page with "Need more time" option
ackRoute.get('/:token', async (c) => {
  const token = c.req.param('token');
  const db = getDb();

  const ack = await db.query.announcementAcks.findFirst({
    where: eq(announcementAcks.ackToken, token),
  });

  if (!ack) {
    return c.html(
      `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link not found</title></head><body style="${ACK_STYLE}"><div style="${CARD_STYLE}"><h2 style="margin:0 0 12px;color:#0F0E0C">Link not found</h2><p style="color:#6B6560;margin:0">This confirmation link is invalid or has already been used.</p></div></body></html>`,
      404,
    );
  }

  if (ack.status === 'acknowledged') {
    return c.html(
      `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Already confirmed</title></head><body style="${ACK_STYLE}"><div style="${CARD_STYLE}"><div style="width:52px;height:52px;border-radius:50%;background:#F0FDF4;border:1px solid #BBF7D0;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:24px">✓</div><h2 style="margin:0 0 8px;color:#0F0E0C">Already confirmed</h2><p style="color:#6B6560;margin:0;font-size:14px">Your confirmation was already recorded. Thank you.</p></div></body></html>`,
    );
  }

  // Show interactive page with Confirm + Need more time buttons.
  // Use relative paths so the JS calls back to this same server regardless of env.
  return c.html(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirm action</title></head><body style="${ACK_STYLE}">
<div style="${CARD_STYLE}">
  <div style="width:52px;height:52px;border-radius:50%;background:#FFF7ED;border:1px solid #FED7AA;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:24px">📋</div>
  <h2 style="margin:0 0 8px;color:#0F0E0C;font-size:22px">Confirmation needed</h2>
  <p id="status-msg" style="color:#6B6560;margin:0 0 28px;font-size:14px">
    ${ack.status === 'extended' ? 'You requested more time. Ready to confirm now?' : 'Please confirm you have received and read this message.'}
  </p>
  <button id="confirm-btn" onclick="doConfirm()" style="display:block;width:100%;background:#C84000;color:#fff;border:none;padding:14px 24px;border-radius:8px;font-size:15px;font-weight:700;cursor:pointer;margin-bottom:12px">
    Confirm ✓
  </button>
  <button id="extend-btn" onclick="showExtend()" style="display:block;width:100%;background:#fff;color:#6B6560;border:1px solid #E0DDD7;padding:12px 24px;border-radius:8px;font-size:14px;cursor:pointer;${ack.status === 'extended' ? 'display:none' : ''}">
    I need more time
  </button>
  <div id="extend-form" style="display:none;margin-top:16px;text-align:left">
    <label style="font-size:13px;font-weight:600;color:#555;display:block;margin-bottom:6px">Reason (optional)</label>
    <textarea id="extend-note" rows="3" placeholder="e.g. Waiting for sign-off from my manager…" style="width:100%;box-sizing:border-box;border:1px solid #D1CEC9;border-radius:6px;padding:8px 10px;font-size:13px;font-family:inherit;resize:vertical"></textarea>
    <button onclick="doExtend()" style="margin-top:10px;background:#D97706;color:#fff;border:none;padding:10px 20px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;width:100%">
      Request extension
    </button>
  </div>
  <p id="err-msg" style="display:none;color:#DC2626;font-size:13px;margin-top:12px;background:rgba(220,38,38,0.06);border:1px solid rgba(220,38,38,0.15);border-radius:6px;padding:8px 12px"></p>
</div>
<script>
const TOKEN = ${JSON.stringify(token)};
function showErr(msg) {
  const el = document.getElementById('err-msg');
  el.textContent = msg;
  el.style.display = 'block';
}
function hideErr() { document.getElementById('err-msg').style.display='none'; }
function showExtend() {
  document.getElementById('extend-btn').style.display='none';
  document.getElementById('extend-form').style.display='block';
}
async function doConfirm() {
  hideErr();
  document.getElementById('confirm-btn').disabled=true;
  document.getElementById('confirm-btn').textContent='Confirming…';
  const r = await fetch('/ack/confirm', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:TOKEN})});
  if (r.ok) {
    document.getElementById('confirm-btn').textContent='Confirmed ✓';
    document.getElementById('confirm-btn').style.background='#15803D';
    document.getElementById('extend-btn').style.display='none';
    document.getElementById('status-msg').textContent='Thank you — your confirmation has been recorded.';
  } else {
    document.getElementById('confirm-btn').disabled=false;
    document.getElementById('confirm-btn').textContent='Confirm ✓';
    showErr('Could not record confirmation. Please try again.');
  }
}
async function doExtend() {
  hideErr();
  const note = document.getElementById('extend-note').value;
  const r = await fetch('/ack/extend', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:TOKEN,note})});
  if (r.ok) {
    document.getElementById('extend-form').style.display='none';
    document.getElementById('status-msg').textContent='Extension requested. You will receive a follow-up reminder.';
    document.getElementById('confirm-btn').textContent='Confirm now ✓';
    document.getElementById('confirm-btn').disabled=false;
  } else {
    showErr('Could not record your request. Please try again.');
  }
}
</script>
</body></html>`);
});

// POST /ack/confirm — form-style confirm (also used by the interactive page above)
ackRoute.post('/confirm', zValidator('json', z.object({ token: z.string().min(1) })), async (c) => {
  const { token } = c.req.valid('json');
  const db = getDb();
  const ack = await db.query.announcementAcks.findFirst({ where: eq(announcementAcks.ackToken, token) });
  if (!ack) return c.json({ error: 'Token not found' }, 404);
  if (ack.status === 'acknowledged') return c.json({ ok: true, status: 'acknowledged' });
  await db
    .update(announcementAcks)
    .set({ status: 'acknowledged', acknowledgedAt: new Date(), platform: 'email' })
    .where(eq(announcementAcks.ackToken, token));
  return c.json({ ok: true, status: 'acknowledged' });
});

const extendSchema = z.object({
  token: z.string().min(1),
  note: z.string().max(500).optional(),
});

// POST /ack/extend — "we need more time"
ackRoute.post('/extend', zValidator('json', extendSchema), async (c) => {
  const { token, note } = c.req.valid('json');
  const db = getDb();

  const ack = await db.query.announcementAcks.findFirst({
    where: eq(announcementAcks.ackToken, token),
  });

  if (!ack) return c.json({ error: 'Token not found' }, 404);
  if (ack.status === 'acknowledged') return c.json({ error: 'Already acknowledged' }, 409);

  await db
    .update(announcementAcks)
    .set({ status: 'extended', extensionNote: note ?? null })
    .where(eq(announcementAcks.ackToken, token));

  return c.json({ ok: true, status: 'extended' });
});
