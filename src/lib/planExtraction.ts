export const AI_EXTRACTION_ELIGIBLE_PLANS = [
  "professional",
  "scale",
  "pro",
  "business",
] as const;

export type AiExtractionEligiblePlan = (typeof AI_EXTRACTION_ELIGIBLE_PLANS)[number];

export function planAllowsAiExtraction(plan: string | null | undefined): boolean {
  const normalized = (plan ?? "").toLowerCase();
  return AI_EXTRACTION_ELIGIBLE_PLANS.includes(normalized as AiExtractionEligiblePlan);
}

export function defaultExtractionLimitForPlan(plan: string | null | undefined): number {
  const normalized = (plan ?? "").toLowerCase();
  if (normalized === "scale" || normalized === "business") return 600;
  if (normalized === "professional" || normalized === "pro") return 200;
  return 0;
}
