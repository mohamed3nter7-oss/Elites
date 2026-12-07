import {
  ArrowLeft,
  BookOpenCheck,
  CalendarClock,
  Check,
  FileQuestion,
  FileSearch,
  FileStack,
  FileUp,
  FolderLock,
  Gavel,
  Languages,
  ListChecks,
  MessageSquareText,
  NotebookPen,
  Quote,
  Scale,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { BrandMark } from "@/components/BrandMark";
import { BackToTop, Reveal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { HeroPanel } from "./HeroPanel";
import { LandingNav } from "./LandingNav";

/** Photos are stored in public/landing so the page works offline. Credits appear in the footer. */
const PHOTOS = {
  hero: "/landing/hero-law-books.jpg",
  lawyer: "/landing/lawyer-writing.jpg",
  library: "/landing/library.jpg",
};
const CREDITS = [
  { name: "Abhishek Tiwari", url: "https://unsplash.com/@abhi_2410" },
  { name: "Leon Seibert", url: "https://unsplash.com/@yapics" },
  { name: "Ilya Semenov", url: "https://unsplash.com/@si1og" },
];

const NAVY_GLOW =
  "bg-[radial-gradient(120%_80%_at_100%_0%,oklch(0.42_0.08_262/.7)_0%,transparent_60%),radial-gradient(90%_60%_at_0%_100%,oklch(0.36_0.07_80/.4)_0%,transparent_70%)]";

/** Faint grid lines on dark bands. */
const GRID =
  "bg-[linear-gradient(to_right,oklch(1_0_0/.05)_1px,transparent_1px),linear-gradient(to_bottom,oklch(1_0_0/.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]";

const REVEAL = "animate-in fade-in slide-in-from-bottom-4 duration-700 fill-mode-both motion-reduce:animate-none";

const BRASS_BUTTON = "h-12 bg-brass px-6 text-base font-semibold text-navy shadow-lg shadow-brass/20 hover:bg-brass/90";

function IconTile({ icon: Icon, dark = false }: { icon: LucideIcon; dark?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-xl",
        dark ? "bg-white/10 ring-1 ring-white/15" : "bg-navy ring-1 ring-navy/10 dark:ring-white/10",
      )}
    >
      <Icon className="size-5 text-brass" aria-hidden />
    </span>
  );
}

function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <p className={cn("flex items-center gap-2 text-sm font-semibold", dark ? "text-brass" : "text-brass-ink")}>
      <span className="h-px w-6 bg-current" aria-hidden />
      {children}
    </p>
  );
}

function Section({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn("scroll-mt-16 py-20 sm:py-28", className)}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">{children}</div>
    </section>
  );
}

function PrimaryCtas() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const arrow = <ArrowLeft className="size-4 ltr:rotate-180" aria-hidden />;

  if (session) {
    return (
      <Button asChild size="lg" className={BRASS_BUTTON}>
        <Link to="/dashboard">
          {t("landing.cta.openCases")}
          {arrow}
        </Link>
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button asChild size="lg" className={BRASS_BUTTON}>
        <Link to="/signin?mode=signup">
          {t("landing.cta.getStarted")}
          {arrow}
        </Link>
      </Button>
      <Button
        asChild
        size="lg"
        variant="outline"
        className="h-12 border-white/25 bg-white/5 px-6 text-base text-white backdrop-blur hover:bg-white/10 hover:text-white dark:border-white/25 dark:bg-white/5"
      >
        <Link to="/signin">{t("landing.cta.signIn")}</Link>
      </Button>
    </div>
  );
}

function Hero() {
  const { t } = useTranslation();
  return (
    <section className="relative isolate overflow-hidden bg-navy text-white">
      <img
        src={PHOTOS.hero}
        alt=""
        aria-hidden
        className="parallax-slow absolute inset-0 -z-20 size-full object-cover opacity-35 mix-blend-luminosity"
        fetchPriority="high"
      />
      {/* Solid navy on the text side, letting the books show through on the other. */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-gradient-to-l from-navy via-navy/85 to-navy/40 ltr:bg-gradient-to-r"
      />
      <div aria-hidden className={cn("absolute inset-0 -z-10", NAVY_GLOW)} />
      <div aria-hidden className={cn("absolute inset-0 -z-10", GRID)} />

      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pt-20 pb-28 sm:px-6 sm:pt-28 sm:pb-36 lg:grid-cols-[1.05fr_1fr]">
        <div className={REVEAL}>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/85 ring-1 ring-white/15 backdrop-blur">
            <Scale className="size-3.5 text-brass" aria-hidden />
            {t("landing.hero.eyebrow")}
          </span>
          <h1 className="mt-6 text-4xl leading-tight font-bold text-balance sm:text-5xl lg:text-[3.4rem]">
            {t("landing.hero.titleStart")} <span className="text-brass">{t("landing.hero.titleAccent")}</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">{t("landing.hero.lead")}</p>
          <div className="mt-9">
            <PrimaryCtas />
          </div>
          <p className="mt-6 text-xs text-white/55">{t("auth.panelFootnote")}</p>
        </div>
        <div className={cn(REVEAL, "delay-200")}>
          <HeroPanel />
        </div>
      </div>
    </section>
  );
}

/** A strip of plain facts about the product, overlapping the hero's bottom edge. No invented numbers. */
function FactStrip() {
  const { t } = useTranslation();
  const facts: { key: string; icon: LucideIcon }[] = [
    { key: "citations", icon: Quote },
    { key: "law", icon: Gavel },
    { key: "private", icon: FolderLock },
    { key: "arabic", icon: Languages },
  ];
  return (
    <div className="relative z-10 mx-auto -mt-14 max-w-6xl px-4 sm:px-6">
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border shadow-xl shadow-navy/10 lg:grid-cols-4">
        {facts.map(({ key, icon: Icon }) => (
          <li key={key} className="group flex items-center gap-3 bg-card p-4 transition-colors hover:bg-secondary/60 sm:p-5">
            <Icon className="size-5 shrink-0 text-brass-ink transition-transform duration-300 group-hover:scale-110" aria-hidden />
            <span className="text-sm leading-snug font-medium">{t(`landing.facts.${key}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Problem() {
  const { t } = useTranslation();
  const items: { key: string; icon: LucideIcon }[] = [
    { key: "scattered", icon: FileStack },
    { key: "noSource", icon: FileQuestion },
    { key: "generic", icon: Sparkles },
  ];
  return (
    <Section>
      <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
        <Reveal>
          <Eyebrow>{t("landing.problem.eyebrow")}</Eyebrow>
          <h2 className="mt-4 text-3xl leading-snug font-bold text-balance sm:text-4xl">{t("landing.problem.title")}</h2>
        </Reveal>
        <ol className="divide-y border-y">
          {items.map(({ key, icon: Icon }, i) => (
            <Reveal as="li" key={key} delay={i * 120} className="flex gap-5 py-6">
              <span className="pt-1 text-sm font-semibold text-muted-foreground tabular-nums">
                {(i + 1).toLocaleString(t("landing.numberLocale"), { minimumIntegerDigits: 2 })}
              </span>
              <div>
                <h3 className="flex items-center gap-2 text-lg font-semibold">
                  <Icon className="size-5 text-muted-foreground" aria-hidden />
                  {t(`landing.problem.${key}.title`)}
                </h3>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">{t(`landing.problem.${key}.body`)}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </Section>
  );
}

function Features() {
  const { t } = useTranslation();
  const items: { key: string; icon: LucideIcon; wide?: boolean }[] = [
    { key: "summary", icon: FileSearch, wide: true },
    { key: "timeline", icon: CalendarClock },
    { key: "legal", icon: Gavel },
    { key: "analysis", icon: SearchCheck, wide: true },
    { key: "ask", icon: MessageSquareText },
    { key: "notes", icon: NotebookPen },
  ];
  return (
    <Section id="features" className="bg-secondary/50">
      <Reveal className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="max-w-2xl">
          <Eyebrow>{t("landing.features.eyebrow")}</Eyebrow>
          <h2 className="mt-4 text-3xl font-bold text-balance sm:text-4xl">{t("landing.features.title")}</h2>
        </div>
        <p className="max-w-sm text-muted-foreground">{t("landing.features.lead")}</p>
      </Reveal>
      {/* Bento grid: the two headline capabilities span two columns. */}
      <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(({ key, icon, wide }, i) => (
          <Reveal
            as="article"
            key={key}
            delay={(i % 4) * 90}
            className={cn(
              "group relative overflow-hidden rounded-2xl border bg-card p-6 hover:-translate-y-1 hover:border-brass/40 hover:shadow-xl hover:shadow-navy/5",
              wide && "lg:col-span-2",
            )}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -end-16 -top-16 size-40 rounded-full bg-brass/10 opacity-0 blur-2xl transition-opacity group-hover:opacity-100"
            />
            <IconTile icon={icon} />
            <h3 className="mt-5 text-lg font-semibold">{t(`landing.features.${key}.title`)}</h3>
            <p className="mt-2 leading-relaxed text-muted-foreground">{t(`landing.features.${key}.body`)}</p>
            {wide && (
              <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-brass/15 px-2.5 py-1 text-xs font-semibold text-brass-ink">
                <Quote className="size-3" aria-hidden />
                {t("landing.features.cited")}
              </p>
            )}
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

function HowItWorks() {
  const { t } = useTranslation();
  const steps: { key: string; icon: LucideIcon }[] = [
    { key: "upload", icon: FileUp },
    { key: "choose", icon: ListChecks },
    { key: "review", icon: UserCheck },
  ];
  return (
    <Section id="how">
      <Reveal className="mx-auto max-w-2xl text-center">
        <div className="flex justify-center">
          <Eyebrow>{t("landing.how.eyebrow")}</Eyebrow>
        </div>
        <h2 className="mt-4 text-3xl font-bold text-balance sm:text-4xl">{t("landing.how.title")}</h2>
      </Reveal>
      <ol className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
        <div
          aria-hidden
          className="absolute inset-x-[16%] top-7 hidden h-px bg-gradient-to-r from-transparent via-brass/50 to-transparent md:block"
        />
        {steps.map(({ key, icon: Icon }, i) => (
          <Reveal as="li" key={key} delay={i * 150} className="group relative text-center">
            <span className="relative mx-auto flex size-14 items-center justify-center rounded-2xl bg-navy text-white shadow-lg shadow-navy/25 ring-4 ring-background transition-transform duration-300 group-hover:-translate-y-1 group-hover:rotate-3">
              <Icon className="size-6 text-brass" aria-hidden />
              <span className="absolute -end-2 -top-2 flex size-6 items-center justify-center rounded-full bg-brass text-xs font-bold text-navy">
                {(i + 1).toLocaleString(t("landing.numberLocale"))}
              </span>
            </span>
            <h3 className="mt-6 text-lg font-semibold">{t(`landing.how.${key}.title`)}</h3>
            <p className="mx-auto mt-2 max-w-xs leading-relaxed text-muted-foreground">{t(`landing.how.${key}.body`)}</p>
          </Reveal>
        ))}
      </ol>
    </Section>
  );
}

function Trust() {
  const { t } = useTranslation();
  const items: { key: string; icon: LucideIcon }[] = [
    { key: "citations", icon: FileSearch },
    { key: "control", icon: ListChecks },
    { key: "library", icon: BookOpenCheck },
    { key: "workspace", icon: FolderLock },
  ];
  const principles = ["decides", "noInvent", "relevance", "reproducible"] as const;

  return (
    <section id="trust" className="relative isolate scroll-mt-16 overflow-hidden bg-navy py-20 text-white sm:py-28">
      <div aria-hidden className={cn("absolute inset-0 -z-10", NAVY_GLOW)} />
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
          {/* Photo with a floating principle card */}
          <Reveal className="relative">
            <div className="overflow-hidden rounded-3xl ring-1 ring-white/10">
              <img
                src={PHOTOS.lawyer}
                alt={t("landing.trust.photoAlt")}
                loading="lazy"
                className="aspect-[4/5] w-full object-cover object-[30%_center] sm:aspect-[4/3] lg:aspect-[4/5]"
              />
              <div aria-hidden className="absolute inset-0 rounded-3xl bg-gradient-to-t from-navy/80 via-navy/10 to-transparent" />
            </div>
            <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-card/95 p-4 text-foreground shadow-2xl backdrop-blur sm:inset-x-6 sm:bottom-6 sm:p-5">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="size-4 text-brass-ink" aria-hidden />
                {t("landing.principles.decides.title")}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{t("landing.trust.photoCaption")}</p>
            </div>
          </Reveal>

          <div>
            <Eyebrow dark>{t("landing.trust.eyebrow")}</Eyebrow>
            <h2 className="mt-4 text-3xl font-bold text-balance sm:text-4xl">{t("landing.trust.title")}</h2>
            <p className="mt-4 text-lg text-white/70">{t("landing.trust.lead")}</p>
            <ul className="mt-10 space-y-6">
              {items.map(({ key, icon }, i) => (
                <Reveal as="li" key={key} delay={i * 110} className="flex gap-4">
                  <IconTile icon={icon} dark />
                  <div>
                    <h3 className="font-semibold">{t(`landing.trust.${key}.title`)}</h3>
                    <p className="mt-1 leading-relaxed text-white/65">{t(`landing.trust.${key}.body`)}</p>
                  </div>
                </Reveal>
              ))}
            </ul>
          </div>
        </div>

        <Reveal className="mt-16 rounded-2xl border border-brass/25 bg-white/[0.03] p-6 sm:p-8">
          <p className="flex items-center gap-2 font-semibold text-brass">
            <Scale className="size-5" aria-hidden />
            {t("landing.principles.title")}
          </p>
          <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {principles.map((p) => (
              <li key={p} className="flex gap-3">
                <Check className="mt-1 size-4 shrink-0 text-brass" aria-hidden />
                <div>
                  <p className="font-semibold">{t(`landing.principles.${p}.title`)}</p>
                  <p className="mt-1 text-sm leading-relaxed text-white/60">{t(`landing.principles.${p}.body`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

function FinalCta() {
  const { t } = useTranslation();
  return (
    <Section>
      <Reveal className="relative isolate overflow-hidden rounded-3xl bg-navy px-6 py-16 text-white sm:px-12 sm:py-20">
        <img
          src={PHOTOS.library}
          alt=""
          aria-hidden
          loading="lazy"
          className="absolute inset-0 -z-20 size-full object-cover opacity-30 mix-blend-luminosity"
        />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-navy via-navy/80 to-navy/50" />
        <div aria-hidden className={cn("absolute inset-0 -z-10", NAVY_GLOW)} />
        <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold text-balance sm:text-4xl">{t("landing.final.title")}</h2>
            <p className="mt-4 text-lg text-white/70">{t("landing.final.lead")}</p>
          </div>
          <div className="shrink-0">
            <PrimaryCtas />
          </div>
        </div>
      </Reveal>
    </Section>
  );
}

function LandingFooter() {
  const { t } = useTranslation();
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <BrandMark />
          <p className="max-w-md text-sm text-muted-foreground">{t("landing.footer.disclaimer")}</p>
          <p className="text-sm text-muted-foreground">
            © {new Date().getFullYear().toLocaleString(t("landing.numberLocale"), { useGrouping: false })} {t("app.name")}
          </p>
        </div>
        <p className="mt-6 border-t pt-6 text-xs text-muted-foreground">
          {t("landing.footer.photos")}{" "}
          {CREDITS.map((c, i) => (
            <span key={c.url}>
              {i > 0 && t("landing.footer.sep")}
              <a href={c.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline" dir="ltr">
                {c.name}
              </a>
            </span>
          ))}{" "}
          ·{" "}
          <a href="https://unsplash.com" target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
            Unsplash
          </a>
        </p>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-svh bg-background">
      <LandingNav />
      <main>
        <Hero />
        <FactStrip />
        <Problem />
        <Features />
        <HowItWorks />
        <Trust />
        <FinalCta />
      </main>
      <LandingFooter />
      <BackToTop />
    </div>
  );
}
