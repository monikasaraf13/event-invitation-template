import { test } from "node:test";
import assert from "node:assert/strict";
import { registrationSchema } from "../src/lib/validation";
import { makeRegistration } from "../src/lib/repository";
const valid = {
  firstName: "Анна",
  lastName: "Тест",
  company: "Агентство",
  jobTitle: "Директор",
  email: "ANNA@example.com",
  phone: "+998 90 123 45 67",
  telegramUsername: "@anna_test",
  interests: ["AdTech"],
  consent: true,
};
test("normalizes email and accepts Russian names", () => {
  assert.equal(registrationSchema.parse(valid).email, "anna@example.com");
});
test("requires consent, valid contact details and known interests", () => {
  for (const patch of [
    { consent: false },
    { email: "bad" },
    { phone: "abc" },
    { firstName: "" },
    { interests: ["Unknown"] },
    { telegramUsername: "bad name" },
    { website: "bot" },
  ])
    assert.equal(
      registrationSchema.safeParse({ ...valid, ...patch }).success,
      false,
    );
});
test("new applications are pending; tokens are unique and stored hashed", () => {
  const input = registrationSchema.parse(valid);
  const a = makeRegistration(input),
    b = makeRegistration(input);
  assert.equal(a.registration.status, "pending");
  assert.equal(a.registration.emailConfirmationSent, false);
  assert.equal(a.registration.telegramConnected, false);
  assert.notEqual(a.token, b.token);
  assert.notEqual(a.token, a.registration.telegramTokenHash);
  assert.equal(a.registration.telegramTokenHash.length, 64);
  assert.ok(a.registration.consentAt);
});
