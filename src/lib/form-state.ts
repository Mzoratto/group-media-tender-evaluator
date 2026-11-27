/** Result of a server action behind a form (used with useActionState). */
export type FormState = {
  status: "idle" | "saved" | "unchanged" | "error";
  message?: string;
  errors?: Record<string, string>;
  /** On error: what the user typed. React resets a form after its action runs, so fields re-show these. */
  values?: Record<string, string>;
};

export const IDLE: FormState = { status: "idle" };

/** The named text fields of a submitted form, to send back with an error. */
export function submitted(formData: FormData, names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((n) => [n, String(formData.get(n) ?? "")]));
}
