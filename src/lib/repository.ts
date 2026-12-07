import { randomUUID, randomBytes, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import type { RegistrationInput } from "./validation";
export type Status = "pending" | "approved" | "rejected";
export type Registration = Omit<RegistrationInput, "website" | "consent"> & {
  id: string;
  status: Status;
  telegramChatId: string | null;
  telegramConnected: boolean;
  emailConfirmationSent: boolean;
  emailDeliveryStatus?: "failed" | "accepted";
  telegramConfirmationSent: boolean;
  createdAt: string;
  updatedAt: string;
  consentAt: string;
  consentVersion: string;
  telegramTokenHash: string;
  telegramTokenExpiresAt: string;
};
let connection: ReturnType<typeof postgres> | undefined;
export function db() {
  if (!process.env.DATABASE_URL) throw new Error("Database not configured");
  return (connection ??= postgres(process.env.DATABASE_URL, {
    max: 3,
    prepare: false,
    connect_timeout: 10,
  }));
}
export function makeRegistration(input: RegistrationInput) {
  const { website, consent, ...data } = input;
  void website;
  void consent;
  const now = new Date().toISOString();
  const token = randomBytes(32).toString("base64url");
  const registration: Registration = {
    ...data,
    id: randomUUID(),
    status: "pending",
    telegramChatId: null,
    telegramConnected: false,
    emailConfirmationSent: false,
    telegramConfirmationSent: false,
    createdAt: now,
    updatedAt: now,
    consentAt: now,
    consentVersion: "event-registration-v1",
    telegramTokenHash: createHash("sha256").update(token).digest("hex"),
    telegramTokenExpiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
  };
  return { registration, token };
}
export async function saveRegistration(input: RegistrationInput) {
  const { registration: r } = makeRegistration(input);
  if (process.env.DATABASE_URL) {
    const sql = db();
    return sql.begin(async tx => {
      const rows = await tx`insert into registrations (id,email,data,status) values (${r.id},${r.email},${sql.json(r)},'pending') on conflict (email) do nothing returning id`;
      if (!rows.length) return undefined;
      await tx`insert into notification_outbox (id,registration_id,channel,event) values (${randomUUID()},${r.id},'telegram','organizer.new') on conflict do nothing`;
      return r.id;
    });
  }
  if (
    process.env.NODE_ENV === "production" ||
    process.env.ALLOW_LOCAL_STORAGE !== "true"
  )
    throw new Error("Storage unavailable");
  const dir = path.join(process.cwd(), ".data", "registrations");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const key = createHash("sha256").update(r.email).digest("hex");
  try {
    await writeFile(path.join(dir, key + ".json"), JSON.stringify(r, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
}
// Shared PostgreSQL limit works across serverless instances; contains no raw IP.
const localLimits = new Map<string, { count: number; until: number }>();
export async function allowRequest(key: string) {
  if (process.env.DATABASE_URL) {
    const sql = db();
    const rows =
      await sql`insert into registration_limits (key,count,expires_at) values (${key},1,now()+interval '15 minutes') on conflict (key) do update set count=case when registration_limits.expires_at<now() then 1 else registration_limits.count+1 end, expires_at=case when registration_limits.expires_at<now() then now()+interval '15 minutes' else registration_limits.expires_at end returning count`;
    return Number(rows[0].count) <= 5;
  }
  const now = Date.now();
  for (const [k, v] of localLimits) if (v.until < now) localLimits.delete(k);
  const v = localLimits.get(key) ?? { count: 0, until: now + 900000 };
  v.count++;
  localLimits.set(key, v);
  return v.count <= 5;
}
