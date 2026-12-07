import { createHash } from "node:crypto";
import { registrationSchema } from "@/lib/validation";
import { saveRegistration, allowRequest } from "@/lib/repository";
import { notifyOrganizer } from "@/lib/telegram-admin";
export const runtime = "nodejs";
function reply(message: string, status: number) {
  return Response.json(
    { message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(status === 429 ? { "Retry-After": "900" } : {}),
      },
    },
  );
}
export async function POST(request: Request) {
  const origin =
    process.env.APP_ORIGIN ||
    (process.env.NODE_ENV !== "production"
      ? new URL(request.url).origin
      : undefined);
  if (!origin)
    return reply("Приём заявок временно недоступен. Попробуйте позже.", 503);
  if (request.headers.get("origin") !== origin)
    return reply("Недопустимый источник запроса.", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return reply("Неверный формат запроса.", 415);
  try {
    const reader = request.body?.getReader();
    if (!reader) return reply("Заполните форму.", 400);
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return reply("Слишком большой запрос.", 413);
      }
      chunks.push(value);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return reply("Неверный формат данных.", 400);
    }
    const parsed = registrationSchema.safeParse(payload);
    if (!parsed.success)
      return reply("Проверьте поля формы и согласие на обработку данных.", 400);
    // Trust forwarding headers only behind Vercel or a proxy that overwrites them.
    const address =
      request.headers.get("x-vercel-forwarded-for") ||
      request.headers.get("x-forwarded-for") ||
      "local";
    const key = createHash("sha256")
      .update(address.split(",")[0].trim())
      .digest("hex");
    if (!(await allowRequest(key)))
      return reply("Слишком много заявок. Повторите через 15 минут.", 429);
    const id = await saveRegistration(parsed.data);
    // A Telegram outage must not turn a successfully saved registration into an error.
    if (id) await notifyOrganizer(id).catch(() => {});
    return Response.json(
      { ok: true },
      { status: 202, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return reply("Не удалось сохранить заявку. Попробуйте позже.", 503);
  }
}
