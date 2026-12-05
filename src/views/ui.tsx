"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

export type FormAction = (
  state: { error?: string; message?: string },
  data: FormData,
) => Promise<{ error?: string; message?: string }>;

export function Submit({ children, variant = "primary" }: { children: React.ReactNode; variant?: "primary" | "plain" }) {
  const { pending } = useFormStatus();
  const style = variant === "primary" ? "bg-emerald-700 text-white hover:bg-emerald-800" : "border border-stone-300 bg-white hover:bg-stone-100";
  return (
    <button type="submit" disabled={pending} className={`rounded px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${style}`}>
      {pending ? "Procesando…" : children}
    </button>
  );
}

export function ActionForm({ action, children, className }: { action: FormAction; children: React.ReactNode; className?: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {children}
      {state.error && <p role="alert" className="mt-1 text-sm text-red-700">{state.error}</p>}
      {state.message && <p role="status" className="mt-1 text-sm text-emerald-800">{state.message}</p>}
    </form>
  );
}
