import { randomUUID } from "node:crypto";
import { db } from "./repository";
// Server-only service seam. No public admin endpoint exists. Authenticate and
// authorize an administrator in the future route BEFORE calling this function.
export async function decideRegistration(
  id: string,
  decision: "approved" | "rejected",
) {
  const sql = db();
  return sql.begin(async (tx) => {
    const rows =
      await tx`update registrations set status=${decision},updated_at=now(), data=jsonb_set(jsonb_set(data,'{status}',to_jsonb(${decision}::text)),'{updatedAt}',to_jsonb(now())) where id=${id} and status='pending' returning id`;
    if (!rows.length) return false;
    if (decision === "approved")
      for (const channel of ["email", "telegram"])
        await tx`insert into notification_outbox (id,registration_id,channel,event) values (${randomUUID()},${id},${channel},'registration.approved') on conflict do nothing`;
    return true;
  });
}
export interface ConfirmationProvider {
  send(input: {
    registrationId: string;
    idempotencyKey: string;
  }): Promise<{ providerMessageId: string }>;
}
// Future workers implement this interface; only set confirmationSent after
// provider acknowledgement. Telegram jobs wait until telegramConnected=true.
