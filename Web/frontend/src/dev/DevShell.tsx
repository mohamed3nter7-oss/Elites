// Development-only (/__dev/app/*): the signed-in shell (sidebar layout) with the dashboard,
// cases list and admin library filled from fixtures, so they can be checked without signing
// in. Excluded from production builds (see App.tsx).
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { casesKey } from "@/features/cases/useCases";
import { libraryFilesKey } from "@/features/library/useAdminLibrary";
import { adminRequestsKey, myRequestsKey } from "@/features/library/useLibraryRequests";
import type { CaseListRow, LibraryFile } from "@/lib/types";

const now = Date.now();
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const inDays = (d: number) => new Date(now + d * 86_400_000).toISOString().slice(0, 10);

function kase(i: number, extra: Partial<CaseListRow>): CaseListRow {
  return {
    id: `00000000-0000-4000-8000-00000000c0${String(i).padStart(2, "0")}`,
    title: "قضية",
    case_number: null,
    court: null,
    description: null,
    status: "active",
    created_at: ago(60 * 24 * (20 + i)),
    updated_at: ago(60 * i),
    archived_at: null,
    stage: "active",
    next_hearing_date: null,
    stage_changed_at: ago(60 * 24 * i),
    case_documents: [{ count: i + 2 }],
    ...extra,
  };
}

const devCases: CaseListRow[] = [
  kase(1, { title: "قضية حيازة مواد مخدرة – المتهم س.", case_number: "١٢٣٤ لسنة ٢٠٢٦ جنح", court: "محكمة جنح مدينة نصر", stage: "deferred", next_hearing_date: inDays(2) }),
  kase(2, { title: "سرقة بالإكراه – المتهم م. ع.", case_number: "٨٨ لسنة ٢٠٢٦ جنايات", court: "محكمة جنايات القاهرة", stage: "active", next_hearing_date: inDays(6) }),
  kase(3, { title: "تزوير محرر رسمي", court: "محكمة جنايات الجيزة", stage: "deferred", next_hearing_date: inDays(15) }),
  kase(4, { title: "ضرب أفضى إلى عاهة مستديمة", court: "محكمة جنح الدقي", stage: "finished" }),
  kase(5, { title: "إصدار شيك بدون رصيد", stage: "active" }),
  kase(6, { title: "خيانة أمانة – شركة النور", stage: "deferred", next_hearing_date: inDays(-1), court: "محكمة جنح المعادي" }),
  kase(7, { title: "قضية قديمة مؤرشفة", status: "archived", archived_at: ago(60 * 24 * 40), stage: "finished" }),
];

const devFiles: LibraryFile[] = [
  {
    id: "00000000-0000-4000-8000-0000000f0001", file_name: "law_58_1937.pdf", title: "قانون العقوبات المصري",
    source_type: "legislation", law_number: "58", law_year: 1937, status: "in_force", effective_from: null,
    treatment: "index", page_count: 120, storage_path: "legal-corpus/x/original.pdf", ingestion_status: "indexed",
    ingestion_message: null, ingestion_started_at: ago(600), ingested_at: ago(590), article_count: 154,
    library_request_id: null, created_at: ago(9000), updated_at: ago(590),
  },
  {
    id: "00000000-0000-4000-8000-0000000f0002", file_name: "law_182_1960.pdf", title: "قانون مكافحة المخدرات",
    source_type: "legislation", law_number: "182", law_year: 1960, status: "in_force", effective_from: null,
    treatment: "index", page_count: 40, storage_path: "legal-corpus/y/original.pdf", ingestion_status: "processing",
    ingestion_message: null, ingestion_started_at: ago(3), ingested_at: null, article_count: null,
    library_request_id: null, created_at: ago(4), updated_at: ago(3),
  },
  {
    id: "00000000-0000-4000-8000-0000000f0003", file_name: "case_law_abc.pdf", title: "أحكام النقض الجنائية ٢٠٢٤",
    source_type: "case_law", law_number: null, law_year: null, status: "in_force", effective_from: null,
    treatment: "index", page_count: null, storage_path: "legal-corpus/z/original.pdf", ingestion_status: "failed",
    ingestion_message: "no_articles", ingestion_started_at: ago(90), ingested_at: null, article_count: null,
    library_request_id: null, created_at: ago(95), updated_at: ago(88),
  },
  {
    id: "00000000-0000-4000-8000-0000000f0004", file_name: "doctrine_def.pdf", title: "شرح قانون الإجراءات الجنائية",
    source_type: "doctrine", law_number: null, law_year: null, status: "in_force", effective_from: null,
    treatment: "exclude", page_count: 300, storage_path: "legal-corpus/w/original.pdf", ingestion_status: "indexed",
    ingestion_message: null, ingestion_started_at: ago(5000), ingested_at: ago(4990), article_count: 410,
    library_request_id: null, created_at: ago(5000), updated_at: ago(100),
  },
];

function seed(qc: QueryClient) {
  const keys = [casesKey, ["runs", "recent"], myRequestsKey, adminRequestsKey, libraryFilesKey, ["me", ""]];
  // No session here: keep the fixtures instead of refetching (and failing).
  for (const key of keys) qc.setQueryDefaults(key, { staleTime: Infinity, refetchOnWindowFocus: false, retry: false });
  qc.setQueryData(casesKey, devCases);
  qc.setQueryData(["runs", "recent"], [
    { id: "r1", case_id: devCases[0].id, task_type: "summary", status: "succeeded", created_at: ago(30) },
    { id: "r2", case_id: devCases[1].id, task_type: "retrieval", status: "running", created_at: ago(5) },
    { id: "r3", case_id: devCases[0].id, task_type: "ask", status: "succeeded", created_at: ago(120) },
    { id: "r4", case_id: devCases[2].id, task_type: "analysis", status: "failed", created_at: ago(300) },
  ]);
  qc.setQueryData(myRequestsKey, []);
  qc.setQueryData(adminRequestsKey, [{ status: "pending" }, { status: "pending" }, { status: "added" }]);
  qc.setQueryData(libraryFilesKey, devFiles);
  qc.setQueryData(["me", ""], { user_id: "dev", is_admin: true });
}

export function DevSeed({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  // Seed synchronously on first render so the pages never show their loading state.
  useState(() => seed(qc));
  return <>{children}</>;
}
