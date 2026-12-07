// File rules shared by the upload panel (FR-B1). Express and the storage bucket check again.

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export type AllowedMime = "application/pdf" | "image/jpeg" | "image/png";

const BY_EXTENSION: Record<string, AllowedMime> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

const EXTENSION_FOR: Record<AllowedMime, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export const ACCEPT = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
};

/** Type from the browser, or from the extension when the browser gives none. */
export function detectMime(file: File): AllowedMime | null {
  const fromType = Object.keys(EXTENSION_FOR).includes(file.type) ? (file.type as AllowedMime) : null;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return fromType ?? BY_EXTENSION[ext] ?? null;
}

export type FileProblem = "unsupported_type" | "file_too_large" | "empty_file";

export function checkFile(file: File): FileProblem | null {
  if (!detectMime(file)) return "unsupported_type";
  if (file.size === 0) return "empty_file";
  if (file.size > MAX_FILE_BYTES) return "file_too_large";
  return null;
}

/**
 * Storage keys must be plain ASCII, while lawyers name files in Arabic. The original
 * name is kept in case_documents.file_name; the object itself is stored as original.<ext>.
 */
export function storagePath(ownerId: string, caseId: string, documentId: string, mime: AllowedMime): string {
  return `${ownerId}/${caseId}/${documentId}/original.${EXTENSION_FOR[mime]}`;
}

/** SHA-256 fingerprint (FR-B8) used for the duplicate warning. */
export async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
