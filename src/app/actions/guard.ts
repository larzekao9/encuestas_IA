import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

export interface ActionState {
  error?: string;
  message?: string;
}

// Convierte errores en un mensaje para el formulario, sin exponer detalles internos
export async function guard(work: () => Promise<string | void>): Promise<ActionState> {
  try {
    return { message: (await work()) || undefined };
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    logger.error("Error inesperado", { error: (error as Error).message });
    return { error: "Ocurrió un error. Intente de nuevo." };
  }
}
