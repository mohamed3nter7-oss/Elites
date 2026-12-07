import { AlertCircle, Inbox, LibraryBig, Loader2, ShieldAlert, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { FullPageSpinner } from "@/components/FullPageSpinner";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { AdminLibraryRequest, LibraryRequestStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LibraryUploadDialog } from "./LibraryUploadDialog";
import { RequestCard } from "./RequestBits";
import { useAdminLibraryRequests, useMe, useReviewLibraryRequest } from "./useLibraryRequests";

const STATUSES: LibraryRequestStatus[] = ["pending", "in_review", "added", "rejected"];
type Filter = LibraryRequestStatus | "all";

/** Admin inbox: every lawyer's library requests, with status and a reply note. */
export function AdminRequestsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const isAdmin = me.data?.is_admin === true;
  const { data, isLoading, isError, refetch } = useAdminLibraryRequests(isAdmin);
  const [filter, setFilter] = useState<Filter>("pending");
  const [adding, setAdding] = useState<AdminLibraryRequest | null>(null);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, pending: 0, in_review: 0, added: 0, rejected: 0 };
    for (const r of data ?? []) {
      c[r.status] += 1;
      c.all += 1;
    }
    return c;
  }, [data]);
  const visible = (data ?? []).filter((r) => filter === "all" || r.status === filter);

  if (me.isLoading) return <FullPageSpinner />;
  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-10 text-center">
        <ShieldAlert className="size-8 text-muted-foreground" aria-hidden />
        <p>{t("errors.forbidden")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t("nav.adminGroup")} title={t("admin.title")} description={t("admin.subtitle")} />

      <div role="tablist" className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border bg-card p-1">
        {(["pending", "in_review", "added", "rejected", "all"] as const).map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
              filter === key ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {key === "all" ? t("admin.all") : t(`library.status.${key}`)}
            <span
              className={cn(
                "rounded-full px-1.5 text-xs tabular-nums",
                filter === key ? "bg-primary-foreground/15" : "bg-secondary",
              )}
            >
              {formatNumber(counts[key])}
            </span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-10 text-center">
          <AlertCircle className="size-8 text-destructive" aria-hidden />
          <p>{t("library.loadError")}</p>
          <Button variant="outline" onClick={() => refetch()}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          <Inbox className="size-8" aria-hidden />
          <p>{t("admin.empty")}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((r) => (
            <AdminRequestCard key={`${r.id}:${r.updated_at}`} request={r} onAddToLibrary={setAdding} />
          ))}
        </div>
      )}

      <LibraryUploadDialog
        open={Boolean(adding)}
        onOpenChange={(open) => !open && setAdding(null)}
        fromRequest={adding}
      />
    </div>
  );
}

function AdminRequestCard({
  request,
  onAddToLibrary,
}: {
  request: AdminLibraryRequest;
  onAddToLibrary: (request: AdminLibraryRequest) => void;
}) {
  const { t } = useTranslation();
  const review = useReviewLibraryRequest();
  const [status, setStatus] = useState<LibraryRequestStatus>(request.status);
  const [note, setNote] = useState(request.admin_note ?? "");
  const dirty = status !== request.status || note.trim() !== (request.admin_note ?? "");

  function save() {
    review.mutate(
      { id: request.id, status, admin_note: note.trim() },
      {
        onSuccess: () => toast.success(t("admin.savedToast")),
        onError: (err) => toast.error(errorText(t, err)),
      },
    );
  }

  const requester = (
    <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-b pb-3 text-sm">
      <UserRound className="size-4 text-muted-foreground" aria-hidden />
      <span className="font-medium" dir="auto">
        {request.requester_name || t("admin.unknownUser")}
      </span>
      {request.requester_email && (
        <span className="text-muted-foreground" dir="ltr">
          {request.requester_email}
        </span>
      )}
    </p>
  );

  return (
    <RequestCard request={request} asAdmin header={requester}>
      <div className="mt-5 grid gap-3 border-t pt-4 sm:grid-cols-[14rem_1fr]">
        <div className="space-y-2">
          <Label htmlFor={`st-${request.id}`}>{t("admin.status")}</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as LibraryRequestStatus)}>
            <SelectTrigger id={`st-${request.id}`} className="h-10 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`library.status.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`note-${request.id}`}>{t("admin.note")}</Label>
          <Textarea
            id={`note-${request.id}`}
            rows={2}
            dir="auto"
            maxLength={1000}
            value={note}
            placeholder={t("admin.notePlaceholder")}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={save} disabled={!dirty || review.isPending}>
          {review.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t("common.save")}
        </Button>
        {request.status !== "added" && request.status !== "rejected" && (
          <Button variant="outline" onClick={() => onAddToLibrary(request)}>
            <LibraryBig className="size-4" aria-hidden />
            {t("adminLibrary.addFromRequest")}
          </Button>
        )}
        {request.reviewed_at && (
          <span className="text-xs text-muted-foreground">
            {t("admin.lastReviewed", { when: formatDateTime(request.reviewed_at) })}
          </span>
        )}
      </div>
    </RequestCard>
  );
}
