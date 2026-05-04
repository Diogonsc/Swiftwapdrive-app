import { FileAudio, FileText, Image, Video } from "@/lib/icons";
import { cn } from "@/lib/utils";

/** Cores e tamanhos alinhados a `src/pages/Logs.tsx` (MediaIcon). */
export function MediaTypeIcon({ type, className }: { type: string; className?: string }) {
  const iconClass = cn("h-4 w-4 shrink-0", className);
  switch (type) {
    case "image":
      return <Image className={cn(iconClass, "text-blue-500")} />;
    case "video":
      return <Video className={cn(iconClass, "text-purple-500")} />;
    case "audio":
      return <FileAudio className={cn(iconClass, "text-orange-500")} />;
    case "document":
      return <FileText className={cn(iconClass, "text-emerald-500")} />;
    default:
      return <FileText className={iconClass} />;
  }
}
