import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { POST } from "../src/app/api/registrations/route";
const input = {
  firstName: "Анна",
  lastName: "Тест",
  company: "QA",
  jobTitle: "Директор",
  email: "qa@example.com",
  phone: "+998901234567",
  consent: true,
  interests: ["AdTech"],
};
function request(body: unknown = input, origin = "http://localhost:3000") {
  return new Request("http://localhost:3000/api/registrations", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "x-forwarded-for": "192.0.2.50",
    },
    body: JSON.stringify(body),
  });
}
test("API: origin, validation, durable save, duplicates, rate limiting, production fail closed", async () => {
  const cwd = process.cwd();
  const dir = await mkdtemp(path.join(tmpdir(), "example-api-"));
  process.chdir(dir);
  const old = { ...process.env };
  process.env.APP_ORIGIN = "http://localhost:3000";
  process.env.ALLOW_LOCAL_STORAGE = "true";
  delete process.env.DATABASE_URL;
  Object.assign(process.env, { NODE_ENV: "test" });
  try {
    assert.equal(
      (await POST(request(input, "http://untrusted.example"))).status,
      403,
    );
    assert.equal(
      (await POST(request({ ...input, consent: false }))).status,
      400,
    );
    assert.equal((await POST(request())).status, 202);
    assert.equal((await POST(request())).status, 202);
    const files = await readdir(path.join(dir, ".data/registrations"));
    assert.equal(files.length, 1);
    const saved = JSON.parse(
      await readFile(path.join(dir, ".data/registrations", files[0]), "utf8"),
    );
    assert.equal(saved.status, "pending");
    assert.equal(saved.email, "qa@example.com");
    for (let i = 0; i < 3; i++)
      assert.equal((await POST(request())).status, 202);
    assert.equal((await POST(request())).status, 429);
    Object.assign(process.env, { NODE_ENV: "production" });
    const prod = new Request("http://localhost:3000/api/registrations", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": "192.0.2.51",
      },
      body: JSON.stringify(input),
    });
    assert.equal((await POST(prod)).status, 503);
  } finally {
    process.chdir(cwd);
    process.env = old;
  }
});
