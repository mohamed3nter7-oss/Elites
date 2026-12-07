import { CASE_DOCUMENTS_BUCKET, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase";

export class UploadError extends Error {
  constructor(public readonly status: number) {
    super(`upload failed (${status})`);
  }
}

/**
 * Uploads the original straight to private storage (AD-06: Express on Vercel cannot take a
 * 50 MB body). Uses XHR rather than supabase-js so the lawyer sees real upload progress.
 * Storage RLS only allows writing inside {own user id}/{own case id}/.
 */
export function uploadToStorage(
  path: string,
  file: File,
  contentType: string,
  accessToken: string,
  onProgress: (fraction: number) => void,
  bucket: string = CASE_DOCUMENTS_BUCKET,
): { promise: Promise<void>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<void>((resolve, reject) => {
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    xhr.open("POST", `${SUPABASE_URL}/storage/v1/object/${bucket}/${encoded}`);
    xhr.setRequestHeader("authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("apikey", SUPABASE_ANON_KEY);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new UploadError(xhr.status)));
    xhr.onerror = () => reject(new UploadError(0));
    xhr.onabort = () => reject(new UploadError(-1));

    // Same multipart shape as supabase-js; the part carries the normalised MIME type
    // so the bucket's allowed_mime_types check passes even when the browser gave none.
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", new File([file], file.name, { type: contentType }));
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}
