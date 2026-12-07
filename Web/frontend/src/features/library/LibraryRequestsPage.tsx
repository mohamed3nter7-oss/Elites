import { AlertCircle, BookPlus, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LibraryRequestDialog } from "./LibraryRequestDialog";
import { RequestCard } from "./RequestBits";
import { useMyLibraryRequests } from "./useLibraryRequests";

/** The lawyer's requests to add a law, ruling collection or book to the legal library. */
export function LibraryRequestsPage() {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useMyLibraryRequests();
  const [open, setOpen] = useState(false);
  const empty = !isLoading && !isError && (data?.length ?? 0) === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("library.title")}
        description={t("library.subtitle")}
        actions={
          !empty && (
            <Button size="lg" onClick={() => setOpen(true)}>
              <Plus className="size-4" aria-hidden />
              {t("library.new")}
            </Button>
          )
        }
      />

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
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
      ) : empty ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-secondary">
            <BookPlus className="size-7 text-brass-ink" aria-hidden />
          </span>
          <div className="max-w-md">
            <h2 className="text-lg font-semibold">{t("library.emptyTitle")}</h2>
            <p className="mt-1 text-muted-foreground">{t("library.emptyBody")}</p>
          </div>
          <Button size="lg" onClick={() => setOpen(true)}>
            <Plus className="size-4" aria-hidden />
            {t("library.new")}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {data!.map((r) => (
            <RequestCard key={r.id} request={r} />
          ))}
        </div>
      )}

      <LibraryRequestDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
