import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

interface StatusBadgeProps {
  status: "connected" | "disconnected" | "pending" | "error";
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const { t } = useTranslation();

  const statusConfig = {
    connected: {
      bg: "bg-success/10",
      text: "text-success",
      dot: "bg-success",
      labelKey: "admin.status.connected",
    },
    disconnected: {
      bg: "bg-muted",
      text: "text-muted-foreground",
      dot: "bg-muted-foreground",
      labelKey: "admin.status.disconnected",
    },
    pending: {
      bg: "bg-warning/10",
      text: "text-warning",
      dot: "bg-warning",
      labelKey: "admin.status.pending",
    },
    error: {
      bg: "bg-destructive/10",
      text: "text-destructive",
      dot: "bg-destructive",
      labelKey: "admin.status.error",
    },
  };

  const config = statusConfig[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium",
        config.bg,
        config.text,
        className
      )}
    >
      <span className={cn("w-1.5 h-1.5 rounded-full", config.dot, status === "connected" && "animate-pulse")} />
      {label || t(config.labelKey)}
    </span>
  );
}
