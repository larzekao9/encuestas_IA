// Único lugar donde se arman los proveedores y servicios
import { createAIProvider } from "@/integrations/ai";
import { createWhatsAppProvider } from "@/integrations/whatsapp";
import { createAlertModel } from "@/models/alert.model";
import { createAnalysisModel } from "@/models/analysis.model";
import { createAnalyticsModel } from "@/models/analytics.model";
import { createReportModel } from "@/models/report.model";
import { createOrderModel } from "@/models/order.model";
import { createSurveyModel } from "@/models/survey.model";
import { createUserModel } from "@/models/user.model";
import { createWebhookModel } from "@/models/webhook.model";
import { createAiService } from "@/services/ai.service";
import { createDeliveryIntakeService } from "@/services/delivery-intake.service";
import { createOrderService } from "@/services/order.service";
import { createReportService } from "@/services/report.service";
import { createSurveyFormService } from "@/services/survey-form.service";
import { createSurveyService } from "@/services/survey.service";
import { loadConfig } from "./config";
import { getDb } from "./db";
import { AppError } from "./errors";

export function getContainer() {
  const config = loadConfig();
  const db = getDb();
  const orderModel = createOrderModel(db);
  const surveyModel = createSurveyModel(db);
  const ai = createAiService(createAIProvider(config));
  const analytics = createAnalyticsModel(db);
  const surveys = createSurveyService({
    surveys: surveyModel,
    orders: orderModel,
    ai,
    whatsapp: createWhatsAppProvider(config),
    expiryHours: config.SURVEY_EXPIRY_HOURS,
  });
  return {
    config,
    users: createUserModel(db),
    alerts: createAlertModel(db),
    webhookEvents: createWebhookModel(db),
    analytics,
    analyses: createAnalysisModel(db),
    reports: createReportService({ analytics, ai, saved: createReportModel(db) }),
    surveys,
    surveyForm: createSurveyFormService({ surveys: surveyModel, ai }),
    orders: createOrderService(orderModel, surveys),
    deliveries: createDeliveryIntakeService(orderModel, surveys),
  };
}

export function sessionSecret(): string {
  const secret = loadConfig().SESSION_SECRET;
  if (!secret || secret.length < 32) throw new AppError("Falta SESSION_SECRET (mínimo 32 caracteres)");
  return secret;
}
