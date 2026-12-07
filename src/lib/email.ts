import nodemailer from 'nodemailer';
import { db } from './repository';
import { event } from './event';
const escape = (s: string) => s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function invitation(name: string) {
 const text = `Здравствуйте, ${name}!\n\nВаше участие в ${event.name} подтверждено.\n\n${event.dateLabel} · ${event.time}\n${event.city}, ${event.venue}\n${event.address}\nМесто на карте: ${event.mapUrl}\n\nЕсли ваши планы изменятся или возникнут вопросы, ответьте на это письмо.\n\nДо встречи!\n${event.organizer}`;
 const html = `<html lang="ru"><body style="margin:0;background:#f5f3ec;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" style="max-width:600px;background:#fff" cellpadding="0" cellspacing="0"><tr><td style="padding:32px;background:#181818;border-top:6px solid #ffcc32;color:#fff"><p>ПЕРСОНАЛЬНОЕ ПРИГЛАШЕНИЕ</p><h1>${escape(event.name)}</h1></td></tr><tr><td style="padding:32px"><p style="white-space:pre-line;line-height:1.7">${escape(text)}</p><a href="${escape(event.mapUrl)}" style="display:inline-block;padding:16px 24px;background:#ffcc32;color:#181818;text-decoration:none;font-weight:bold">Открыть на карте</a></td></tr></table></td></tr></table></body></html>`;
 return {subject:`Ваше участие подтверждено — ${event.name}`,text,html};
}
export async function sendInvitation(to: string, name: string, id: string) {
  const user=process.env.SMTP_USER?.trim();
  const pass=process.env.SMTP_PASSWORD?.replace(/\s/g,'');
  if(!user || !pass) throw new Error('Mail configuration unavailable');
  const transport=nodemailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,
    auth:{user,pass},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:12000,
    logger:false,debug:false,disableFileAccess:true,disableUrlAccess:true});
  try {
    const info=await transport.sendMail({from:{name:event.name,address:user},to,
      messageId:`<event-invitation-${id}@${user.split('@')[1]}>`,...invitation(name)});
    if(!info.accepted?.length) throw new Error('Mail not accepted');
  } finally {transport.close();}
}
export async function deliverApproval(id: string) {
  if(process.env.EMAIL_DELIVERY_ENABLED!=='true') return;
  const sql=db();
  await sql.begin(async tx=>{
    const jobs=await tx`select id,status from notification_outbox where registration_id=${id} and channel='email' and event='registration.approved' for update`;
    if(!jobs.length || jobs[0].status==='sent') return;
    const rows=await tx`select email,data,status from registrations where id=${id} for update`;
    if(!rows.length || rows[0].status!=='approved') return;
    try {
      await sendInvitation(rows[0].email,rows[0].data.firstName,id);
    } catch {
      await tx`update notification_outbox set status='failed',attempts=attempts+1 where id=${jobs[0].id}`;
      await tx`update registrations set data=jsonb_set(data,'{emailDeliveryStatus}','"failed"'::jsonb) where id=${id}`;
      return;
    }
    await tx`update notification_outbox set status='sent',attempts=attempts+1 where id=${jobs[0].id}`;
    await tx`update registrations set data=jsonb_set(jsonb_set(data,'{emailConfirmationSent}','true'::jsonb),'{emailDeliveryStatus}','"accepted"'::jsonb) where id=${id}`;
  });
}
