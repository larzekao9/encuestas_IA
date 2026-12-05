export interface Choice {
  id: string;
  title: string; // máximo 24 caracteres
}

export interface WhatsAppProvider {
  readonly name: "mock" | "kapso";
  // true: la encuesta se pregunta en el chat, una pregunta por mensaje
  readonly collectsByChat: boolean;
  sendInvitation(phone: string, text: string, surveyId: string): Promise<{ executionId?: string; trackingId?: string }>;
  sendText(phone: string, text: string): Promise<void>;
  sendChoices(phone: string, text: string, choices: Choice[]): Promise<void>;
  handoff(executionId: string | null, reason: string): Promise<void>;
}
