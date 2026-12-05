import type { Invitation, WhatsAppProvider } from "./types";

// No envía nada: los mensajes se ven en el simulador, desde la base de datos
export class MockWhatsAppProvider implements WhatsAppProvider {
  readonly name = "mock";

  async sendInvitation({ surveyId }: Invitation) {
    return { executionId: `mock-${surveyId}` };
  }

  async sendText() {}

  async handoff() {}
}
