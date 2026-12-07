import { FileText, Loader2, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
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
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/api";
import { MAX_FILE_BYTES } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { LIBRARY_REQUESTS_BUCKET } from "@/lib/supabase";
import type { LibraryRequestKind } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";
import { uploadToStorage } from "@/features/files/uploadToStorage";
import { useCreateLibraryRequest } from "./useLibraryRequests";

export const REQUEST_KINDS: LibraryRequestKind[] = ["law", "cassation", "book", "other"];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Prefill, e.g. from an article look-up that found nothing. */
  initial?: { kind?: LibraryRequestKind; title?: string; law_number?: string; law_year?: number | null };
}

/** Keeps digits only, turning Arabic-Indic digits into 0-9. */
function asciiDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^0-9]/g, "");
}

function pdfProblem(file: File): "pdf_only" | "file_too_large" | "empty_file" | null {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return "pdf_only";
  if (file.size === 0) return "empty_file";
  if (file.size > MAX_FILE_BYTES) return "file_too_large";
  return null;
}

export function LibraryRequestDialog({ open, onOpenChange, initial }: Props) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const create = useCreateLibraryRequest();
  const fileInput = useRef<HTMLInputElement>(null);
  const abortUpload = useRef<(() => void) | null>(null);

  const [kind, setKind] = useState<LibraryRequestKind>("law");
  const [title, setTitle] = useState("");
  const [lawNumber, setLawNumber] = useState("");
  const [lawYear, setLawYear] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [details, setDetails] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKind(initial?.kind ?? "law");
    setTitle(initial?.title ?? "");
    setLawNumber(initial?.law_number ?? "");
    setLawYear(initial?.law_year ? String(initial.law_year) : "");
    setSourceUrl("");
    setDetails("");
    setFile(null);
    setProgress(null);
    setShowErrors(false);
    // Reset only when the dialog opens: a parent re-render must not wipe what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const year = lawYear.trim() ? Number(lawYear.trim()) : null;
  const titleError = title.trim().length < 2;
  const yearError = year !== null && (!Number.isInteger(year) || year < 1800 || year > 2100);
  const urlError = sourceUrl.trim() !== "" && !/^https?:\/\/\S+$/i.test(sourceUrl.trim());
  const busy = progress !== null || create.isPending;
  const showLawFields = kind === "law";

  function pickFile(f: File | undefined) {
    if (!f) return;
    const problem = pdfProblem(f);
    if (problem) {
      toast.error(t(`errors.${problem}`));
      return;
    }
    setFile(f);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (titleError || yearError || urlError) {
      setShowErrors(true);
      return;
    }
    if (!session) return;
    const id = crypto.randomUUID();

    let attachment: { storage_path: string; file_name: string } | undefined;
    if (file) {
      // Storage keys must be ASCII; the original name travels separately.
      const storage_path = `${session.user.id}/${id}/original.pdf`;
      setProgress(0);
      const upload = uploadToStorage(
        storage_path,
        file,
        "application/pdf",
        session.access_token,
        setProgress,
        LIBRARY_REQUESTS_BUCKET,
      );
      abortUpload.current = upload.abort;
      try {
        await upload.promise;
      } catch {
        setProgress(null);
        toast.error(t("errors.upload_failed"));
        return;
      } finally {
        abortUpload.current = null;
      }
      attachment = { storage_path, file_name: file.name };
    }

    create.mutate(
      {
        id,
        kind,
        title: title.trim(),
        law_number: showLawFields ? lawNumber.trim() : "",
        law_year: showLawFields ? year : null,
        source_url: sourceUrl.trim(),
        details: details.trim(),
        attachment,
      },
      {
        onSuccess: () => {
          toast.success(t("library.sentToast"));
          onOpenChange(false);
        },
        onError: (err) => toast.error(errorText(t, err)),
        onSettled: () => setProgress(null),
      },
    );
  }

  const optional = <span className="text-xs font-normal text-muted-foreground">({t("common.optional")})</span>;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) abortUpload.current?.();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader className="text-start">
            <DialogTitle>{t("library.form.title")}</DialogTitle>
            <DialogDescription>{t("library.form.description")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="lr-kind">{t("library.form.kind")}</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as LibraryRequestKind)}>
              <SelectTrigger id="lr-kind" className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REQUEST_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`library.kind.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="lr-title">{t("library.form.name")}</Label>
            <Input
              id="lr-title"
              className="h-11"
              dir="auto"
              value={title}
              maxLength={300}
              placeholder={t(`library.form.namePlaceholder.${kind}`)}
              aria-invalid={showErrors && titleError}
              aria-describedby={showErrors && titleError ? "lr-title-error" : undefined}
              onChange={(e) => setTitle(e.target.value)}
            />
            {showErrors && titleError && (
              <p id="lr-title-error" className="text-sm text-destructive">
                {t("library.form.nameRequired")}
              </p>
            )}
          </div>

          {showLawFields && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="lr-number" className="gap-1.5">
                  {t("library.form.lawNumber")} {optional}
                </Label>
                <Input
                  id="lr-number"
                  className="h-11"
                  inputMode="numeric"
                  maxLength={20}
                  value={lawNumber}
                  onChange={(e) => setLawNumber(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lr-year" className="gap-1.5">
                  {t("library.form.lawYear")} {optional}
                </Label>
                <Input
                  id="lr-year"
                  className="h-11"
                  inputMode="numeric"
                  maxLength={4}
                  value={lawYear}
                  aria-invalid={showErrors && yearError}
                  onChange={(e) => setLawYear(asciiDigits(e.target.value))}
                />
                {showErrors && yearError && <p className="text-sm text-destructive">{t("library.form.yearInvalid")}</p>}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="lr-url" className="gap-1.5">
              {t("library.form.link")} {optional}
            </Label>
            <Input
              id="lr-url"
              type="url"
              dir="ltr"
              className="h-11"
              value={sourceUrl}
              placeholder="https://"
              aria-invalid={showErrors && urlError}
              onChange={(e) => setSourceUrl(e.target.value)}
            />
            {showErrors && urlError && <p className="text-sm text-destructive">{t("library.form.linkInvalid")}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="lr-details" className="gap-1.5">
              {t("library.form.details")} {optional}
            </Label>
            <Textarea
              id="lr-details"
              rows={3}
              dir="auto"
              maxLength={2000}
              value={details}
              placeholder={t("library.form.detailsPlaceholder")}
              onChange={(e) => setDetails(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label className="gap-1.5">
              {t("library.form.attach")} {optional}
            </Label>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {file ? (
              <div className="flex items-center gap-3 rounded-xl border bg-secondary/40 p-3">
                <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" dir="auto">
                    {file.name}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
                  {progress !== null && <Progress value={progress * 100} className="mt-2 h-1.5" />}
                </div>
                {progress === null && (
                  <Button type="button" variant="ghost" size="icon" onClick={() => setFile(null)} aria-label={t("library.form.removeFile")}>
                    <X className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
            ) : (
              <Button type="button" variant="outline" className="h-11 w-full justify-start gap-2" onClick={() => fileInput.current?.click()}>
                <Paperclip className="size-4" aria-hidden />
                {t("library.form.attachButton")}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">{t("library.form.attachHint")}</p>
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" size="lg" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {progress !== null ? t("library.form.uploading") : t("library.form.send")}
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
