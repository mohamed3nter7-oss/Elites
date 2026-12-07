import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * FR-K1: copies a result as text with every reference kept (file name and page).
 * `build` runs only on click, so the text always matches what is on screen.
 */
export function CopyWithReferences({ build, disabled }: { build: () => string; disabled?: boolean }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);

  async function onCopy() {
    const text = build();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older browsers or a denied permission: fall back to a hidden textarea.
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      if (!ok) {
        toast.error(t("review.copyFailed"));
        return;
      }
    }
    setCopied(true);
    toast.success(t("review.copiedToast"));
  }

  return (
    <Button variant="outline" onClick={onCopy} disabled={disabled} title={t("review.copyHint")}>
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {t("review.copy")}
    </Button>
  );
}
