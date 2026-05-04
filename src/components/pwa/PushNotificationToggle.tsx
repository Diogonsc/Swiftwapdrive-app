import { usePushNotification } from "@/hooks/usePushNotification";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export function PushNotificationToggle() {
  const { isSupported, permission, isSubscribed, isLoading, subscribe, unsubscribe } =
    usePushNotification();

  if (!isSupported) {
    return (
      <div className="flex items-center justify-between opacity-50">
        <div>
          <Label>Notificações push</Label>
          <p className="text-xs text-muted-foreground mt-0.5">Não suportado neste browser</p>
        </div>
        <Badge variant="secondary">Indisponível</Badge>
      </div>
    );
  }

  if (permission === "denied") {
    return (
      <div className="flex items-center justify-between">
        <div>
          <Label>Notificações push</Label>
          <p className="text-xs text-muted-foreground mt-0.5">
            Bloqueado nas configurações do browser. Reative manualmente.
          </p>
        </div>
        <Badge variant="destructive">Bloqueado</Badge>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <div>
        <Label>Notificações push</Label>
        <p className="text-xs text-muted-foreground mt-0.5">
          Receba uma notificação no dispositivo quando um arquivo for salvo no Drive
        </p>
      </div>
      <Switch
        checked={isSubscribed}
        disabled={isLoading}
        onCheckedChange={(checked) => (checked ? void subscribe() : void unsubscribe())}
      />
    </div>
  );
}
