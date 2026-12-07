import { Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";

export function ConfigError() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border bg-card p-8 text-center shadow-sm">
        <Settings2 className="mx-auto mb-4 size-8 text-muted-foreground" aria-hidden />
        <h1 className="mb-2 text-lg font-semibold">{t("config.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("config.body")}</p>
      </div>
    </div>
  );
}
