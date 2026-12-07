import { FileText, FileUp, Loader2, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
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
import { uploadToStorage } from "@/features/files/uploadToStorage";
import { errorText } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { LEGAL_CORPUS_BUCKET } from "@/lib/supabase";
import type { LegalSourceType, LegalStatus, LibraryRequest } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { useAddLibraryFile } from "./useAdminLibrary";

const MAX_BYTES = 50 * 1024 * 1024;
const SOURCE_TYPES: LegalSourceType[] = ["legislation", "case_law", "doctrine"];
const LEGAL_STATUSES: LegalStatus[] = ["in_force", "not_yet_in_force", "repealed"];

/** Keeps digits only, turning Arabic-Indic digits into 0-9. */
function asciiDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^0-9]/g, "");
}

function kindToType(kind: LibraryRequest["kind"]): LegalSourceType {
  return kind === "law" ? "legislation" : kind === "cassation" ? "case_law" : "doctrine";
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Filled in from a lawyer's library request; its attached PDF can be used as is. */
  fromRequest?: Pick<LibraryRequest, "id" | "kind" | "title" | "law_number" | "law_year" | "attachment_name"> | null;
}

/**
 * Admin: add a law, a ruling collection or a book to the legal library. The PDF goes
 * straight to private storage, then the API registers it and n8n reads and indexes it.
 */
export function LibraryUploadDialog({ open, onOpenChange, fromRequest }: Props) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const add = useAddLibraryFile();
  const fileInput = useRef<HTMLInputElement>(null);
  const abortUpload = useRef<(() => void) | null>(null);

  const [sourceType, setSourceType] = useState<LegalSourceType>("legislation");
  const [title, setTitle] = useState("");
  const [lawNumber, setLawNumber] = useState("");
  const [lawYear, setLawYear] = useState("");
  const [status, setStatus] = useState<LegalStatus>("in_force");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [useAttachment, setUseAttachment] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSourceType(fromRequest ? kindToType(fromRequest.kind) : "legislation");
    setTitle(fromRequest?.title ?? "");
    setLawNumber(asciiDigits(fromRequest?.law_number ?? ""));
    setLawYear(fromRequest?.law_year ? String(fromRequest.law_year) : "");
    setStatus("in_force");
    setEffectiveFrom("");
    setFile(null);
    setUseAttachment(Boolean(fromRequest?.attachment_name));
    setProgress(null);
    setShowErrors(false);
  }, [open, fromRequest]);

  const isLaw = sourceType === "legislation";
  const year = lawYear ? Number(lawYear) : null;
  const titleError = title.trim().length < 2;
  const numberError = isLaw && !lawNumber;
  const yearError = isLaw ? !year || year < 1800 || year > 2100 : Boolean(year && (year < 1800 || year > 2100));
  const fileError = !useAttachment && !file;
  const busy = progress !== null || add.isPending;

  function pickFile(f: File | undefined) {
    if (!f) return;
    const isPdf = f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) return toast.error(t("errors.pdf_only"));
    if (f.size === 0) return toast.error(t("errors.empty_file"));
    if (f.size > MAX_BYTES) return toast.error(t("errors.file_too_large"));
    setFile(f);
    setUseAttachment(false);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    pickFile(e.dataTransfer.files?.[0]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (titleError || numberError || yearError || fileError) {
      setShowErrors(true);
      return;
    }
    if (!session) return;

    let storage_path: string | undefined;
    if (!useAttachment && file) {
      // Storage keys must be ASCII; the title carries the real name.
      storage_path = `${crypto.randomUUID()}/original.pdf`;
      setProgress(0);
      const upload = uploadToStorage(storage_path, file, "application/pdf", session.access_token, setProgress, LEGAL_CORPUS_BUCKET);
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
    }

    add.mutate(
      {
        title: title.trim(),
        source_type: sourceType,
        status,
        law_number: isLaw ? lawNumber : lawNumber || undefined,
        law_year: year,
        effective_from: effectiveFrom || undefined,
        ...(useAttachment && fromRequest ? { library_request_id: fromRequest.id } : { storage_path }),
      },
      {
        onSuccess: () => {
          setProgress(null);
          toast.success(t("adminLibrary.addedToast"));
          onOpenChange(false);
        },
        onError: (err) => {
          setProgress(null);
          toast.error(errorText(t, err));
        },
      },
    );
  }

  function close(next: boolean) {
    if (!next && abortUpload.current) abortUpload.current();
    onOpenChange(next);
  }

  const optional = <span className="text-xs font-normal text-muted-foreground">({t("common.optional")})</span>;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("adminLibrary.form.title")}</DialogTitle>
          <DialogDescription>{t("adminLibrary.form.description")}</DialogDescription>
        </DialogHeader>

        <form id="library-upload" onSubmit={submit} className="space-y-4" noValidate>
          {/* ---- The PDF ------------------------------------------------------ */}
          <div className="space-y-2">
            <Label>{t("adminLibrary.form.file")}</Label>
            {fromRequest?.attachment_name && (
              <button
                type="button"
                onClick={() => {
                  setUseAttachment(true);
                  setFile(null);
                }}
                aria-pressed={useAttachment}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border p-3 text-start transition-colors",
                  useAttachment ? "border-primary/40 bg-accent/60 ring-1 ring-primary/30" : "hover:bg-secondary/60",
                )}
              >
                <Paperclip className="size-5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{t("adminLibrary.form.useAttachment")}</span>
                  <span className="block truncate text-xs text-muted-foreground" dir="auto">
                    {fromRequest.attachment_name}
                  </span>
                </span>
              </button>
            )}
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
                {!busy && (
                  <Button type="button" variant="ghost" size="icon" onClick={() => setFile(null)} aria-label={t("library.form.removeFile")}>
                    <X className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={cn(
                  "flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
                  dragging ? "border-primary bg-accent/60" : "hover:border-primary/40 hover:bg-secondary/50",
                  showErrors && fileError && "border-destructive/60",
                )}
              >
                <span className="flex size-11 items-center justify-center rounded-xl bg-accent">
                  <FileUp className="size-5 text-primary" aria-hidden />
                </span>
                <span className="text-sm font-medium">
                  {fromRequest?.attachment_name ? t("adminLibrary.form.uploadOther") : t("adminLibrary.form.drop")}
                </span>
                <span className="text-xs text-muted-foreground">{t("adminLibrary.form.fileHint")}</span>
              </button>
            )}
            {showErrors && fileError && <p className="text-sm text-destructive">{t("adminLibrary.form.fileRequired")}</p>}
          </div>

          {/* ---- What it is --------------------------------------------------- */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="lu-type">{t("adminLibrary.form.type")}</Label>
              <Select value={sourceType} onValueChange={(v) => setSourceType(v as LegalSourceType)}>
                <SelectTrigger id="lu-type" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SOURCE_TYPES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`adminLibrary.type.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lu-status">{t("adminLibrary.form.legalStatus")}</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as LegalStatus)}>
                <SelectTrigger id="lu-status" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LEGAL_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`adminLibrary.legalStatus.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="lu-title">{t("adminLibrary.form.name")}</Label>
            <Input
              id="lu-title"
              className="h-11"
              dir="auto"
              maxLength={200}
              value={title}
              placeholder={t(`adminLibrary.form.namePlaceholder.${sourceType}`)}
              aria-invalid={showErrors && titleError}
              onChange={(e) => setTitle(e.target.value)}
            />
            {showErrors && titleError && <p className="text-sm text-destructive">{t("library.form.nameRequired")}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="lu-number" className="gap-1.5">
                {t("library.form.lawNumber")} {!isLaw && optional}
              </Label>
              <Input
                id="lu-number"
                className="h-11"
                inputMode="numeric"
                maxLength={5}
                value={lawNumber}
                aria-invalid={showErrors && numberError}
                onChange={(e) => setLawNumber(asciiDigits(e.target.value))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lu-year" className="gap-1.5">
                {t("library.form.lawYear")} {!isLaw && optional}
              </Label>
              <Input
                id="lu-year"
                className="h-11"
                inputMode="numeric"
                maxLength={4}
                value={lawYear}
                aria-invalid={showErrors && yearError}
                onChange={(e) => setLawYear(asciiDigits(e.target.value))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lu-effective" className="gap-1.5">
                {t("adminLibrary.form.effectiveFrom")} {optional}
              </Label>
              <Input
                id="lu-effective"
                type="date"
                className="h-11"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </div>
          </div>
          {showErrors && (numberError || yearError) && (
            <p className="text-sm text-destructive">{t("adminLibrary.form.lawRefRequired")}</p>
          )}
          {isLaw && <p className="text-xs text-muted-foreground">{t("adminLibrary.form.replaceHint")}</p>}
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => close(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="library-upload" disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {progress !== null ? t("library.form.uploading") : t("adminLibrary.form.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
