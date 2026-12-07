import { createHmac } from 'node:crypto';
const token = process.env.TELEGRAM_BOT_TOKEN;
const origin = process.env.APP_ORIGIN;
// Preview builds must never take over the production webhook.
if (process.env.CONTEXT !== 'production') process.exit(0);
if (!token || !origin) { console.error('Telegram setup requires TELEGRAM_BOT_TOKEN and APP_ORIGIN'); process.exit(1); }
try {
  const url = new URL('/api/telegram/webhook', origin);
  if (url.protocol !== 'https:') throw new Error('HTTPS required');
  const secret = createHmac('sha256', token).update('event-invitation:webhook:v1').digest('hex');
  const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({url: url.href, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false}),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error('Setup failed');
  console.log('Telegram webhook configured');
} catch { console.error('Telegram webhook setup failed; verify token and APP_ORIGIN in Netlify'); process.exit(1); }
