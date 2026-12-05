import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import type { AlertModel } from "@/models/alert.model";

const form = z.object({
  id: z.string().min(1),
  status: z.enum(["OPEN", "IN_PROGRESS", "CLOSED"]),
  assigneeId: z.string().transform((v) => v || null),
  notes: z.string().trim().max(2000).transform((v) => v || null),
});

export async function updateAlertController(data: FormData, alerts: AlertModel) {
  const parsed = form.safeParse(Object.fromEntries(data));
  if (!parsed.success) throw new ValidationError("Datos de la alerta no válidos");
  const { id, ...values } = parsed.data;
  await alerts.update(id, values);
  return "Alerta actualizada.";
}
