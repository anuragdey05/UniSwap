import { useId } from "react";

type Extra = { label: string; hint?: string; error?: string };

function Shell({ id, label, hint, error, children }: Extra & { id: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="error-text" id={`${id}-error`}>{error}</p>}
    </div>
  );
}

const describe = (id: string, { hint, error }: Extra) =>
  [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

export function TextField({ label, hint, error, ...props }: Extra & React.ComponentProps<"input">) {
  const id = useId();
  return (
    <Shell {...{ id, label, hint, error }}>
      <input id={id} className="input" aria-invalid={Boolean(error)} aria-describedby={describe(id, { label, hint, error })} {...props} />
    </Shell>
  );
}

export function MoneyField({ label, hint, error, ...props }: Extra & React.ComponentProps<"input">) {
  const id = useId();
  return (
    <Shell {...{ id, label, hint, error }}>
      <div className="money">
        <span aria-hidden="true">₹</span>
        <input id={id} className="input num" inputMode="decimal" autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={describe(id, { label, hint, error })} {...props} />
      </div>
    </Shell>
  );
}

export function TextArea({ label, hint, error, ...props }: Extra & React.ComponentProps<"textarea">) {
  const id = useId();
  return (
    <Shell {...{ id, label, hint, error }}>
      <textarea id={id} className="input" aria-invalid={Boolean(error)} aria-describedby={describe(id, { label, hint, error })} {...props} />
    </Shell>
  );
}

export function SelectField({ label, hint, error, children, ...props }: Extra & React.ComponentProps<"select">) {
  const id = useId();
  return (
    <Shell {...{ id, label, hint, error }}>
      <select id={id} className="input" aria-invalid={Boolean(error)} aria-describedby={describe(id, { label, hint, error })} {...props}>{children}</select>
    </Shell>
  );
}
