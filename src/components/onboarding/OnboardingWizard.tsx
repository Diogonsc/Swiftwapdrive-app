import { useState } from "react";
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

const STEPS = [
  {
    id: "whatsapp",
    title: "Conectar WhatsApp",
    icon: FaWhatsapp,
  },
  {
    id: "google",
    title: "Conectar Google Drive",
    icon: FaGoogleDrive,
  },
  {
    id: "test",
    title: "Enviar primeira mídia",
    icon: Send,
  },
] as const;

export function OnboardingWizard({
  open,
  onClose,
  whatsappConfigured,
  googleDriveConnected,
  onConnectGoogleDrive,
}: OnboardingWizardProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [whatsappJustConnected, setWhatsappJustConnected] = useState(false);

  const progress = ((currentStep + 1) / STEPS.length) * 100;

  const handleNext = () => {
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
    // Auto-advance after a short delay
    setTimeout(() => handleNext(), 1500);
  };

  const isWhatsAppDone = whatsappConfigured || whatsappJustConnected;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="!grid !gap-0 !p-0 w-screen max-w-none h-[100dvh] sm:rounded-none">
        <div className="flex h-full flex-col">
          <div className="border-b px-6 pb-4 pt-6">
            <DialogHeader>
              <DialogTitle className="text-xl">
                Configuração Inicial
              </DialogTitle>
              <DialogDescription>
                Conecte suas integrações em poucos cliques
              </DialogDescription>
            </DialogHeader>

            {/* Stepper */}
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

          {/* Step Content */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {currentStep === 0 && (
              <div className="space-y-4">
                <div className="rounded-lg border bg-muted/20 p-4">
                  <h3 className="font-medium text-sm mb-1">Simples e seguro</h3>
                  <p className="text-sm text-muted-foreground">
                    Clique no botão abaixo, faça login com o Facebook da sua empresa e selecione
                    seu número WhatsApp Business. Seus clientes continuam usando o mesmo número
                    de sempre — e os arquivos são salvos automaticamente no Google Drive.
                  </p>
                </div>
                <WhatsAppConnectButton
                  currentStatus={isWhatsAppDone ? "connected" : "disconnected"}
                  onSuccess={handleWhatsAppSuccess}
                  onError={(err) => toast.error(err)}
                />
              </div>
            )}

            {currentStep === 1 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Conecte sua conta do Google Drive para armazenar as mídias
                  recebidas automaticamente. Basta autorizar com um clique.
                </p>

                {googleDriveConnected ? (
                  <div className="flex items-center gap-2 text-sm text-primary rounded-lg bg-primary/5 p-4">
                    <CheckCircle2 className="h-5 w-5" />
                    Google Drive conectado com sucesso!
                  </div>
                ) : (
                  <Button className="w-full" onClick={onConnectGoogleDrive}>
                    <FaGoogleDrive className="h-4 w-4 mr-2" />
                    Conectar Google Drive
                  </Button>
                )}

                <p className="text-xs text-muted-foreground">
                    Suas mídias serão salvas na pasta <code>/SwiftWapDrive</code>{" "}
                  do seu Google Drive, organizadas por data e tipo.
                </p>
              </div>
            )}

            {currentStep === 2 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Envie uma foto, vídeo, áudio ou documento para o mesmo número WhatsApp Business que você conectou
                  (via API Meta). O sistema processará automaticamente e salvará no seu Google Drive, organizado por
                  remetente e data.
                </p>

                <div className="rounded-lg border border-dashed border-primary/30 bg-primary/5 p-6 text-center">
                  <Send className="h-8 w-8 text-primary mx-auto mb-3" />
                  <p className="text-sm font-medium text-foreground">
                    Envie uma mídia para o seu número WhatsApp Business
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Arquivos serão salvos em: SwiftWapDrive / [Remetente] / [Data] / [Tipo]
                  </p>
                </div>

                <Button variant="outline" className="w-full" onClick={onClose}>
                  Concluir configuração
                </Button>
              </div>
            )}
          </div>

          {/* Navigation */}
          <div className="border-t px-6 py-4">
            <div className="flex justify-between">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBack}
                disabled={currentStep === 0}
              >
                Voltar
              </Button>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={onClose}>
                  Pular
                </Button>
                <Button size="sm" onClick={handleNext}>
                  {currentStep === STEPS.length - 1 ? "Concluir" : "Próximo"}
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
