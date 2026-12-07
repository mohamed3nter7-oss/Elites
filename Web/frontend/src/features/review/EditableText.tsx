import { Eye, EyeOff, Loader2, Pencil, Undo2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * AI text with an optional lawyer edit (FR-D3): the edit is stored apart from the AI
 * text, shown with an "Edited" label, and the AI version stays one click away.
 */
export function EditableText({
  aiText,
  editedText,
  readOnly,
  onSave,
  className,
  textClassName,
  label,
}: {
  aiText: string;
  editedText: string | null;
  readOnly?: boolean;
  onSave: (text: string | null) => Promise<unknown>;
  className?: string;
  textClassName?: string;
  /** Accessible name of the edit field, e.g. the section title. */
  label: string;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const edited = editedText != null && editedText !== aiText;
  const shown = edited ? editedText : aiText;

  async function save(value: string | null) {
    setSaving(true);
    try {
      await onSave(value);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    const trimmed = draft.trim();
    return (
      <div className={cn("space-y-2", className)}>
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={label}
          dir="auto"
          autoFocus
          rows={Math.min(10, Math.max(3, Math.ceil(draft.length / 70)))}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(false);
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && trimmed) void save(trimmed === aiText ? null : trimmed);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => save(trimmed === aiText ? null : trimmed)} disabled={saving || !trimmed}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t("common.save")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
            {t("common.cancel")}
          </Button>
          {edited && (
            <Button size="sm" variant="ghost" className="ms-auto" onClick={() => save(null)} disabled={saving}>
              <Undo2 className="size-4" aria-hidden />
              {t("summary.revert")}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-start gap-2">
        <p className={cn("min-w-0 flex-1 leading-7 whitespace-pre-line", textClassName)} dir="auto">
          {shown}
        </p>
        {!readOnly && (
          <Button
            size="icon-sm"
            variant="ghost"
            className="shrink-0 text-muted-foreground opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => {
              setDraft(shown);
              setEditing(true);
            }}
            aria-label={`${t("summary.edit")}: ${label}`}
            title={t("summary.edit")}
          >
            <Pencil className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      {edited && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-brass/25 px-2 py-0.5 font-semibold text-brass-ink">
            {t("summary.edited")}
          </span>
          <button
            type="button"
            onClick={() => setShowAi((v) => !v)}
            className="inline-flex items-center gap-1 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            aria-expanded={showAi}
          >
            {showAi ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
            {showAi ? t("summary.hideAi") : t("summary.showAi")}
          </button>
        </div>
      )}
      {edited && showAi && (
        <div className="rounded-lg border border-dashed bg-secondary/40 p-3 text-sm text-muted-foreground">
          <p className="mb-1 text-xs font-semibold">{t("summary.aiText")}</p>
          <p className="leading-6 whitespace-pre-line" dir="auto">
            {aiText}
          </p>
        </div>
      )}
    </div>
  );
}
