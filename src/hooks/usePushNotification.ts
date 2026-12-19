import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const VAPID_PUBLIC_KEY_ENV = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export type PushSubscribeError = "not_configured" | "denied" | "failed" | null;

/**
 * Inscrição Web Push do aparelho atual (Etapa 4).
 * A chave pública VAPID vem da Edge Function send-push (par garantido
 * com a chave privada dos secrets); VITE_VAPID_PUBLIC_KEY, se definida,
 * tem prioridade. No iPhone, push só funciona com o app instalado na
 * tela inicial (iOS 16.4+) — a UI orienta isso via isIOS/isStandalone.
 */
export function usePushNotification() {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const [isSupported, setIsSupported] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<PushSubscribeError>(null);

  useEffect(() => {
    const supported =
      "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
    setIsSupported(supported);
    if (supported) setPermission(Notification.permission);
    const ua = navigator.userAgent;
    setIsIOS(/iPad|iPhone|iPod/.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream);
    setIsStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true,
    );
  }, []);

  useEffect(() => {
    if (!user || !isSupported) return;
    void navigator.serviceWorker.ready.then(async (reg) => {
      const sub = await reg.pushManager.getSubscription();
      if (!sub) {
        setIsSubscribed(false);
        return;
      }
      const { data } = await supabase
        .from("push_subscriptions")
        .select("id")
        .eq("user_id", user.id)
        .eq("endpoint", sub.endpoint)
        .maybeSingle();
      setIsSubscribed(!!data);
    });
  }, [user, isSupported]);

  const fetchPublicKey = useCallback(async (): Promise<string | null> => {
    if (VAPID_PUBLIC_KEY_ENV) return VAPID_PUBLIC_KEY_ENV;
    const { data, error: invokeError } = await supabase.functions.invoke("send-push", {
      body: { action: "get_public_key" },
    });
    if (invokeError) return null;
    const publicKey = (data as { publicKey?: string | null } | null)?.publicKey;
    return typeof publicKey === "string" && publicKey ? publicKey : null;
  }, []);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!user || !isSupported) return false;
    setIsLoading(true);
    setError(null);
    try {
      const publicKey = await fetchPublicKey();
      if (!publicKey) {
        setError("not_configured");
        return false;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      setPermission(Notification.permission);

      const keys = sub.toJSON().keys as { p256dh: string; auth: string };
      const language = i18n.language?.startsWith("en") ? "en" : "pt-BR";
      const { error: upsertError } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: user.id,
          endpoint: sub.endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          user_agent: navigator.userAgent.slice(0, 200),
          language,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "user_id,endpoint" },
      );
      if (upsertError) throw upsertError;

      setIsSubscribed(true);
      return true;
    } catch (err) {
      console.error("[usePushNotification] subscribe error:", err);
      setPermission(Notification.permission);
      setError(Notification.permission === "denied" ? "denied" : "failed");
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [user, isSupported, fetchPublicKey, i18n.language]);

  const unsubscribe = useCallback(async () => {
    if (!user || !isSupported) return;
    setIsLoading(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await supabase
          .from("push_subscriptions")
          .delete()
          .eq("user_id", user.id)
          .eq("endpoint", sub.endpoint);
        await sub.unsubscribe();
      }
      setIsSubscribed(false);
    } catch (err) {
      console.error("[usePushNotification] unsubscribe error:", err);
    } finally {
      setIsLoading(false);
    }
  }, [user, isSupported]);

  /** Envia um push de teste para os aparelhos inscritos do próprio usuário. */
  const sendTest = useCallback(async (): Promise<{ sent: number; reason?: string }> => {
    const { data, error: invokeError } = await supabase.functions.invoke("send-push", {
      body: { action: "test" },
    });
    if (invokeError) return { sent: 0, reason: "failed" };
    const result = data as { sent?: number; reason?: string } | null;
    return { sent: result?.sent ?? 0, reason: result?.reason };
  }, []);

  return {
    isSupported,
    isIOS,
    isStandalone,
    permission,
    isSubscribed,
    isLoading,
    error,
    subscribe,
    unsubscribe,
    sendTest,
  };
}
