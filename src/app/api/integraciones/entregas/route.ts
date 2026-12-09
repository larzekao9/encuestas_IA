import { checkApiKey, deliveryController } from "@/controllers/delivery.controller";
import { getContainer } from "@/lib/container";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

// El sistema de entregas llama aquí cuando el distribuidor entrega un pedido
export async function POST(request: Request) {
  try {
    const { config, deliveries } = getContainer();
    checkApiKey(request.headers.get("x-api-key"), config.INTEGRATION_API_KEY);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("El cuerpo debe ser JSON", 400);
    }
    const { orderId, created, survey } = await deliveryController(body, deliveries);
    return Response.json({ ok: true, pedidoId: orderId, creado: created, encuesta: survey }, { status: created ? 201 : 200 });
  } catch (error) {
    if (error instanceof AppError) {
      return Response.json({ ok: false, error: error.message, detalles: error.details }, { status: error.status });
    }
    logger.error("Fallo al recibir una entrega", { error: (error as Error).message });
    return Response.json({ ok: false, error: "Error interno" }, { status: 500 });
  }
}
