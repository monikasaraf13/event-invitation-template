"use client";
import { event } from "@/lib/event";
import { useRef, useState, useEffect } from "react";
import { interestNames, registrationSchema } from "@/lib/validation";
const fields = [
  ["firstName", "Имя", "text", "given-name"],
  ["lastName", "Фамилия", "text", "family-name"],
  ["company", "Компания", "text", "organization"],
  ["jobTitle", "Должность", "text", "organization-title"],
  ["email", "Рабочий email", "email", "email"],
  ["phone", "Телефон", "tel", "tel"],
  ["telegramUsername", "Telegram username", "text", "off"],
];
export function Registration() {
  const [state, setState] = useState<"idle" | "loading" | "error" | "success">(
    "idle",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const success = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state === "success" && success.current) {
      success.current.focus({ preventScroll: true });
      success.current.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }, [state]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "loading") return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const input = {
      ...Object.fromEntries(data),
      interests: data.getAll("interests"),
      consent: data.get("consent") === "on",
    };
    const parsed = registrationSchema.safeParse(input);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((i) => {
        errs[String(i.path[0])] = i.message;
      });
      setErrors(errs);
      setState("idle");
      (form.elements.namedItem(Object.keys(errs)[0]) as HTMLElement)?.focus();
      return;
    }
    setErrors({});
    setState("loading");
    try {
      const response = await fetch("/api/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.message || "Не удалось отправить заявку. Попробуйте ещё раз.",
        );
      setState("success");
      void 0;
    } catch (err) {
      setState("error");
      setMessage(
        err instanceof Error && err.name === "TimeoutError"
          ? "Ответ задерживается. Попробуйте отправить заявку ещё раз."
          : err instanceof TypeError
            ? "Ошибка соединения. Попробуйте ещё раз."
            : err instanceof Error
              ? err.message
              : "Ошибка соединения. Попробуйте ещё раз.",
      );
    }
  }
  if (state === "success")
    return (
      <div className="success-panel" role="status" tabIndex={-1} ref={success}>
        <span className="success-icon">✓</span>
        <p className="eyebrow">ЗАЯВКА ПОЛУЧЕНА</p>
        <h3>Спасибо за интерес к {event.name}!</h3>
        <p>
          Ваша заявка на рассмотрении. Если участие будет подтверждено, мы отправим
          на указанный email персональное приглашение с деталями встречи.
        </p>
        <p>
          Письмо придёт от {event.senderEmail}. Чтобы не пропустить
          приглашение, проверяйте также папку «Спам».
        </p>

      </div>
    );
  return (
    <form
      onSubmit={submit}
      noValidate
      className="registration-form"
      aria-busy={state === "loading"}
    >
      <div className="form-grid">
        {fields.map(([name, label, type, auto]) => (
          <div key={name} className={name === "telegramUsername" ? "wide" : ""}>
            <label htmlFor={name}>
              {label}
              {name !== "telegramUsername" ? " *" : ""}
            </label>
            <input
              id={name}
              name={name}
              type={type}
              autoComplete={auto}
              required={name !== "telegramUsername"}
              maxLength={name === "email" ? 254 : 120}
              placeholder={
                name === "phone"
                  ? "+998"
                  : name === "telegramUsername"
                    ? "@username"
                    : undefined
              }
              aria-invalid={!!errors[name]}
              aria-describedby={errors[name] ? name + "-error" : undefined}
            />
            {errors[name] && (
              <p id={name + "-error"} className="field-error">
                {errors[name]}
              </p>
            )}
          </div>
        ))}
      </div>
      <div className="honeypot" aria-hidden="true">
        <label>
          Оставьте пустым
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <fieldset>
        <legend>
          Направления интереса <span>Можно выбрать несколько</span>
        </legend>
        <div className="interest-list">
          {interestNames.map((name) => (
            <label key={name}>
              <input type="checkbox" name="interests" value={name} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="consent">
        <input
          type="checkbox"
          name="consent"
          required
          aria-invalid={!!errors.consent}
          aria-describedby={errors.consent ? "consent-error" : undefined}
        />
        <span>
          Я соглашаюсь на обработку персональных данных для целей регистрации и
          коммуникации по мероприятию.
        </span>
      </label>
      {errors.consent && (
        <p className="field-error" id="consent-error">
          {errors.consent}
        </p>
      )}
      {state === "error" && (
        <p className="field-error" role="alert">
          {message}
        </p>
      )}
      <button className="button submit" disabled={state === "loading"}>
        {state === "loading" ? "Отправляем…" : "Отправить заявку"}
        <span>↗</span>
      </button>
      <p className="form-note">Заявка не является подтверждением участия.</p>
    </form>
  );
}
