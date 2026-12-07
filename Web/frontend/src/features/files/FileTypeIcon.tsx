import { FileImage, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

/** Coloured file tile: red-ish for PDF, blue for images (inspired by 21st "File Drop"). */
export function FileTypeIcon({ mime, className }: { mime: string; className?: string }) {
  const pdf = mime === "application/pdf";
  const Icon = pdf ? FileText : FileImage;
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl",
        pdf ? "bg-status-failed/10 text-status-failed" : "bg-status-processing/10 text-status-processing",
        className,
      )}
      aria-hidden
    >
      <Icon className="size-5" />
    </span>
  );
}
