import {
  CalendarClock,
  FileSearch,
  FileUp,
  Gavel,
  MessageSquareText,
  NotebookPen,
  Quote,
  SearchCheck,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

/**
 * What the case workspace gives the lawyer, drawn as a panel. It lists real product
 * capabilities only: no sample case, no invented facts or citations.
 */
export function HeroPanel() {
  const { t } = useTranslation();
  const rows: { key: string; icon: LucideIcon; cited?: boolean }[] = [
    { key: "summary", icon: FileSearch, cited: true },
    { key: "timeline", icon: CalendarClock, cited: true },
    { key: "legal", icon: Gavel },
    { key: "analysis", icon: SearchCheck, cited: true },
    { key: "ask", icon: MessageSquareText, cited: true },
    { key: "notes", icon: NotebookPen },
  ];

  return (
    <div className="relative" aria-hidden>
      <div className="absolute -inset-6 rounded-[2rem] bg-brass/15 blur-3xl" />
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-card text-foreground shadow-2xl shadow-black/30">
        <div className="flex items-center gap-2 border-b bg-secondary/60 px-4 py-3">
          <span className="size-2.5 rounded-full bg-status-failed/70" />
          <span className="size-2.5 rounded-full bg-status-review/70" />
          <span className="size-2.5 rounded-full bg-status-ready/70" />
          <span className="ms-3 truncate text-xs font-medium text-muted-foreground">{t("landing.panel.title")}</span>
        </div>

        <div className="space-y-2.5 p-4 sm:p-5">
          <div className="flex items-center gap-3 rounded-xl border border-dashed bg-background/60 p-3 text-sm">
            <FileUp className="size-5 shrink-0 text-brass-ink" />
            <span className="font-medium">{t("landing.panel.upload")}</span>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {rows.map(({ key, icon: Icon, cited }) => (
              <li key={key} className="flex items-center gap-3 rounded-xl border bg-background/60 p-3 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-navy">
                  <Icon className="size-4 text-brass" />
                </span>
                <span className="min-w-0 flex-1 leading-snug font-medium">{t(`landing.features.${key}.title`)}</span>
                {cited && <Quote className="size-3.5 shrink-0 text-muted-foreground" />}
              </li>
            ))}
          </ul>
          <p className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
            <Quote className="size-3.5" />
            {t("landing.panel.cited")}
          </p>
        </div>
      </div>
    </div>
  );
}
