import { createHmac, timingSafeEqual } from 'node:crypto';

export function webhookSecret(token: string) {
  return createHmac('sha256', token).update('event-invitation:webhook:v1').digest('hex');
}
export function validWebhook(header: string | null, token: string) {
  const expected = Buffer.from(webhookSecret(token));
  const actual = Buffer.from(header || '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export async function telegramCall(token: string, method: string, body: object) {
  // Never include Telegram URLs or upstream error bodies in logs: they can contain credentials.
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error('Telegram request failed');
  return result.result;
}
