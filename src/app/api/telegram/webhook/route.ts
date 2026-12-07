import { event } from '@/lib/event';
import { validWebhook, telegramCall } from '@/lib/telegram';
import { handleCallback, isOrganizer, showPending } from '@/lib/telegram-admin';
import { sendInvitation } from '@/lib/email';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return new Response('Unavailable', {status: 503});
  if (!validWebhook(request.headers.get('x-telegram-bot-api-secret-token'), token))
    return new Response('Forbidden', {status: 403});
  try {
    const reader = request.body?.getReader();
    if (!reader) return new Response('Invalid request', {status: 400});
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) { await reader.cancel(); return new Response('Too large', {status: 413}); }
      chunks.push(value);
    }
    let update;
    try { update = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { return new Response('Invalid JSON', {status: 400}); }
    if (typeof update?.callback_query?.id === 'string') {
      await handleCallback(token, update.callback_query);
      return Response.json({ok:true});
    }
    const message = update?.message;
    // Private chats only. A username never grants organizer privileges.
    if (message?.chat?.type === 'private' && Number.isSafeInteger(message.chat.id)
      && message.from?.id === message.chat.id && typeof message.text === 'string'
      && /^\/(start|id|pending|approved|testemail)(?:@\w+)?(?:\s|$)/.test(message.text)) {
      if (isOrganizer(message.from.id, message.chat.id, message.chat.type) && !/^\/id(?:@\w+)?(?:\s|$)/.test(message.text)) {
        if (/^\/testemail(?:@\w+)?$/.test(message.text.trim())) {
          try {
            await sendInvitation(process.env.SMTP_USER || '', 'Организатор (тест)', `test-${update.update_id}`);
            await telegramCall(token,'sendMessage',{chat_id:message.chat.id,text:'Тестовое приглашение принято Gmail к отправке на адрес SMTP_USER. Проверьте входящие и спам.'});
          } catch {
            await telegramCall(token,'sendMessage',{chat_id:message.chat.id,text:'Не удалось отправить тест. Проверьте SMTP_USER, SMTP_PASSWORD и уведомления безопасности Google.'});
          }
        } else await showPending(token, message.chat.id, /^\/approved(?:@\w+)?$/.test(message.text.trim()));
      } else {
        await telegramCall(token, 'sendMessage', {
          chat_id: message.chat.id,
          text: `Добро пожаловать в ${event.name}!\n\nЗаявку можно оставить на сайте: ${process.env.APP_ORIGIN || 'адрес сайта не настроен'}\n\nНомер вашего чата: ${message.chat.id}`,
        });
      }
    }
    return Response.json({ok: true});
  } catch {
    // Telegram retries failed deliveries. Repeated /start responses are harmless.
    return new Response('Please retry', {status: 503});
  }
}
