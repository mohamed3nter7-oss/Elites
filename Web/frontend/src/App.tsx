import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Direction } from "radix-ui";
import { useTranslation } from "react-i18next";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { AppLayout } from "@/components/AppLayout";
import { ConfigError } from "@/components/ConfigError";
import { FullPageSpinner } from "@/components/FullPageSpinner";
import { HomeRoute } from "@/components/HomeRoute";
import { NotFound } from "@/components/NotFound";
import { RequireAuth } from "@/components/RequireAuth";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SignInPage } from "@/features/auth/SignInPage";
import { AnalysisTab } from "@/features/analysis/AnalysisTab";
import { AskTab } from "@/features/ask/AskTab";
import { CasesPage } from "@/features/cases/CasesPage";
import DashboardPage from "@/features/dashboard/DashboardPage";
import { FilesTab } from "@/features/files/FilesTab";
import { HistoryTab } from "@/features/history/HistoryTab";
import { LegalTab } from "@/features/legal/LegalTab";
import { AdminLibraryPage } from "@/features/library/AdminLibraryPage";
import { AdminRequestsPage } from "@/features/library/AdminRequestsPage";
import { LibraryRequestsPage } from "@/features/library/LibraryRequestsPage";
import { NotesTab } from "@/features/notes/NotesTab";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { SummaryTab } from "@/features/summary/SummaryTab";
import { TimelineTab } from "@/features/timeline/TimelineTab";
import { CaseWorkspace } from "@/features/workspace/CaseWorkspace";
import { supabaseConfigured } from "@/lib/supabase";
import { AuthProvider } from "@/providers/AuthProvider";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: true },
  },
});

const router = createBrowserRouter([
  // Visitors see the landing page; signed-in lawyers go to their dashboard.
  { path: "/", element: <HomeRoute /> },
  { path: "/signin", element: <SignInPage /> },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { path: "/dashboard", element: <DashboardPage /> },
      { path: "/cases", element: <CasesPage /> },
      { path: "/library-requests", element: <LibraryRequestsPage /> },
      { path: "/profile", element: <ProfilePage /> },
      { path: "/admin/library-requests", element: <AdminRequestsPage /> },
      { path: "/admin/library", element: <AdminLibraryPage /> },
      {
        path: "/cases/:caseId",
        element: <CaseWorkspace />,
        children: [
          { index: true, element: <Navigate to="files" replace /> },
          { path: "files", element: <FilesTab /> },
          { path: "summary", element: <SummaryTab /> },
          { path: "timeline", element: <TimelineTab /> },
          { path: "legal", element: <LegalTab /> },
          { path: "analysis", element: <AnalysisTab /> },
          { path: "ask", element: <AskTab /> },
          { path: "notes", element: <NotesTab /> },
          { path: "history", element: <HistoryTab /> },
          { path: "*", element: <Navigate to="files" replace /> },
        ],
      },
    ],
  },
  // Development only: the case screens with fixture data. Dropped from production builds.
  ...(import.meta.env.DEV
    ? [
        {
          path: "/__dev/preview",
          hydrateFallbackElement: <FullPageSpinner />,
          lazy: async () => ({ Component: (await import("@/dev/DevPreview")).default }),
        },
        {
          path: "/__dev/app",
          hydrateFallbackElement: <FullPageSpinner />,
          lazy: async () => {
            const { DevSeed } = await import("@/dev/DevShell");
            return {
              Component: () => (
                <DevSeed>
                  <AppLayout />
                </DevSeed>
              ),
            };
          },
          children: [
            { path: "dashboard", element: <DashboardPage /> },
            { path: "cases", element: <CasesPage /> },
            { path: "admin-library", element: <AdminLibraryPage /> },
          ],
        },
      ]
    : []),
  { path: "*", element: <NotFound /> },
]);

export default function App() {
  const { i18n } = useTranslation();
  const dir = i18n.language === "ar" ? "rtl" : "ltr";

  if (!supabaseConfigured) return <ConfigError />;

  return (
    <Direction.DirectionProvider dir={dir}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={300}>
          <AuthProvider>
            <RouterProvider router={router} />
            <Toaster position={dir === "rtl" ? "bottom-left" : "bottom-right"} richColors closeButton />
          </AuthProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </Direction.DirectionProvider>
  );
}
