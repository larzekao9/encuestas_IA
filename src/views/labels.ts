export const ORDER_STATUS = { PENDING: "Pendiente", IN_TRANSIT: "En camino", DELIVERED: "Entregado" } as const;

export const SURVEY_STATUS = {
  PENDING_SEND: "Por enviar",
  SENT: "Enviada",
  ANSWERED: "Respondida",
  FOLLOW_UP: "En repregunta",
  COMPLETED: "Completada",
  EXPIRED: "Vencida",
  SEND_FAILED: "Falló el envío",
} as const;

export const SEVERITY = { LOW: "Baja", MEDIUM: "Media", HIGH: "Alta" } as const;
export const SENTIMENT = { POSITIVE: "Positivo", NEUTRAL: "Neutro", NEGATIVE: "Negativo" } as const;
export const ALERT_STATUS = { OPEN: "Abierta", IN_PROGRESS: "En atención", CLOSED: "Cerrada" } as const;

export const formatDate = (date: Date) =>
  new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeStyle: "short", timeZone: "America/La_Paz" }).format(date);
