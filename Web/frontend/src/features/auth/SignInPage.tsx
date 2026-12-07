import { Eye, EyeOff, FileSearch, ListChecks, Loader2, Lock, MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { BrandMark } from "@/components/BrandMark";
import { FullPageSpinner } from "@/components/FullPageSpinner";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

type Mode = "signin" | "signup";

/** Only same-app paths are allowed as a return target after sign-in. */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

// Layout follows the 21st.dev "Sign In Split Screen" pattern: a branded panel beside
// a focused form. Social sign-in is left out: Mashoora uses email and password only.
export function SignInPage() {
  const { t } = useTranslation();
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));

  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSentTo, setConfirmSentTo] = useState<string | null>(null);

  if (loading) return <FullPageSpinner />;
  if (session) return <Navigate to={next} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        // One message for wrong email or wrong password (UF-01: no detail about which one).
        if (err) {
          setError(err.status === 400 ? t("auth.invalidCredentials") : t("errors.network"));
          return;
        }
        navigate(next, { replace: true });
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim() }, emailRedirectTo: `${window.location.origin}/signin` },
        });
        if (err) {
          setError(err.message);
          return;
        }
        if (data.session) navigate("/dashboard", { replace: true });
        else setConfirmSentTo(email.trim());
      }
    } finally {
      setBusy(false);
    }
  }

  function switchMode(target: Mode) {
    setMode(target);
    setError(null);
    setConfirmSentTo(null);
  }

  const points = [
    { icon: FileSearch, text: t("auth.panelPoint1") },
    { icon: ListChecks, text: t("auth.panelPoint2") },
    { icon: Lock, text: t("auth.panelPoint3") },
  ];

  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-4 sm:p-8">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border bg-card shadow-xl shadow-primary/5 lg:grid-cols-2">
        {/* Brand panel */}
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-navy p-10 text-white lg:flex">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_100%_0%,oklch(0.42_0.08_262)_0%,transparent_60%),radial-gradient(90%_60%_at_0%_100%,oklch(0.36_0.07_80/.45)_0%,transparent_70%)]"
          />
          <BrandMark inverted className="relative" />
          <div className="relative space-y-8">
            <h2 className="text-3xl leading-snug font-bold text-balance">{t("auth.panelHeadline")}</h2>
            <ul className="space-y-4">
              {points.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-sm text-white/85">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                    <Icon className="size-4 text-brass" aria-hidden />
                  </span>
                  <span className="leading-relaxed">{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="relative text-xs text-white/55">{t("auth.panelFootnote")}</p>
        </aside>

        {/* Form */}
        <section className="flex flex-col p-6 sm:p-10">
          <div className="mb-8 flex items-center justify-between gap-4">
            <BrandMark className="lg:invisible" />
            <div className="flex items-center gap-1">
              <ThemeToggle />
              <LanguageSwitch />
            </div>
          </div>

          <div className="my-auto w-full max-w-sm self-center">
            <h1 className="text-2xl font-bold">{mode === "signin" ? t("auth.welcomeBack") : t("auth.createTitle")}</h1>
            <p className="mt-1.5 mb-8 text-sm text-muted-foreground">
              {mode === "signin" ? t("auth.signInSubtitle") : t("auth.signUpSubtitle")}
            </p>

            {confirmSentTo ? (
              <Alert>
                <MailCheck className="size-4" aria-hidden />
                <AlertTitle>{t("auth.checkEmailTitle")}</AlertTitle>
                <AlertDescription>{t("auth.checkEmailBody", { email: confirmSentTo })}</AlertDescription>
              </Alert>
            ) : (
              <form onSubmit={onSubmit} className="space-y-5" noValidate={false}>
                {mode === "signup" && (
                  <div className="space-y-2">
                    <Label htmlFor="fullName">{t("auth.fullName")}</Label>
                    <Input
                      id="fullName"
                      autoComplete="name"
                      required
                      className="h-11"
                      placeholder={t("auth.fullNamePlaceholder")}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="email">{t("auth.email")}</Label>
                  <Input
                    id="email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    required
                    className="h-11 text-start"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">{t("auth.password")}</Label>
                    {mode === "signup" && (
                      <span className="text-xs text-muted-foreground">{t("auth.passwordHint")}</span>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      dir="ltr"
                      autoComplete={mode === "signin" ? "current-password" : "new-password"}
                      required
                      minLength={mode === "signup" ? 8 : undefined}
                      className="h-11 pe-11 text-start"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-e-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                )}

                <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={busy}>
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  {mode === "signin" ? t("auth.signIn") : t("auth.signUp")}
                </Button>
              </form>
            )}

            <p className="mt-8 text-center text-sm text-muted-foreground">
              {mode === "signin" ? t("auth.noAccount") : t("auth.haveAccount")}{" "}
              <button
                type="button"
                className="font-semibold text-foreground underline-offset-4 hover:underline"
                onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
              >
                {mode === "signin" ? t("auth.createAccount") : t("auth.signInLink")}
              </button>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
