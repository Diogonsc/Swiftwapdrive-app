import { useCallback, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Moon, Sun } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme-provider";

function subscribe(onStoreChange: () => void) {
  const el = document.documentElement;
  const observer = new MutationObserver(onStoreChange);
  observer.observe(el, { attributes: true, attributeFilter: ["class"] });
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", onStoreChange);
  return () => {
    observer.disconnect();
    mq.removeEventListener("change", onStoreChange);
  };
}

function getDarkSnapshot(): boolean {
  return document.documentElement.classList.contains("dark");
}

function getServerSnapshot(): boolean {
  return false;
}

export function ModeToggle() {
  const { t } = useTranslation();
  const { setTheme } = useTheme();
  const isDark = useSyncExternalStore(subscribe, getDarkSnapshot, getServerSnapshot);

  const toggle = useCallback(() => {
    setTheme(isDark ? "light" : "dark");
  }, [isDark, setTheme]);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={isDark ? t("layout.theme.light") : t("layout.theme.dark")}
    >
      {isDark ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
    </Button>
  );
}
