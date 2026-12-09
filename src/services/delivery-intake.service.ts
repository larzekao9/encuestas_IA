// Entrada de entregas desde el sistema externo (DMS): al llegar un pedido entregado
// se registra y se dispara la encuesta, igual que al pulsar "Entregado" en el panel.
import type { IngestedOrder, OrderModel } from "@/models/order.model";
import type { SurveyService } from "./survey.service";

export type IncomingDelivery = IngestedOrder;

export function createDeliveryIntakeService(orders: OrderModel, surveys: SurveyService) {
  return {
    // Repetir el mismo código no crea otro pedido ni otra encuesta
    async receive(input: IncomingDelivery) {
      let order = await orders.findByCode(input.code);
      let created = !order;
      if (!order) {
        try {
          order = await orders.ingestDelivered(input);
        } catch (error) {
          // Dos avisos del mismo pedido a la vez: gana el primero
          order = await orders.findByCode(input.code);
          if (!order) throw error;
          created = false;
        }
      }
      return { orderId: order.id, created, survey: await surveys.dispatch(order.id) };
    },
  };
}

export type DeliveryIntakeService = ReturnType<typeof createDeliveryIntakeService>;
