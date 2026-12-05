type Level = "info" | "warn" | "error";

function write(level: Level, message: string, data?: Record<string, unknown>) {
  console[level](JSON.stringify({ time: new Date().toISOString(), level, message, ...data }));
}

// No registrar teléfonos, nombres ni contenido de mensajes de clientes
export const logger = {
  info: (message: string, data?: Record<string, unknown>) => write("info", message, data),
  warn: (message: string, data?: Record<string, unknown>) => write("warn", message, data),
  error: (message: string, data?: Record<string, unknown>) => write("error", message, data),
};
