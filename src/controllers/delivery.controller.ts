import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppError, ValidationError } from "@/lib/errors";
import type { DeliveryIntakeService } from "@/services/delivery-intake.service";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function checkApiKey(received: string | null, expected: string | undefined) {
  if (!expected) throw new AppError("La integración no está configurada", 503);
  if (!received || !timingSafeEqual(digest(received), digest(expected))) throw new AppError("Clave no válida", 401);
}

// Acepta +59171234567, 71234567, 591 71234567, 71-234-567…
export function normalizePhone(value: string) {
  const digits = value.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (/^[67]\d{7}$/.test(digits)) return `+591${digits}`;
  return `+${digits}`;
}

const text = (max: number) => z.string().trim().min(1).max(max);

// Lo que envía el sistema de entregas cuando el distribuidor entrega un pedido.
// Los campos que no se usan (carnet, total, código de producto) se aceptan y se ignoran.
const delivery = z.object({
  codigo: text(60),
  cliente: z.object({
    nombre: text(100),
    telefono: z.string().transform(normalizePhone).pipe(z.string().regex(/^\+\d{8,15}$/, "El teléfono necesita código de país, por ejemplo +59171234567")),
    carnet: z.unknown().optional(),
    // El cliente tiene WhatsApp habilitado salvo que se indique lo contrario
    whatsapp: z.boolean().default(true),
  }),
  distribuidor: text(100).optional(),
  total: z.unknown().optional(),
  productos: z
    .array(
      z.object({
        codigo: z.union([z.string(), z.number()]).optional(),
        nombre: text(150).optional(),
        cantidad: z.coerce.number().int().min(1).max(100_000).default(1),
      }),
    )
    .min(1, "Envíe al menos un producto"),
});

export async function deliveryController(raw: unknown, intake: DeliveryIntakeService) {
  const parsed = delivery.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(
      "Datos del pedido no válidos",
      parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`),
    );
  }
  const { codigo, cliente, distribuidor, productos } = parsed.data;

  // Un producto repetido suma cantidades; sin nombre se usa el código
  const items = new Map<string, number>();
  for (const p of productos) {
    const name = p.nombre ?? (p.codigo !== undefined ? String(p.codigo).trim() : "");
    if (!name) throw new ValidationError("Cada producto necesita nombre o código");
    items.set(name, (items.get(name) ?? 0) + p.cantidad);
  }

  const result = await intake.receive({
    code: codigo,
    customer: { name: cliente.nombre, phone: cliente.telefono, optIn: cliente.whatsapp },
    deliveryPerson: distribuidor ?? null,
    items: [...items].map(([name, quantity]) => ({ name, quantity })),
  });
  return result;
}
