import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

/** Switches interface text and direction only; documents and AI output stay Arabic (FR-A4). */
export function LanguageSwitch({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  const { t, i18n } = useTranslation();
  const { setLanguage } = useAuth();
  const next = i18n.language === "ar" ? "en" : "ar";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("gap-2", inverted && "text-white hover:bg-white/10 hover:text-white", className)}
      onClick={() => void setLanguage(next)}
      title={t("common.switchLanguageHint")}
      lang={next}
    >
      <Languages className="size-4" aria-hidden />
      {t("common.switchLanguage")}
    </Button>
  );
}
