import { lazy, Suspense } from "react";
import { Navigate } from "react-router";
import { FullPageSpinner } from "@/components/FullPageSpinner";
import { useAuth } from "@/providers/AuthProvider";

// Lazy so the landing page's sections stay out of the main app bundle.
const LandingPage = lazy(() => import("@/features/landing/LandingPage"));

/** "/": the signed-in lawyer's home is the dashboard; visitors see the landing page. */
export function HomeRoute() {
  const { session, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (session) return <Navigate to="/dashboard" replace />;
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <LandingPage />
    </Suspense>
  );
}
