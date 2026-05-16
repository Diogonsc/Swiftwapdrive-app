import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ShieldX } from "@/lib/icons";
import { cn } from "@/lib/utils";

const LAYER_LABELS: Record<string, string> = {
  contact: "Contato",
  connection: "Conexão WhatsApp",
  global: "Global",
  subscription: "Assinatura",
  invalid_phone: "Telefone inválido",
  system: "Sistema",
};

function buildTooltipText(reason?: string, layer?: string): string | null {
  if (!reason && !layer) return null;

  const parts: string[] = [];
  if (layer) {
    parts.push(LAYER_LABELS[layer] ?? layer);
  }
  if (reason) {
    parts.push(reason);
  }
  return parts.join(" · ");
}

export interface BlockedContactBadgeProps {
  reason?: string;
  layer?: string;
  size?: "sm" | "default";
  className?: string;
}

export function BlockedContactBadge({
  reason,
  layer,
  size = "sm",
  className,
}: BlockedContactBadgeProps) {
  const tooltipText = buildTooltipText(reason, layer);
  const isSmall = size === "sm";

  const badge = (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 bg-slate-500/10 text-slate-600 border-slate-500/30 dark:text-slate-400",
        isSmall ? "text-xs px-2 py-0" : "text-sm",
        className,
      )}
    >
      <ShieldX className={cn(isSmall ? "h-3 w-3" : "h-4 w-4")} />
      Bloqueado
    </Badge>
  );

  if (!tooltipText) {
    return badge;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{badge}</span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs">
        <p>{tooltipText}</p>
      </TooltipContent>
    </Tooltip>
  );
}
