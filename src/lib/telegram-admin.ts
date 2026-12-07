import { event } from './event';
import { db, type Registration } from './repository';
import { decideRegistration } from './admin';
import { telegramCall } from './telegram';
import { deliverApproval } from './email';

export function isOrganizer(user: unknown, chat: unknown, type: unknown) {
  const id = process.env.TELEGRAM_ADMIN_CHAT_ID;
  return !!id && /^[1-9]\d*$/.test(id) && type === 'private'
    && Number.isSafeInteger(user) && Number.isSafeInteger(chat)
    && String(user) === id && String(chat) === id;
}
export function parseDecision(value: unknown) {
  if (typeof value !== 'string') return null;
  const match = /^(approve|reject):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(value);
  return match ? {id: match[2], decision: match[1] === 'approve' ? 'approved' as const : 'rejected' as const} : null;
}
export function registrationCard(r: Registration, status: string = 'pending') {
  const label = status === 'approved' ? 'Подтверждена' : status === 'rejected' ? 'Отклонена' : 'Ожидает решения';
  const emailStatus = r.emailConfirmationSent ? 'Письмо принято Gmail к отправке.' : r.emailDeliveryStatus === 'failed' ? 'Отправка не подтверждена. Проверьте «Отправленные» в Gmail перед повтором.' : process.env.EMAIL_DELIVERY_ENABLED === 'true' ? 'Приглашение ещё не отправлено.' : 'Отправка гостям пока выключена.';
  return {
    text: `Заявка на ${event.name}\n\n${r.firstName} ${r.lastName}\nКомпания: ${r.company}\nДолжность: ${r.jobTitle}\nEmail: ${r.email}\nТелефон: ${r.phone}\nTelegram: ${r.telegramUsername || 'не указан'}\nИнтересы: ${r.interests.join(', ') || 'не указаны'}\n\nСтатус: ${label}\n${status === 'pending' ? 'После подтверждения будет отправлено email-приглашение, если отправка включена.' : status === 'approved' ? emailStatus : 'Письмо об отказе не отправляется.'}`,
    // Plain text: user-supplied names cannot inject HTML or Markdown.
    reply_markup: {inline_keyboard: status === 'pending' ? [[
      {text:'Подтвердить',callback_data:`approve:${r.id}`},
      {text:'Отклонить',callback_data:`reject:${r.id}`},
    ]] : status === 'approved' && !r.emailConfirmationSent ? [[{text:'Отправить приглашение',callback_data:`email:${r.id}`}]] : []},
  };
}
export async function notifyOrganizer(id: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chat || !/^[1-9]\d*$/.test(chat)) return;
  const sql = db();
  // Serialize concurrent deliveries. Failed calls leave the durable job queued.
  // A crash after Telegram accepts may duplicate a card; decisions remain idempotent.
  await sql.begin(async tx => {
    const jobs = await tx`select id from notification_outbox where registration_id=${id} and channel='telegram' and event='organizer.new' and status='queued' for update skip locked`;
    if (!jobs.length) return;
    const rows = await tx`select data,status from registrations where id=${id}`;
    if (!rows.length) return;
    await telegramCall(token,'sendMessage',{chat_id:chat,...registrationCard(rows[0].data as Registration, rows[0].status)});
    await tx`update notification_outbox set status='sent',attempts=attempts+1 where id=${jobs[0].id}`;
  });
}
export async function showPending(token: string, chat: number, approved = false) {
  const sql = db();
  const notApproved = !approved;
  // One combined message avoids hitting Telegram's per-chat message limit.
  const rows = await sql`select id,data from registrations where status=${approved ? 'approved' : 'pending'} and (${notApproved} or coalesce(data->>'emailConfirmationSent','false') <> 'true') order by created_at,id limit 10`;
  if (!rows.length) {
    await telegramCall(token,'sendMessage',{chat_id:chat,text:'Заявок в этом списке нет.'});
    return;
  }
  await telegramCall(token,'sendMessage',{
    chat_id:chat,
    text:approved ? 'Подтверждённые заявки (до 10). Выбери заявку для проверки email.' : 'Заявки, ожидающие решения (до 10). Выбери заявку. После обработки списка отправь /pending снова.',
    reply_markup:{inline_keyboard:rows.map(row => [{text:`${row.data.firstName} ${row.data.lastName} · ${row.data.company}`.slice(0,100),callback_data:`view:${row.id}`}])},
  });
}

type Callback = {id: string; from?: {id?: number}; message?: {message_id?: number; chat?: {id?: number; type?: string}}; data?: string};
export async function handleCallback(token: string, callback: Callback, deps = {
  decide: decideRegistration,
  get: async (id: string) => { const rows = await db()`select data,status from registrations where id=${id}`; return rows[0]; },
  call: telegramCall,
  deliver: deliverApproval,
}) {
  const chat = callback.message?.chat;
  if (!isOrganizer(callback.from?.id,chat?.id,chat?.type)) {
    await deps.call(token,'answerCallbackQuery',{callback_query_id:callback.id,text:'Нет доступа',show_alert:true});
    return;
  }
  const decision = parseDecision(callback.data);
  const view = /^(?:view|email):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(callback.data || '');
  if (!decision && !view) {
    await deps.call(token,'answerCallbackQuery',{callback_query_id:callback.id,text:'Неизвестная команда'});
    return;
  }
  if (decision) {
    const changed = await deps.decide(decision.id,decision.decision);
    if(changed && decision.decision === 'approved') await deps.deliver(decision.id);
  }
  if(view && callback.data?.startsWith('email:')) await deps.deliver(view[1]);
  const row = await deps.get(decision?.id || view![1]);
  // Decisions are durable before the UI is updated. Callback acknowledgement can expire.
  await deps.call(token,'answerCallbackQuery',{callback_query_id:callback.id,text:row ? (decision ? 'Решение сохранено' : 'Заявка') : 'Заявка не найдена'}).catch(() => {});
  if (!row) return;
  if (decision && Number.isSafeInteger(callback.message?.message_id)) {
    await deps.call(token,'editMessageText',{chat_id:chat!.id,message_id:callback.message!.message_id,...registrationCard(row.data as Registration,row.status)}).catch(() => {});
  } else {
    await deps.call(token,'sendMessage',{chat_id:chat!.id,...registrationCard(row.data as Registration,row.status)});
  }
}
