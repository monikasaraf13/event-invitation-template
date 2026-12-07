import { z } from "zod";
export const interestNames = [
  "AdTech",
  "Big Data",
  "B2B",
  "Apps & Gaming",
  "BuildX",
  "Cloud",
] as const;
const required = z
  .string()
  .trim()
  .min(1, "Заполните поле")
  .max(120, "Не более 120 символов");
export const registrationSchema = z.object({
  firstName: required,
  lastName: required,
  company: required,
  jobTitle: required,
  email: z
    .string()
    .trim()
    .email("Укажите корректный email")
    .max(254)
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,25}$/, "Укажите корректный телефон")
    .refine((v) => v.replace(/\D/g, "").length >= 7, "Не менее 7 цифр"),
  telegramUsername: z
    .string()
    .trim()
    .max(33)
    .refine(
      (v) => !v || /^@?[a-zA-Z0-9_]{5,32}$/.test(v),
      "Укажите username, например @username",
    )
    .default(""),
  interests: z.array(z.enum(interestNames)).max(6).default([]),
  consent: z.literal(true, {
    error: "Необходимо согласие на обработку данных",
  }),
  website: z.string().max(0).optional(),
});
export type RegistrationInput = z.infer<typeof registrationSchema>;
