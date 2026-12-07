import { useEffect, useMemo, useState } from "react";
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from "react-router-dom";
import { AuthBranding } from "@/components/auth/AuthBranding";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Loader2, Eye, EyeOff, Check, ArrowLeft, X, Zap } from "@/lib/icons";
import logo from "@/assets/logo.png";
import { PLAN_PRICE_IDS, type PlanSlug } from "@/lib/plans";

type PlanFeature = {
  label: string;
  included: boolean;
  highlight: boolean;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PLAN_SLUGS: PlanSlug[] = ["starter", "professional", "scale"];

function isPlanSlug(value: string | null): value is PlanSlug {
  return value === "starter" || value === "professional" || value === "scale";
}

function planIncludesAi(slug: PlanSlug): boolean {
  return slug === "professional" || slug === "scale";
}

export default function Signup() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedPlanSlug, setSelectedPlanSlug] = useState<PlanSlug | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const p = params.get("plan");
    return isPlanSlug(p) ? p : null;
  });
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const plans = useMemo(
    () =>
      PLAN_SLUGS.map((slug) => {
        const includesAi = planIncludesAi(slug);
        const features: PlanFeature[] = [
          { label: t(`auth.signup.plans.${slug}.feature1`), included: true, highlight: false },
          { label: t(`auth.signup.plans.${slug}.feature2`), included: true, highlight: false },
          { label: t(`auth.signup.plans.${slug}.feature3`), included: true, highlight: includesAi },
          { label: t(`auth.signup.plans.${slug}.feature4`), included: includesAi, highlight: includesAi },
        ];
        return {
          slug,
          name: t(`auth.signup.plans.${slug}.name`),
          priceLabel: t(`auth.signup.plans.${slug}.price`),
          badge: slug === "professional" ? t("auth.signup.plans.professional.badge") : null,
          includesAi,
          features,
        };
      }),
    [t],
  );

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.slug === selectedPlanSlug) ?? null,
    [plans, selectedPlanSlug],
  );

  useEffect(() => {
    const planParam = searchParams.get("plan");
    if (isPlanSlug(planParam)) {
      setSelectedPlanSlug(planParam);
    }
  }, [searchParams]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("canceled") !== "true") return;
    params.delete("canceled");
    const q = params.toString();
    window.history.replaceState({}, "", q ? `/signup?${q}` : "/signup");
    toast({
      title: t("auth.signup.paymentCanceledTitle"),
      description: t("auth.signup.paymentCanceledDescription"),
    });
  }, [toast, t]);

  const passwordOk = password.length >= 8;
  const passwordsMatch = password === confirmPassword && confirmPassword.length > 0;
  const emailOk = EMAIL_REGEX.test(email.trim());

  const canAdvanceStep1 =
    fullName.trim().length > 0 && email.trim().length > 0 && passwordOk && passwordsMatch && emailOk;

  const validateStep1 = (): boolean => {
    if (!fullName.trim()) {
      toast({ title: t("auth.signup.nameRequired"), description: t("auth.signup.nameRequiredDescription"), variant: "destructive" });
      return false;
    }
    if (!email.trim()) {
      toast({ title: t("auth.signup.emailRequired"), description: t("auth.signup.emailRequiredDescription"), variant: "destructive" });
      return false;
    }
    if (!emailOk) {
      toast({ title: t("auth.signup.invalidEmail"), description: t("auth.signup.invalidEmailDescription"), variant: "destructive" });
      return false;
    }
    if (!passwordOk) {
      toast({
        title: t("auth.signup.passwordShortTitle"),
        description: t("auth.signup.passwordShortDescription"),
        variant: "destructive",
      });
      return false;
    }
    if (!passwordsMatch) {
      toast({ title: t("auth.signup.passwordMismatch"), description: t("auth.signup.passwordMismatchDescription"), variant: "destructive" });
      return false;
    }
    return true;
  };

  const handleStep1Continue = () => {
    if (!canAdvanceStep1 && !validateStep1()) return;
    if (!canAdvanceStep1) return;

    if (selectedPlanSlug) {
      void handleCheckout();
      return;
    }
    setStep(2);
  };

  const goToStep2 = handleStep1Continue;

  const handleCheckout = async () => {
    if (!selectedPlanSlug) return;

    const priceId = PLAN_PRICE_IDS[selectedPlanSlug];
    setLoading(true);

    try {
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
        },
      });

      if (signUpError) {
        const msg = signUpError.message?.toLowerCase() ?? "";
        const likelyDuplicate =
          msg.includes("already") || msg.includes("registered") || msg.includes("exists") || signUpError.status === 422;

        if (likelyDuplicate) {
          toast({
            title: t("auth.signup.emailExists"),
            description: (
              <span>
                <Link to="/login" className="font-medium text-primary underline">
                  {t("auth.signup.signInLink")}
                </Link>{" "}
                {t("auth.signup.emailExistsOr")}
              </span>
            ),
            variant: "destructive",
          });
        } else {
          toast({
            title: t("auth.signup.createError"),
            description: signUpError.message,
            variant: "destructive",
          });
        }
        setLoading(false);
        return;
      }

      const newUser = signUpData.user;
      if (!newUser?.id) {
        toast({
          title: t("auth.signup.cannotContinue"),
          description: t("auth.signup.cannotContinueDescription"),
          variant: "destructive",
        });
        setLoading(false);
        return;
      }

      const { data: checkoutData, error: fnError } = await supabase.functions.invoke("create-checkout-session", {
        body: {
          priceId,
          userId: newUser.id,
          email: email.trim(),
        },
      });

      if (fnError) {
        toast({
          title: t("auth.signup.checkoutError"),
          description: fnError.message,
          variant: "destructive",
        });
        setLoading(false);
        return;
      }

      const url = checkoutData && typeof checkoutData === "object" && "url" in checkoutData ? (checkoutData as { url?: string }).url : undefined;
      if (!url || typeof url !== "string") {
        toast({
          title: t("auth.signup.checkoutError"),
          description:
            checkoutData && typeof checkoutData === "object" && "error" in checkoutData
              ? String((checkoutData as { error?: unknown }).error)
              : t("auth.signup.invalidServerResponse"),
          variant: "destructive",
        });
        setLoading(false);
        return;
      }

      window.location.href = url;
    } catch (e) {
      toast({
        title: t("auth.signup.unexpectedError"),
        description: e instanceof Error ? e.message : t("auth.signup.tryAgain"),
        variant: "destructive",
      });
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:flex lg:w-[42%] xl:w-[44%] bg-primary">
        <AuthBranding />
      </div>

      <div className="w-full lg:w-[58%] xl:w-[56%] flex items-center justify-center p-4 sm:p-6 lg:px-10 lg:py-6">
        <div className={cn("w-full", step === 1 ? "max-w-3xl" : "max-w-5xl")}>
          <div className="lg:hidden flex flex-col items-center text-center mb-5">
            <div className="flex items-center justify-center rounded-lg">
              <img src={logo} alt="Swiftwapdrive" className="h-9 w-9 rounded-lg text-primary-foreground" />
            </div>
            <h1 className="text-lg font-bold">{t("common.appName")}</h1>
            <p className="text-xs text-muted-foreground">{t('header.tagline')}</p>
          </div>

          {!selectedPlanSlug && (
            <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
              <span className={cn("font-medium", step === 1 ? "text-foreground" : "")}>{t("auth.signup.stepAccount")}</span>
              <span aria-hidden>→</span>
              <span className={cn("font-medium", step === 2 ? "text-foreground" : "")}>{t("auth.signup.stepPlan")}</span>
            </div>
          )}

          <Card className="border-0 shadow-none lg:shadow-md lg:border">
            {step === 1 ? (
              <>
                <CardHeader className="space-y-1 pb-4 pt-6 px-6 sm:px-8">
                  <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <CardTitle className="text-2xl font-bold tracking-tight">
                        {t("auth.createAccount")}
                      </CardTitle>
                      <CardDescription className="text-sm">
                        {selectedPlan
                          ? t("auth.signup.subtitleWithPlan", { planName: selectedPlan.name })
                          : t("auth.signup.subtitle")}
                      </CardDescription>
                    </div>
                    {selectedPlanSlug && (
                      <span className="hidden sm:inline text-xs text-muted-foreground shrink-0 pb-0.5">
                        {t("auth.signup.stepAccount")}
                      </span>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-5 px-6 sm:px-8 pb-2">
                  {selectedPlan && (
                    <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                            {t("auth.signup.selectedPlan")}
                          </p>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <p className="text-xl font-bold tracking-tight">{selectedPlan.name}</p>
                            <span className="text-base font-semibold text-primary tabular-nums">
                              {selectedPlan.priceLabel}
                            </span>
                            <Badge className="gap-1 h-5 px-1.5 bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/15 text-[10px] font-medium border-0">
                              {t("auth.signup.trialBadge")}
                            </Badge>
                            {selectedPlan.includesAi && (
                              <Badge className="gap-1 h-5 px-1.5 bg-primary/15 text-primary hover:bg-primary/15 text-[10px] font-medium border-0">
                                <Zap className="h-3 w-3" />
                                {t("auth.signup.aiIncludedBadge")}
                              </Badge>
                            )}
                            {selectedPlan.badge && (
                              <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">
                                {selectedPlan.badge}
                              </Badge>
                            )}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="shrink-0 h-8"
                          onClick={() => setStep(2)}
                          disabled={loading}
                        >
                          {t("auth.signup.changePlan")}
                        </Button>
                      </div>
                      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                        {selectedPlan.features.map((feature) => (
                          <li
                            key={feature.label}
                            className={cn(
                              "flex gap-2 text-sm",
                              feature.included
                                ? feature.highlight
                                  ? "font-medium text-foreground"
                                  : "text-muted-foreground"
                                : "text-muted-foreground/70",
                            )}
                          >
                            {feature.included ? (
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                            ) : (
                              <X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" />
                            )}
                            <span>{feature.label}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="fullName" className="text-sm">{t("auth.signup.fullName")}</Label>
                      <Input
                        id="fullName"
                        type="text"
                        placeholder={t("auth.signup.fullNamePlaceholder")}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        disabled={loading}
                        autoComplete="name"
                        className="h-11"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="email" className="text-sm">{t('auth.email')}</Label>
                      <Input
                        id="email"
                        type="email"
                        placeholder={t("auth.placeholders.email")}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        disabled={loading}
                        autoComplete="email"
                        className="h-11"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="password" className="text-sm">{t('auth.password')}</Label>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          placeholder={t("auth.signup.passwordPlaceholder")}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          disabled={loading}
                          autoComplete="new-password"
                          className="h-11 pr-10"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-0 top-0 h-11 w-11 hover:bg-transparent"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <Eye className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="confirmPassword" className="text-sm">{t("auth.signup.confirmPassword")}</Label>
                      <Input
                        id="confirmPassword"
                        type={showPassword ? "text" : "password"}
                        placeholder={t("auth.signup.confirmPasswordPlaceholder")}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        disabled={loading}
                        autoComplete="new-password"
                        className="h-11"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
                    {[
                      { label: t("auth.signup.validEmail"), valid: emailOk && email.trim().length > 0 },
                      { label: t("auth.signup.min8chars"), valid: passwordOk },
                      { label: t("auth.signup.passwordsMatch"), valid: passwordsMatch },
                    ].map((req) => (
                      <div key={req.label} className="flex items-center gap-1.5">
                        <Check className={cn("h-3.5 w-3.5 shrink-0", req.valid ? "text-primary" : "text-muted-foreground/50")} />
                        <span className={req.valid ? "text-foreground" : "text-muted-foreground"}>{req.label}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
                <CardFooter className="flex flex-col gap-2.5 px-6 sm:px-8 pt-3 pb-6">
                  <Button type="button" className="w-full h-11" onClick={goToStep2} disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        {t("auth.signup.redirecting")}
                      </>
                    ) : selectedPlanSlug ? (
                      t("auth.signup.continueToPayment")
                    ) : (
                      t("auth.signup.continue")
                    )}
                  </Button>
                  <p className="text-sm text-muted-foreground text-center">
                    {t('auth.hasAccount')}{" "}
                    <Link to="/login" className="text-primary font-medium hover:underline">
                      {t('auth.login')}
                    </Link>
                  </p>
                </CardFooter>
              </>
            ) : (
              <>
                <CardHeader className="space-y-1 pb-3 pt-5 px-5 sm:px-6">
                  <div className="flex items-start gap-2">
                    <Button type="button" variant="ghost" size="icon" className="shrink-0 -ml-2 h-8 w-8" onClick={() => setStep(1)} disabled={loading}>
                      <ArrowLeft className="h-4 w-4" />
                      <span className="sr-only">{t("auth.signup.back")}</span>
                    </Button>
                    <div className="min-w-0">
                      <CardTitle className="text-xl sm:text-2xl font-bold tracking-tight">{t("auth.signup.choosePlan")}</CardTitle>
                      <CardDescription className="text-sm">{t("auth.signup.step2Description")}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 px-5 sm:px-6 pb-2">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {plans.map((plan) => {
                      const selected = selectedPlanSlug === plan.slug;
                      return (
                        <button
                          key={plan.slug}
                          type="button"
                          disabled={loading}
                          onClick={() => setSelectedPlanSlug(plan.slug)}
                          className={cn(
                            "relative flex h-full w-full flex-col items-stretch rounded-lg border p-3.5 text-left transition-colors",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                            selected
                              ? "border-primary bg-primary/[0.05] ring-1 ring-primary/30"
                              : "border-border bg-background hover:border-primary/40",
                            loading && "opacity-60 pointer-events-none",
                          )}
                        >
                          <div className="mb-2 flex flex-wrap items-center gap-1.5 min-h-[20px]">
                            <Badge className="h-5 px-1.5 text-[10px] font-medium bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/15 border-0">
                              {t("auth.signup.trialBadge")}
                            </Badge>
                            {plan.badge && (
                              <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">
                                {plan.badge}
                              </Badge>
                            )}
                            {plan.includesAi && (
                              <Badge className="gap-1 h-5 px-1.5 bg-primary/15 text-primary hover:bg-primary/15 text-[10px] font-medium border-0">
                                <Zap className="h-3 w-3" />
                                {t("auth.signup.aiIncludedBadge")}
                              </Badge>
                            )}
                          </div>
                          <div className="font-semibold tracking-tight">{plan.name}</div>
                          <div className="mt-0.5 text-sm text-primary font-semibold tabular-nums">{plan.priceLabel}</div>
                          <ul className="mt-3 w-full flex-1 space-y-1.5 text-xs">
                            {plan.features.map((f) => (
                              <li
                                key={f.label}
                                className={cn(
                                  "flex gap-1.5",
                                  f.included
                                    ? f.highlight
                                      ? "font-medium text-foreground"
                                      : "text-muted-foreground"
                                    : "text-muted-foreground/70",
                                )}
                              >
                                {f.included ? (
                                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                                ) : (
                                  <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />
                                )}
                                <span>{f.label}</span>
                              </li>
                            ))}
                          </ul>
                          {selected && (
                            <div className="mt-3 flex items-center gap-1 text-[11px] font-medium text-primary">
                              <Check className="h-3 w-3" />
                              {t("auth.signup.selectedPlan")}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("auth.signup.trialNote")}
                  </p>
                </CardContent>
                <CardFooter className="flex flex-col gap-2.5 px-5 sm:px-6 pt-2 pb-5 sm:flex-row sm:items-center sm:justify-between">
                  <Button type="button" className="w-full sm:w-auto sm:min-w-[200px] h-10" disabled={loading || !selectedPlanSlug} onClick={handleCheckout}>
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        {t("auth.signup.redirecting")}
                      </>
                    ) : (
                      t("auth.signup.goToPayment")
                    )}
                  </Button>
                  <p className="text-sm text-muted-foreground text-center sm:text-right">
                    {t('auth.hasAccount')}{" "}
                    <Link to="/login" className="text-primary font-medium hover:underline">
                      {t('auth.login')}
                    </Link>
                  </p>
                </CardFooter>
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
