import type { OrderStatus } from "@/generated/prisma/client";
import { ValidationError } from "@/lib/errors";
import type { OrderModel } from "@/models/order.model";
import type { DispatchResult, SurveyService } from "./survey.service";

export interface NewOrder {
  customerId?: string;
  newCustomer?: { name: string; phone: string; whatsappOptIn: boolean };
  deliveryPersonId: string;
  // El primero es el producto principal
  items: { productId: string; quantity: number }[];
}

// Desde qué estados se puede llegar a cada uno
const ALLOWED_FROM: Record<Exclude<OrderStatus, "PENDING">, OrderStatus[]> = {
  IN_TRANSIT: ["PENDING"],
  DELIVERED: ["PENDING", "IN_TRANSIT"],
};

export function createOrderService(orders: OrderModel, surveys: SurveyService) {
  return {
    list: () => orders.list(),
    options: () => orders.options(),

    async create(input: NewOrder) {
      if (!input.items.length) throw new ValidationError("Agregue al menos un producto");
      if (new Set(input.items.map((i) => i.productId)).size !== input.items.length) {
        throw new ValidationError("Hay un producto repetido en el pedido");
      }

      let customer;
      if (input.newCustomer) {
        const { name, phone, whatsappOptIn } = input.newCustomer;
        if (await orders.findCustomerByPhone(phone)) {
          throw new ValidationError("Ya existe un cliente con ese teléfono: elíjalo de la lista");
        }
        customer = { create: { name, phone, whatsappOptIn, optInAt: whatsappOptIn ? new Date() : null } };
      } else if (input.customerId) {
        customer = { connect: { id: input.customerId } };
      } else {
        throw new ValidationError("Elija un cliente o registre uno nuevo");
      }

      return orders.create({
        code: `PED-${Date.now().toString(36).toUpperCase()}`,
        customer,
        deliveryPerson: { connect: { id: input.deliveryPersonId } },
        items: {
          create: input.items.map((item, i) => ({
            quantity: item.quantity,
            isPrimary: i === 0,
            product: { connect: { id: item.productId } },
          })),
        },
      });
    },

    async markInTransit(orderId: string) {
      await orders.changeStatus(orderId, ALLOWED_FROM.IN_TRANSIT, { status: "IN_TRANSIT" });
    },

    // Repetir el clic no duplica la encuesta
    async markDelivered(orderId: string): Promise<DispatchResult> {
      await orders.changeStatus(orderId, ALLOWED_FROM.DELIVERED, {
        status: "DELIVERED",
        deliveredAt: new Date(),
      });
      return surveys.dispatch(orderId);
    },
  };
}
