import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";

// Must be set in the same module that renders <Document> (react-pdf README).
pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

// Served from our own origin by the Vite plugin in vite.config.ts (no third-party CDN).
const OPTIONS = {
  cMapUrl: "/pdfjs/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
  iccUrl: "/pdfjs/iccs/",
};

/** One page of a PDF, sized to its container. Loaded lazily: only when a source is opened. */
export default function PdfPane({
  file,
  page,
  zoom,
  onPageCount,
  onError,
  loadingLabel,
}: {
  file: Blob;
  page: number;
  zoom: number;
  onPageCount: (n: number) => void;
  onError: () => void;
  loadingLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const spinner = (
    <div className="flex h-96 items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      {loadingLabel}
    </div>
  );

  return (
    <div ref={box} className="w-full" dir="ltr">
      {width > 0 && (
        <Document
          file={file}
          options={OPTIONS}
          onLoadSuccess={(pdf) => onPageCount(pdf.numPages)}
          onLoadError={onError}
          loading={spinner}
          error={<span />}
        >
          <Page
            pageNumber={page}
            width={Math.round(width * zoom)}
            renderAnnotationLayer={false}
            loading={spinner}
            className="mx-auto w-fit overflow-hidden rounded-md shadow-md ring-1 ring-black/5"
          />
        </Document>
      )}
    </div>
  );
}
