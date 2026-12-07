import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileWarning,
  Quote,
  ScanText,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { CITATION_COLUMNS, type CaseDocument, type Citation, type PageQuality } from "@/lib/types";
import { cn } from "@/lib/utils";
import { documentsQuery } from "@/features/files/useCaseDocuments";

const PdfPane = lazy(() => import("./PdfPane"));

interface PageInfo {
  page_number: number;
  quality: PageQuality;
  ocr_confidence: number | null;
  text: string | null;
}

/**
 * The original file, downloaded through a short-lived signed link (FR-F3). The bytes are
 * kept in memory, so the 5-minute link never expires mid-reading; a failed download asks
 * for a fresh link once (UF-07: "the viewer asks for a fresh one automatically").
 */
function useSourceFile(docId: string | null) {
  return useQuery({
    queryKey: ["source-file", docId],
    enabled: !!docId,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const { signed_url } = await apiFetch<{ signed_url: string }>(`/api/documents/${docId}/signed-url`);
      const res = await fetch(signed_url);
      if (!res.ok) throw new ApiError(res.status, "file_not_found", "Download failed");
      return await res.blob();
    },
  });
}

/**
 * S-08 Source viewer (UF-07). Opened from any citation chip through the URL
 * (?doc=&page=&cite=), so a cited page can be linked, reloaded and closed with Back.
 */
export function SourceViewer({ caseId }: { caseId: string }) {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const docId = params.get("doc");
  const citeId = params.get("cite");
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const open = !!docId;
  const rtl = i18n.language === "ar";

  const docs = useQuery({ ...documentsQuery(caseId), enabled: open });
  const doc = docs.data?.find((d) => d.id === docId);

  const file = useSourceFile(docId);

  const citation = useQuery({
    queryKey: ["citation", citeId],
    enabled: !!citeId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from("citations").select(CITATION_COLUMNS).eq("id", citeId!).maybeSingle();
      if (error) throw error;
      return data as Citation | null;
    },
  });

  const pageInfo = useQuery({
    queryKey: ["document-page", docId, page],
    enabled: open,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("document_pages")
        .select("page_number, quality, ocr_confidence, text")
        .eq("document_id", docId!)
        .eq("page_number", page)
        .maybeSingle();
      if (error) throw error;
      return data as PageInfo | null;
    },
  });

  const [pdfPages, setPdfPages] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [renderFailed, setRenderFailed] = useState(false);
  useEffect(() => {
    setPdfPages(null);
    setZoom(1);
    setRenderFailed(false);
  }, [docId]);

  const total = pdfPages ?? doc?.page_count ?? null;

  function close() {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("doc");
        next.delete("page");
        next.delete("cite");
        return next;
      },
      { preventScrollReset: true },
    );
  }

  function goTo(n: number) {
    const clamped = Math.max(1, total ? Math.min(total, n) : n);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("page", String(clamped));
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }

  function openOriginal() {
    if (!file.data) return;
    const url = URL.createObjectURL(file.data);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const excerpt = citation.data?.document_id === docId ? citation.data?.quoted_excerpt : null;
  const fileName = doc?.file_name ?? citation.data?.file_name ?? "";

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()}>
      <SheetContent
        side={rtl ? "left" : "right"}
        showCloseButton={false}
        className="w-full gap-0 p-0 sm:max-w-[min(76rem,96vw)]"
      >
        {/* Header: file, page navigation, zoom, open original, close */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3">
          <div className="min-w-0 flex-1 basis-56">
            <SheetTitle className="truncate text-base" title={fileName}>
              {fileName || t("viewer.title")}
            </SheetTitle>
            <SheetDescription className="text-xs">
              {total
                ? t("viewer.pageOf", { n: formatNumber(page), total: formatNumber(total) })
                : t("viewer.page", { n: formatNumber(page) })}
            </SheetDescription>
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="outline"
              onClick={() => goTo(page - 1)}
              disabled={page <= 1}
              aria-label={t("viewer.prev")}
              title={t("viewer.prev")}
            >
              {rtl ? <ChevronRight className="size-4" aria-hidden /> : <ChevronLeft className="size-4" aria-hidden />}
            </Button>
            <span className="min-w-16 text-center text-sm tabular-nums">
              {formatNumber(page)}
              {total ? ` / ${formatNumber(total)}` : ""}
            </span>
            <Button
              size="icon-sm"
              variant="outline"
              onClick={() => goTo(page + 1)}
              disabled={!!total && page >= total}
              aria-label={t("viewer.next")}
              title={t("viewer.next")}
            >
              {rtl ? <ChevronLeft className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
            </Button>
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}
              disabled={zoom <= 0.6}
              aria-label={t("viewer.zoomOut")}
              title={t("viewer.zoomOut")}
            >
              <ZoomOut className="size-4" aria-hidden />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(1)))}
              disabled={zoom >= 2.4}
              aria-label={t("viewer.zoomIn")}
              title={t("viewer.zoomIn")}
            >
              <ZoomIn className="size-4" aria-hidden />
            </Button>
            <Button size="sm" variant="ghost" onClick={openOriginal} disabled={!file.data}>
              <ExternalLink className="size-4" aria-hidden />
              <span className="hidden md:inline">{t("viewer.openOriginal")}</span>
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={close} aria-label={t("viewer.close")} title={t("viewer.close")}>
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_22rem] lg:overflow-hidden">
          {/* The original page */}
          <div className="min-h-0 overflow-auto bg-secondary/50 p-3 sm:p-5">
            {file.isError || renderFailed ? (
              <div className="flex h-80 flex-col items-center justify-center gap-3 text-center text-muted-foreground">
                <FileWarning className="size-10" aria-hidden />
                <p>{t("viewer.loadError")}</p>
                <Button variant="outline" size="sm" onClick={() => void file.refetch()}>
                  {t("common.tryAgain")}
                </Button>
              </div>
            ) : !file.data || !doc ? (
              <Skeleton className="mx-auto aspect-[1/1.414] w-full max-w-3xl rounded-md" />
            ) : (
              <SourcePage
                doc={doc}
                file={file.data}
                page={page}
                zoom={zoom}
                onPageCount={setPdfPages}
                onError={() => setRenderFailed(true)}
              />
            )}
          </div>

          {/* Evidence panel: page warning, cited excerpt, extracted text */}
          <aside className="space-y-4 border-t p-4 lg:overflow-y-auto lg:border-s lg:border-t-0">
            <QualityWarning quality={pageInfo.data?.quality} />

            {citeId && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <Quote className="size-4 text-primary" aria-hidden />
                  {t("viewer.excerpt")}
                </h3>
                {citation.isLoading ? (
                  <Skeleton className="h-20 rounded-xl" />
                ) : excerpt ? (
                  <blockquote
                    className="rounded-xl border-s-4 border-primary/60 bg-primary/[0.05] p-3 text-[15px] leading-7"
                    dir="auto"
                  >
                    {excerpt}
                  </blockquote>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("viewer.noExcerpt")}</p>
                )}
                <p className="text-xs text-muted-foreground">{t("viewer.noHighlight")}</p>
                {citation.data?.page_number && citation.data.page_number !== page && (
                  <Button variant="link" size="sm" className="h-auto px-0" onClick={() => goTo(citation.data!.page_number!)}>
                    {t("viewer.backToCited", { n: formatNumber(citation.data.page_number) })}
                  </Button>
                )}
              </section>
            )}

            <ExtractedText info={pageInfo.data} loading={pageInfo.isLoading} />
          </aside>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function SourcePage({
  doc,
  file,
  page,
  zoom,
  onPageCount,
  onError,
}: {
  doc: CaseDocument;
  file: Blob;
  page: number;
  zoom: number;
  onPageCount: (n: number) => void;
  onError: () => void;
}) {
  const { t } = useTranslation();
  const imageUrl = useMemo(
    () => (doc.mime_type === "application/pdf" ? null : URL.createObjectURL(file)),
    [doc.mime_type, file],
  );
  useEffect(() => () => void (imageUrl && URL.revokeObjectURL(imageUrl)), [imageUrl]);

  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={doc.file_name}
        onError={onError}
        style={{ width: `${zoom * 100}%` }}
        className="mx-auto h-auto max-w-none rounded-md shadow-md ring-1 ring-black/5"
      />
    );
  }
  return (
    <Suspense fallback={<Skeleton className="mx-auto aspect-[1/1.414] w-full max-w-3xl rounded-md" />}>
      <PdfPane
        file={file}
        page={page}
        zoom={zoom}
        onPageCount={onPageCount}
        onError={onError}
        loadingLabel={t("viewer.loading")}
      />
    </Suspense>
  );
}

function QualityWarning({ quality }: { quality: PageQuality | undefined }) {
  const { t } = useTranslation();
  if (!quality || quality === "ok") return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2 rounded-xl border p-3 text-sm font-medium",
        quality === "unreadable"
          ? "border-status-failed/40 bg-status-failed/10 text-status-failed"
          : "border-status-review/50 bg-status-review/15 text-warn-ink",
      )}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      {t(`viewer.quality.${quality}`)}
    </div>
  );
}

function ExtractedText({ info, loading }: { info: PageInfo | null | undefined; loading: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <section className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-sm font-bold"
      >
        <ScanText className="size-4 text-primary" aria-hidden />
        {t("viewer.extracted")}
        <span className="ms-auto text-xs font-medium text-primary">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <>
          <p className="text-xs text-muted-foreground">{t("viewer.extractedHint")}</p>
          {loading ? (
            <Skeleton className="h-32 rounded-xl" />
          ) : info?.text ? (
            <p className="max-h-[50vh] overflow-y-auto rounded-xl bg-secondary/50 p-3 text-sm leading-7 whitespace-pre-line" dir="auto">
              {info.text}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{t("viewer.noExtracted")}</p>
          )}
        </>
      )}
    </section>
  );
}
