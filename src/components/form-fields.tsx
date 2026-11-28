import type { InputHTMLAttributes } from "react";

// Field helpers shared by the full-page forms (tender setup, contracts): stable ids per form, errors tied to their
// field with aria-describedby, labels in the small-caps style.

/** Ids and errors for the fields of one form. */
export type Ctx = { base: string; errors: Record<string, string> };
export const fieldId = (ctx: Ctx, name: string) => `${ctx.base}-${name.replace(/[^a-zA-Z0-9]+/g, "-")}`;
export const describedBy = (ctx: Ctx, name: string, hint?: string) =>
  [ctx.errors[name] ? `${fieldId(ctx, name)}-err` : null, hint ?? null].filter(Boolean).join(" ") || undefined;

export function FieldError({ ctx, name }: { ctx: Ctx; name: string }) {
  if (!ctx.errors[name]) return null;
  return (
    <p id={`${fieldId(ctx, name)}-err`} className="text-xs font-bold text-danger">
      {ctx.errors[name]}
    </p>
  );
}

export function TextField({
  ctx,
  name,
  label,
  value,
  onChange,
  hint,
  className = "",
  ...rest
}: { ctx: Ctx; name: string; label: string; value: string; onChange: (s: string) => void; hint?: string; className?: string } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value" | "name" | "id"
>) {
  const hintId = hint ? `${fieldId(ctx, name)}-hint` : undefined;
  return (
    <div className={`space-y-1 ${className}`}>
      <label htmlFor={fieldId(ctx, name)} className="label-caps block text-muted">
        {label}
      </label>
      <input
        id={fieldId(ctx, name)}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={ctx.errors[name] ? true : undefined}
        aria-describedby={describedBy(ctx, name, hintId)}
        className="field"
        {...rest}
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      <FieldError ctx={ctx} name={name} />
    </div>
  );
}
