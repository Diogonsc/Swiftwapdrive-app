import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock } from "@/lib/icons";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { trialDaysRemaining } from "../../../supabase/functions/_shared/trial";

/**
 * Aviso do teste grátis no dashboard.
 *
 * Só aparece quando a assinatura está com status `trialing` e mostra
 * quantos dias restam e quando a cobrança começa. Quando o teste vira
 * assinatura paga, o status muda para `active` e o aviso some sozinho.
 * Se o teste terminar sem pagamento, o webhook reverte o plano para
 * free e o aviso também some (não há mais teste ativo).
 */
export function TrialBanner() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [trial, setTrial] = useState<{
    daysLeft: number;
    endDate: string;
    planName: string;
    price: string;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const load = async () => {
      const { data } = await supabase
        .from("subscriptions")
        .select("status, trial_ends_at, plan_name, plan_price")
        .eq("user_id", user.id)
        .maybeSingle();

      if (cancelled || !data || data.status !== "trialing") return;

      const daysLeft = trialDaysRemaining(data.trial_ends_at);
      if (daysLeft === null) return;

      const locale = i18n.language?.startsWith("pt") ? "pt-BR" : "en-US";
      const endDate = data.trial_ends_at
        ? new Date(data.trial_ends_at).toLocaleDateString(locale)
        : "";
      const price = ((data.plan_price ?? 0) / 100).toLocaleString(locale, {
        style: "currency",
        currency: "BRL",
      });

      setTrial({
        daysLeft,
        endDate,
        planName: data.plan_name ?? "",
        price,
      });
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [user, i18n.language]);

  if (!trial) return null;

  const isLastDay = trial.daysLeft <= 1;

  return (
    <div
      role="status"
      className="mb-6 flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] p-4 animate-fade-in"
    >
      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">
          {isLastDay ? t("trial.bannerTitleLastDay") : t("trial.bannerTitle")}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {isLastDay
            ? t("trial.bannerDescriptionLastDay", {
                planName: trial.planName,
                price: trial.price,
              })
            : t("trial.bannerDescription", {
                days: trial.daysLeft,
                endDate: trial.endDate,
                planName: trial.planName,
                price: trial.price,
              })}
        </p>
      </div>
    </div>
  );
}
