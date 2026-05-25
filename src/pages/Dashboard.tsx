import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import Index from "./Index";

export default function Dashboard() {
  const { t } = useTranslation();
  const { toast } = useToast();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "success") {
      window.history.replaceState({}, "", "/dashboard");
      toast({
        title: t("billing.checkoutSuccessTitle"),
        description: t("billing.checkoutSuccessDescription"),
      });
    }
  }, [t, toast]);

  return <Index />;
}
