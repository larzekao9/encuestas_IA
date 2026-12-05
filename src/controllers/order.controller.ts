import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import type { createOrderService } from "@/services/order.service";

type Orders = ReturnType<typeof createOrderService>;

const empty = (v: unknown) => (v === "" || v === null ? undefined : v);
const id = z.string().min(1);

const form = z.object({
  customerId: z.preprocess(empty, z.string().optional()),
  name: z.preprocess(empty, z.string().trim().min(3, "Nombre demasiado corto").max(100).optional()),
  phone: z.preprocess(
    (v) => empty(typeof v === "string" ? v.replace(/[\s-]/g, "") : v),
    z.string().regex(/^\+\d{8,15}$/, "El teléfono va con código de país, por ejemplo +59171234567").optional(),
  ),
  optIn: z.preprocess((v) => v === "on", z.boolean()),
  deliveryPersonId: z.string().min(1, "Elija un repartidor"),
  items: z
    .array(z.object({ productId: id, quantity: z.coerce.number().int().min(1).max(10_000) }))
    .min(1, "Agregue al menos un producto"),
});

export async function createOrderController(data: FormData, orders: Orders) {
  const productIds = data.getAll("productId").map(String);
  const quantities = data.getAll("quantity").map(String);
  const parsed = form.safeParse({
    ...Object.fromEntries(data),
    items: productIds
      .map((productId, i) => ({ productId, quantity: quantities[i] }))
      .filter((item) => item.productId),
  });
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join(". "));
  }
  const { customerId, name, phone, optIn, deliveryPersonId, items } = parsed.data;
  if (!customerId && !(name && phone)) {
    throw new ValidationError("Elija un cliente o complete nombre y teléfono del nuevo");
  }
  return orders.create({
    customerId,
    newCustomer: customerId ? undefined : { name: name!, phone: phone!, whatsappOptIn: optIn },
    deliveryPersonId,
    items,
  });
}

const DELIVERY_MESSAGES = {
  sent: "Pedido entregado. La encuesta fue enviada.",
  already_sent: "Este pedido ya tenía su encuesta: no se envió otra.",
  no_consent: "Pedido entregado. No se envió encuesta: el cliente no aceptó WhatsApp.",
  failed: "Pedido entregado, pero la encuesta no se pudo enviar.",
} as const;

export async function changeStatusController(orderId: unknown, status: unknown, orders: Orders) {
  const parsed = z.object({ orderId: id, status: z.enum(["IN_TRANSIT", "DELIVERED"]) })
    .safeParse({ orderId, status });
  if (!parsed.success) throw new ValidationError("Solicitud no válida");
  if (parsed.data.status === "IN_TRANSIT") {
    await orders.markInTransit(parsed.data.orderId);
    return "Pedido en camino.";
  }
  return DELIVERY_MESSAGES[await orders.markDelivered(parsed.data.orderId)];
}
