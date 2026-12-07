import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  CheckCircle2,
  FaGoogleDrive,
  FaWhatsapp,
  Send,
} from "@/lib/icons";
import { WhatsAppConnectButton } from "@/components/whatsapp/WhatsAppConnectButton";
import { toast } from "sonner";

interface OnboardingWizardProps {
  open: boolean;
  onClose: () => void;
  whatsappConfigured: boolean;
  googleDriveConnected: boolean;
  onConnectGoogleDrive: () => void;
}

export function OnboardingWizard({
  open,
  onClose,
  whatsappConfigured,
  googleDriveConnected,
  onConnectGoogleDrive,
}: OnboardingWizardProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [testStartedAt, setTestStartedAt] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<"waiting" | "pending" | "completed" | "failed">("waiting");

  const [currentStep, setCurrentStep] = useState(0);
  const [whatsappJustConnected, setWhatsappJustConnected] = useState(false);

  useEffect(() => {
    if (!open || currentStep !== 2 || !testStartedAt || !user?.id) return;
    let active = true;
    const check = async () => {
      const { data, error } = await supabase.from("media_files").select("status").eq("user_id", user.id).gte("received_at", testStartedAt).order("received_at", { ascending: false }).limit(1).maybeSingle();
      if (!active || error || !data) return;
      if (data.status === "completed") setTestStatus("completed");
      else if (data.status === "failed" || data.status === "error") setTestStatus("failed");
      else setTestStatus("pending");
    };
    void check();
    const interval = setInterval(check, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [open, currentStep, testStartedAt, user?.id]);

  const STEPS = [
    {
      id: "whatsapp",
      title: t("onboarding.stepWhatsapp"),
      icon: FaWhatsapp,
    },
    {
      id: "google",
      title: t("onboarding.stepGoogle"),
      icon: FaGoogleDrive,
    },
    {
      id: "test",
      title: t("onboarding.stepTest"),
      icon: Send,
    },
  ] as const;

  const progress = ((currentStep + 1) / STEPS.length) * 100;

  const isWhatsAppDone = whatsappConfigured || whatsappJustConnected;

  // Não deixa avançar (nem pular pelo cabeçalho) para uma etapa cuja
  // anterior não foi concluída. "Pular" continua existindo como saída
  // explícita, mas "Próximo" só anda quando a etapa atual está pronta.
  const canReachStep = (index: number) => {
    if (index <= 0) return true;
    if (index === 1) return isWhatsAppDone;
    return isWhatsAppDone && googleDriveConnected;
  };

  const handleNext = () => {
    if (currentStep === 0 && !isWhatsAppDone) {
      toast.error("Conecte o WhatsApp para continuar.");
      return;
    }
    if (currentStep === 1 && !googleDriveConnected) {
      toast.error("Conecte o Google Drive para continuar.");
      return;
    }
    if (currentStep < STEPS.length - 1) {
      setCurrentStep((s) => s + 1);
    } else {
      onClose();
    }
  };

  const handleBack = () => {
    if (currentStep > 0) setCurrentStep((s) => s - 1);
  };

  const handleWhatsAppSuccess = () => {
    setWhatsappJustConnected(true);
    setTimeout(() => handleNext(), 1500);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="!grid !gap-0 !p-0 w-full sm:max-w-xl h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:rounded-lg">
        <div className="flex h-full flex-col">
          <div className="border-b px-6 pb-4 pt-6">
            <DialogHeader>
              <DialogTitle className="text-xl">
                {t("onboarding.title")}
              </DialogTitle>
              <DialogDescription>
                {t("onboarding.subtitle")}
              </DialogDescription>
            </DialogHeader>

            <p className="mt-2 text-xs text-muted-foreground">Passo {currentStep + 1} de {STEPS.length}</p>
            <div className="mt-4 flex items-center gap-2 py-2">
              {STEPS.map((step, i) => {
                const Icon = step.icon;
                const isActive = i === currentStep;
                const isDone = i < currentStep;
                return (
                  <div key={step.id} className="flex flex-1 items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={!canReachStep(i)}
                      onClick={() => setCurrentStep(i)}
                      className={cn(
                        "h-auto w-full flex-1 justify-start gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                        isActive &&
                          "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary",
                        isDone &&
                          !isActive &&
                          "bg-primary/5 text-primary/70 hover:bg-primary/10 hover:text-primary/80",
                        !isActive && !isDone && "bg-muted text-muted-foreground hover:bg-muted/90 hover:text-muted-foreground",
                      )}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <Icon className="h-4 w-4 shrink-0" />
                      )}
                      <span className="hidden sm:inline truncate">{step.title}</span>
                    </Button>
                  </div>
                );
              })}
            </div>
            <Progress value={progress} className="h-1.5" />
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {currentStep === 0 && (
              <div className="space-y-4">
                <div className="rounded-lg border bg-muted/20 p-4">
                  <h3 className="font-medium text-sm mb-1">{t("onboarding.whatsappTitle")}</h3>
                  <p className="text-sm text-muted-foreground">
                    {t("onboarding.whatsappDescription")}
                  </p>
                </div>
                <WhatsAppConnectButton
                  currentStatus={isWhatsAppDone ? "connected" : "disconnected"}
                  onSuccess={handleWhatsAppSuccess}
                  onError={(err) => toast.error(err)}
                />
                {!isWhatsAppDone && (
                  <p className="text-sm text-muted-foreground">Conecte o WhatsApp acima para continuar para o Google Drive.</p>
                )}
              </div>
            )}

            {currentStep === 1 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {t("onboarding.googleDescription")}
                </p>

                {googleDriveConnected ? (
                  <div className="flex items-center gap-2 text-sm text-primary rounded-lg bg-primary/5 p-4">
                    <CheckCircle2 className="h-5 w-5" />
                    {t("oauth.successTitle")}
                  </div>
                ) : (
                  <Button className="w-full" onClick={onConnectGoogleDrive}>
                    <FaGoogleDrive className="h-4 w-4 mr-2" />
                    {t("onboarding.connectDrive")}
                  </Button>
                )}
              </div>
            )}

            {currentStep === 2 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {t("onboarding.testDescription")}
                </p>

                <div className="rounded-lg border border-dashed border-primary/30 bg-primary/5 p-6 text-center">
                  <Send className="h-8 w-8 text-primary mx-auto mb-3" />
                  <p className="text-sm font-medium text-foreground">
                    {t("onboarding.testTitle")}
                  </p>
                </div>

                {!testStartedAt ? <Button className="w-full" disabled={!isWhatsAppDone || !googleDriveConnected} onClick={() => { setTestStatus("waiting"); setTestStartedAt(new Date().toISOString()); }}>Começar teste</Button> : <div role="status" className="rounded-lg border p-4 text-sm">
                  {testStatus === "waiting" && "Aguardando arquivo. Envie uma imagem ou documento de outro número para seu WhatsApp Business."}
                  {testStatus === "pending" && "Arquivo recebido. Estamos enviando ao Google Drive."}
                  {testStatus === "completed" && "Um arquivo recebido após o início do teste foi salvo no Google Drive."}
                  {testStatus === "failed" && "O arquivo chegou, mas não foi salvo. Confira os registros ou entre em contato com o suporte."}
                </div>}
                {!isWhatsAppDone || !googleDriveConnected ? <p className="text-sm text-muted-foreground">Conecte o WhatsApp e o Google Drive antes de iniciar o teste.</p> : null}
                <Button variant="outline" className="w-full" onClick={onClose}>{t("onboarding.finish")}</Button>
              </div>
            )}
          </div>

          <div className="border-t px-6 py-4">
            <div className="flex justify-between">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBack}
                disabled={currentStep === 0}
              >
                {t("onboarding.back")}
              </Button>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={onClose}>
                  {t("onboarding.skip")}
                </Button>
                <Button
                  size="sm"
                  onClick={handleNext}
                  disabled={
                    (currentStep === 0 && !isWhatsAppDone) ||
                    (currentStep === 1 && !googleDriveConnected)
                  }
                >
                  {currentStep === STEPS.length - 1 ? t("onboarding.finish") : t("onboarding.next")}
                  {currentStep < STEPS.length - 1 && (
                    <ArrowRight className="h-4 w-4 ml-1" />
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
