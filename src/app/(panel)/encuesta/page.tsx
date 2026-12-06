import { saveSurveyForm, suggestCriterion } from "@/app/actions/survey-form";
import { requireUser } from "@/app/auth";
import { getContainer } from "@/lib/container";
import { DEFAULT_FORM } from "@/services/survey-form";
import { SurveyFormView } from "@/views/survey-form-view";

export default async function Page() {
  await requireUser();
  const { surveyForm } = getContainer();
  return (
    <SurveyFormView
      initial={await surveyForm.get()}
      original={DEFAULT_FORM}
      aiName={surveyForm.aiName}
      save={saveSurveyForm}
      suggest={suggestCriterion}
    />
  );
}
