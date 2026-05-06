// src/components/whatsapp/WhatsAppConnectButton.tsx
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, ExternalLink, FaWhatsapp, Loader2, XCircle } from "@/lib/icons";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type ConnectStep = "idle" | "testing" | "saving" | "success" | "error";

interface WhatsAppConnectButtonProps {
  onSuccess?: (data: { phone_number?: string; status: string }) => void;
  onError?: (error: string) => void;
  className?: string;
  variant?: "default" | "compact";
  currentStatus?: "connected" | "disconnected" | "pending" | "error";
  connectedNumber?: string;
}

export function WhatsAppConnectButton({
  onSuccess,
  onError,
  className,
  variant = "default",
  currentStatus = "disconnected",
  connectedNumber,
}: WhatsAppConnectButtonProps) {
  const [step, setStep] = useState<ConnectStep>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");

  const handleConnect = async () => {
    setErrorMessage(null);

    if (!accessToken.trim() || !phoneNumberId.trim()) {
      setErrorMessage("Preencha o Token de Acesso e o Phone Number ID.");
      return;
    }

    try {
      setStep("testing");
      const { data: testData, error: testError } = await supabase.functions.invoke(
        "whatsapp-test-connection",
        { body: { accessToken: accessToken.trim(), phoneNumberId: phoneNumberId.trim() } },
      );

      if (testError || !testData?.success) {
        throw new Error(testData?.error || testError?.message || "Credenciais inválidas.");
      }

      setStep("saving");
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sessão expirada. Faça login novamente.");

      const phoneId = phoneNumberId.trim();
      const { error: upsertError } = await supabase.from("whatsapp_connections").upsert(
        {
          user_id: user.id,
          label: `WhatsApp ${testData.display_phone_number || phoneId}`,
          phone_number_id: phoneId,
          meta_phone_number_id: phoneId,
          meta_access_token: accessToken.trim(),
          provider: "meta",
          status: "connected",
          connected_at: new Date().toISOString(),
          twilio_whatsapp_number: null,
          twilio_subaccount_sid: null,
          twilio_subaccount_auth_token: null,
          twilio_account_sid: null,
          twilio_auth_token: null,
        },
        { onConflict: "user_id,phone_number_id" },
      );

      if (upsertError) throw new Error(upsertError.message);

      setStep("success");
      toast.success("WhatsApp conectado com sucesso!");
      onSuccess?.({
        phone_number: testData.display_phone_number,
        status: "connected",
      });
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Erro ao conectar. Tente novamente.";
      setStep("error");
      setErrorMessage(msg);
      toast.error(msg);
      onError?.(msg);
    }
  };

  const compactBox = variant === "compact";

  if (currentStatus === "connected" && step === "idle") {
    return (
      <div
        className={cn(
          "rounded-lg bg-primary/5 p-4 space-y-2",
          compactBox && "p-3 text-sm",
          className,
        )}
      >
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="font-medium text-sm">WhatsApp conectado</span>
          <Badge variant="default" className="ml-auto">
            Ativo
          </Badge>
        </div>
        {connectedNumber && (
          <p className="text-xs text-muted-foreground pl-7">
            Número: <span className="font-mono font-medium">{connectedNumber}</span>
          </p>
        )}
        <p className="text-xs text-muted-foreground pl-7">
          Mídias recebidas neste número são salvas automaticamente no Google Drive.
        </p>
      </div>
    );
  }

  if (step === "success") {
    return (
      <div className={cn("rounded-lg bg-primary/5 p-4 space-y-2", compactBox && "p-3 text-sm", className)}>
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="font-medium text-sm">WhatsApp conectado com sucesso!</span>
        </div>
        <p className="text-xs text-muted-foreground pl-7">
          Seus clientes já podem enviar arquivos para o seu número e eles serão salvos automaticamente no seu
          Google Drive.
        </p>
      </div>
    );
  }

  if (step === "error") {
    return (
      <div className={cn("space-y-3", compactBox && "max-w-md", className)}>
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
        <Button
          onClick={() => {
            setStep("idle");
            setErrorMessage(null);
          }}
          variant="outline"
          className="w-full"
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  const isProcessing = step === "testing" || step === "saving";

  return (
    <div className={cn("space-y-4", compactBox && "max-w-md space-y-3", className)}>
      <div
        className={cn(
          "rounded-lg border bg-muted/30 p-4 space-y-2 text-sm",
          compactBox && "p-3 text-xs space-y-1.5",
        )}
      >
        <p className="font-medium">Como conectar:</p>
        <ol className="space-y-1.5 text-muted-foreground list-decimal list-inside">
          <li>Acesse o Meta Business Manager</li>
          <li>Crie um System User Token permanente com permissão WhatsApp</li>
          <li>Copie o Phone Number ID do seu número aprovado</li>
          <li>Cole os dados abaixo</li>
        </ol>
        <a
          href="https://developers.facebook.com/apps"
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1",
            compactBox && "mt-0.5",
          )}
        >
          <ExternalLink className="h-3 w-3" />
          Abrir Meta for Developers
        </a>
      </div>

      <div className={cn("space-y-3", compactBox && "space-y-2")}>
        <div className="space-y-1.5">
          <Label htmlFor="phoneNumberId">Phone Number ID</Label>
          <Input
            id="phoneNumberId"
            placeholder="Ex: 123456789012345"
            value={phoneNumberId}
            onChange={(e) => setPhoneNumberId(e.target.value)}
            disabled={isProcessing}
          />
          <p className="text-xs text-muted-foreground">
            Encontrado em: Meta for Developers → seu App → WhatsApp → API Setup
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="accessToken">Token de Acesso Permanente</Label>
          <Input
            id="accessToken"
            type="password"
            placeholder="EAAxxxxxxxxxx..."
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            disabled={isProcessing}
          />
          <p className="text-xs text-muted-foreground">
            Use um System User Token permanente (não o token temporário de 24h)
          </p>
        </div>
      </div>

      {errorMessage && !isProcessing && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <Button onClick={handleConnect} disabled={isProcessing} className="w-full gap-2" size={compactBox ? "sm" : "default"}>
        {isProcessing ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FaWhatsapp className="h-4 w-4" />
        )}
        {step === "testing"
          ? "Validando credenciais..."
          : step === "saving"
            ? "Salvando..."
            : "Conectar WhatsApp Business"}
      </Button>
    </div>
  );
}
