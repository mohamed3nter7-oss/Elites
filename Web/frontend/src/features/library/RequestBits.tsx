import { CheckCircle2, CircleDashed, ExternalLink, Eye, FileText, Loader2, XCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/api";
import { formatBytes, formatDate, localizeDigits } from "@/lib/format";
import type { LibraryRequest, LibraryRequestStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { openRequestFile } from "./useLibraryRequests";

const STATUS_STYLE: Record<LibraryRequestStatus, { icon: typeof CheckCircle2; className: string }> = {
  pending: { icon: CircleDashed, className: "bg-status-pending/10 text-status-pending" },
  in_review: { icon: Eye, className: "bg-status-processing/10 text-status-processing" },
  added: { icon: CheckCircle2, className: "bg-status-ready/10 text-status-ready" },
  rejected: { icon: XCircle, className: "bg-status-failed/10 text-status-failed" },
};

export function RequestStatusBadge({ status }: { status: LibraryRequestStatus }) {
  const { t } = useTranslation();
  const { icon: Icon, className } = STATUS_STYLE[status];
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold", className)}>
      <Icon className="size-3.5" aria-hidden />
      {t(`library.status.${status}`)}
    </span>
  );
}

/** One request: what was asked, the attachment and link, and the admin's reply. */
export function RequestCard({
  request,
  asAdmin = false,
  header,
  children,
}: {
  request: LibraryRequest;
  asAdmin?: boolean;
  header?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [opening, setOpening] = useState(false);
  const lawRef =
    request.law_number || request.law_year
      ? t("library.lawRef", {
          number: localizeDigits(request.law_number ?? "—"),
          year: request.law_year ? localizeDigits(request.law_year) : "—",
        })
      : null;

  async function openFile() {
    setOpening(true);
    try {
      await openRequestFile(request.id, asAdmin);
    } catch (err) {
      toast.error(errorText(t, err, "file_not_found"));
    } finally {
      setOpening(false);
    }
  }

  return (
    <article className="rounded-2xl border bg-card p-5 shadow-xs">
      {header}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            {t(`library.kind.${request.kind}`)} · {formatDate(request.created_at)}
          </p>
          <h3 className="mt-1 text-base font-semibold break-words" dir="auto">
            {request.title}
          </h3>
          {lawRef && <p className="mt-0.5 text-sm text-muted-foreground">{lawRef}</p>}
        </div>
        <RequestStatusBadge status={request.status} />
      </div>

      {request.details && (
        <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-foreground/90" dir="auto">
          {request.details}
        </p>
      )}

      {(request.attachment_name || request.source_url) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {request.attachment_name && (
            <Button variant="outline" size="sm" className="max-w-full gap-2" onClick={openFile} disabled={opening}>
              {opening ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileText className="size-4" aria-hidden />}
              <span className="truncate" dir="auto">
                {request.attachment_name}
              </span>
              {request.attachment_size ? (
                <span className="text-xs text-muted-foreground">{formatBytes(request.attachment_size)}</span>
              ) : null}
            </Button>
          )}
          {request.source_url && (
            <Button variant="outline" size="sm" className="max-w-full gap-2" asChild>
              <a href={request.source_url} target="_blank" rel="noopener noreferrer nofollow">
                <ExternalLink className="size-4" aria-hidden />
                <span className="max-w-64 truncate" dir="ltr">
                  {request.source_url.replace(/^https?:\/\//i, "")}
                </span>
              </a>
            </Button>
          )}
        </div>
      )}

      {!asAdmin && request.admin_note && (
        <div className="mt-4 rounded-xl bg-secondary/60 p-3 text-sm">
          <p className="font-semibold">{t("library.adminReply")}</p>
          <p className="mt-1 whitespace-pre-line text-muted-foreground" dir="auto">
            {request.admin_note}
          </p>
        </div>
      )}

      {children}
    </article>
  );
}
