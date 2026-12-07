import type { WhatsAppProvider } from "./types";

// No envía nada: los mensajes se ven en el simulador, desde la base de datos
export class MockWhatsAppProvider implements WhatsAppProvider {
  readonly name = "mock";
  readonly collectsByChat = false;
  readonly supportsFlow = false;

  async sendInvitation(_phone: string, _text: string, surveyId: string) {
    return { executionId: `mock-${surveyId}` };
  }

  async sendText() {}

  async sendChoices() {}

  async sendFlow() {}

  async handoff() {}
}
