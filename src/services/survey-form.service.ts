import type { SurveyModel } from "@/models/survey.model";
import type { AiService } from "./ai.service";
import { DEFAULT_FORM, readForm, type SurveyForm } from "./survey-form";

export function createSurveyFormService({ surveys, ai }: { surveys: SurveyModel; ai: AiService }) {
  return {
    async get(): Promise<SurveyForm> {
      const stored = await surveys.findForm();
      return stored ? readForm(stored.content) : DEFAULT_FORM;
    },
    save: async (form: SurveyForm) => void (await surveys.saveForm(form)),
    suggestCriterion: (topic: string) => ai.suggestCriterion(topic),
    aiName: ai.model ? `${ai.providerName} (${ai.model})` : ai.providerName,
  };
}

export type SurveyFormService = ReturnType<typeof createSurveyFormService>;
