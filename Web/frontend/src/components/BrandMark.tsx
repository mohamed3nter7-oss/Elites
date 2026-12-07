import { Scale } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export function BrandMark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  const { t } = useTranslation();
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "flex size-9 items-center justify-center rounded-xl",
          inverted ? "bg-white/10 ring-1 ring-white/20" : "bg-navy dark:ring-1 dark:ring-white/10",
        )}
      >
        <Scale className="size-5 text-brass" aria-hidden />
      </span>
      <span className="flex flex-col leading-tight">
        <span className={cn("text-base font-bold", inverted ? "text-white" : "text-foreground")}>{t("app.name")}</span>
        <span className={cn("text-[11px]", inverted ? "text-white/60" : "text-muted-foreground")}>
          {t("app.tagline")}
        </span>
      </span>
    </span>
  );
}
