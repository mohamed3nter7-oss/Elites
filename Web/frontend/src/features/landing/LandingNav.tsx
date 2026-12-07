import { Menu } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { BrandMark } from "@/components/BrandMark";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { ScrollProgress, useScrolled } from "@/components/motion";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

export const LANDING_SECTIONS = ["features", "how", "trust"] as const;

/** The landing section currently in the middle of the screen. */
function useActiveSection(): string | null {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const nodes = LANDING_SECTIONS.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    if (nodes.length === 0 || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    nodes.forEach((n) => io.observe(n));
    const clear = () => window.scrollY < 200 && setActive(null);
    window.addEventListener("scroll", clear, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", clear);
    };
  }, []);
  return active;
}

export function LandingNav() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const scrolled = useScrolled();
  const active = useActiveSection();
  const side = i18n.language === "ar" ? "left" : "right";

  const links = LANDING_SECTIONS.map((id) => ({ id, label: t(`landing.nav.${id}`) }));

  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b bg-card/90 backdrop-blur transition-shadow duration-300 supports-[backdrop-filter]:bg-card/75",
        scrolled && "shadow-md shadow-black/5 dark:shadow-black/30",
      )}
    >
      <ScrollProgress />
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link to="/" className="rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <BrandMark />
        </Link>

        <nav className="ms-6 hidden items-center gap-1 md:flex" aria-label={t("landing.nav.label")}>
          {links.map((l) => (
            <a
              key={l.id}
              href={`#${l.id}`}
              aria-current={active === l.id ? "location" : undefined}
              className={cn(
                "relative rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:text-foreground",
                "after:absolute after:inset-x-3 after:bottom-0.5 after:h-0.5 after:origin-center after:scale-x-0 after:rounded-full after:bg-brass after:transition-transform after:duration-300",
                active === l.id ? "text-foreground after:scale-x-100" : "text-muted-foreground",
              )}
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
          <LanguageSwitch />
          {session ? (
            <Button asChild size="sm" className="hidden sm:inline-flex">
              <Link to="/dashboard">{t("landing.cta.openCases")}</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link to="/signin">{t("landing.cta.signIn")}</Link>
              </Button>
              <Button asChild size="sm" className="hidden sm:inline-flex">
                <Link to="/signin?mode=signup">{t("landing.cta.getStarted")}</Link>
              </Button>
            </>
          )}

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("landing.nav.menu")}>
                <Menu className="size-5" aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side={side} className="p-6">
              <SheetHeader className="p-0">
                <SheetTitle>
                  <BrandMark />
                </SheetTitle>
              </SheetHeader>
              <nav className="mt-4 flex flex-col gap-1" aria-label={t("landing.nav.label")}>
                {links.map((l) => (
                  <a
                    key={l.id}
                    href={`#${l.id}`}
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-base font-medium hover:bg-secondary"
                  >
                    {l.label}
                  </a>
                ))}
              </nav>
              <div className="mt-auto flex flex-col gap-2">
                {session ? (
                  <Button asChild size="lg">
                    <Link to="/dashboard">{t("landing.cta.openCases")}</Link>
                  </Button>
                ) : (
                  <>
                    <Button asChild size="lg">
                      <Link to="/signin?mode=signup">{t("landing.cta.getStarted")}</Link>
                    </Button>
                    <Button asChild size="lg" variant="outline">
                      <Link to="/signin">{t("landing.cta.signIn")}</Link>
                    </Button>
                  </>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
