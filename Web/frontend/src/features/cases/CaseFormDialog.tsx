import { Loader2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CaseRow } from "@/lib/types";
import type { CaseInput } from "./useCases";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: CaseRow | null;
  busy?: boolean;
  onSubmit: (input: CaseInput) => void;
}

const clean = (v: string) => (v.trim() ? v.trim() : null);

export function CaseFormDialog({ open, onOpenChange, initial, busy, onSubmit }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [court, setCourt] = useState("");
  const [description, setDescription] = useState("");
  const [showError, setShowError] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(initial?.title ?? "");
    setCaseNumber(initial?.case_number ?? "");
    setCourt(initial?.court ?? "");
    setDescription(initial?.description ?? "");
    setShowError(false);
  }, [open, initial]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setShowError(true);
      return;
    }
    onSubmit({
      title: title.trim(),
      case_number: clean(caseNumber),
      court: clean(court),
      description: clean(description),
    });
  }

  const optional = <span className="text-xs font-normal text-muted-foreground">({t("common.optional")})</span>;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader className="text-start">
            <DialogTitle>{initial ? t("cases.form.editTitle") : t("cases.form.createTitle")}</DialogTitle>
            <DialogDescription>{t("cases.form.description")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="case-title">{t("cases.form.titleLabel")}</Label>
            <Input
              id="case-title"
              autoFocus
              className="h-11"
              value={title}
              placeholder={t("cases.form.titlePlaceholder")}
              aria-invalid={showError && !title.trim()}
              aria-describedby={showError ? "case-title-error" : undefined}
              onChange={(e) => setTitle(e.target.value)}
            />
            {showError && !title.trim() && (
              <p id="case-title-error" className="text-sm text-destructive">
                {t("cases.form.titleRequired")}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="case-number" className="gap-1.5">
                {t("cases.form.caseNumberLabel")} {optional}
              </Label>
              <Input
                id="case-number"
                className="h-11"
                value={caseNumber}
                placeholder={t("cases.form.caseNumberPlaceholder")}
                onChange={(e) => setCaseNumber(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="case-court" className="gap-1.5">
                {t("cases.form.courtLabel")} {optional}
              </Label>
              <Input
                id="case-court"
                className="h-11"
                value={court}
                placeholder={t("cases.form.courtPlaceholder")}
                onChange={(e) => setCourt(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="case-description" className="gap-1.5">
              {t("cases.form.notesLabel")} {optional}
            </Label>
            <Textarea
              id="case-description"
              rows={3}
              value={description}
              placeholder={t("cases.form.notesPlaceholder")}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" size="lg" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {initial ? t("common.save") : t("common.create")}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
