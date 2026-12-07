export interface Choice {
  id: string;
  title: string; // máximo 24 caracteres
}

// Formulario nativo de WhatsApp (Flow): se abre con un botón y se responde de una vez
export interface FlowMessage {
  body: string;
  cta: string;
  // Identifica la encuesta cuando llega la respuesta
  token: string;
  screen: string;
  data: Record<string, unknown>;
}

export interface WhatsAppProvider {
  readonly name: "mock" | "kapso";
  // true: la encuesta se pregunta en el chat, una pregunta por mensaje
  readonly collectsByChat: boolean;
  // true: la encuesta se envía como formulario (Flow) en vez de pregunta por pregunta
  readonly supportsFlow: boolean;
  sendInvitation(phone: string, text: string, surveyId: string): Promise<{ executionId?: string; trackingId?: string }>;
  sendText(phone: string, text: string): Promise<void>;
  sendChoices(phone: string, text: string, choices: Choice[]): Promise<void>;
  sendFlow(phone: string, flow: FlowMessage): Promise<void>;
  handoff(executionId: string | null, reason: string): Promise<void>;
}
