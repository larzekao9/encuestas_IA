export interface Invitation {
  surveyId: string;
  phone: string;
  customerName: string;
  orderCode: string;
  productName: string;
  productQuestion: string;
}

export interface WhatsAppProvider {
  readonly name: "mock" | "kapso";
  sendInvitation(invitation: Invitation): Promise<{ executionId?: string; trackingId?: string }>;
  sendText(phone: string, text: string): Promise<void>;
  handoff(executionId: string | null, reason: string): Promise<void>;
}
