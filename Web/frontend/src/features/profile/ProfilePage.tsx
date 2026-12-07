import { Eye, EyeOff, KeyRound, Loader2, UserRound } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "@/components/PageHeader";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/lib/supabase";
import type { Language } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";

const MIN_PASSWORD = 8;

/** The signed-in user's name, interface language and password. */
export function ProfilePage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={t("profile.title")} description={t("profile.subtitle")} />
      <DetailsCard />
      <PasswordCard />
    </div>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof UserRound; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs animate-in fade-in slide-in-from-bottom-2 duration-500 fill-mode-both motion-reduce:animate-none sm:p-6">
      <h2 className="mb-5 flex items-center gap-2 text-lg font-semibold">
        <span className="flex size-9 items-center justify-center rounded-lg bg-secondary">
          <Icon className="size-4 text-brass-ink" aria-hidden />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function DetailsCard() {
  const { t } = useTranslation();
  const { session, profile, updateFullName, setLanguage } = useAuth();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setName(profile?.full_name ?? ""), [profile?.full_name]);

  const trimmed = name.trim();
  const dirty = trimmed !== (profile?.full_name ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!trimmed || !dirty) return;
    setBusy(true);
    try {
      await updateFullName(trimmed);
      toast.success(t("profile.savedToast"));
    } catch {
      toast.error(t("errors.internal_error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card icon={UserRound} title={t("profile.details")}>
      <form onSubmit={save} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="pf-email">{t("auth.email")}</Label>
          <Input id="pf-email" className="h-11 bg-secondary/40" dir="ltr" value={session?.user.email ?? ""} readOnly disabled />
          <p className="text-xs text-muted-foreground">{t("profile.emailHint")}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pf-name">{t("auth.fullName")}</Label>
          <Input
            id="pf-name"
            className="h-11"
            dir="auto"
            maxLength={120}
            value={name}
            aria-invalid={!trimmed}
            onChange={(e) => setName(e.target.value)}
          />
          {!trimmed && <p className="text-sm text-destructive">{t("profile.nameRequired")}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="pf-lang">{t("profile.language")}</Label>
          <Select value={profile?.preferred_language ?? "ar"} onValueChange={(v) => void setLanguage(v as Language)}>
            <SelectTrigger id="pf-lang" className="h-11 w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ar">العربية</SelectItem>
              <SelectItem value="en">English</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" disabled={!trimmed || !dirty || busy}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t("common.save")}
        </Button>
      </form>
    </Card>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  error?: string | null;
}) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          dir="ltr"
          className="h-11 pe-11"
          autoComplete={autoComplete}
          value={value}
          aria-invalid={Boolean(error)}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute end-1.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? t("auth.hidePassword") : t("auth.showPassword")}
        >
          {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function PasswordCard() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [currentError, setCurrentError] = useState<string | null>(null);

  const tooShort = next.length < MIN_PASSWORD;
  const mismatch = confirm !== next;
  const same = next.length > 0 && next === current;

  async function change(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setCurrentError(null);
    if (!current || tooShort || mismatch || same || !session?.user.email) return;
    setBusy(true);
    try {
      // Re-check the current password first, so an unattended open session cannot change it.
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: session.user.email, password: current });
      if (signInError) {
        setCurrentError(signInError.status === 400 ? t("profile.currentWrong") : t("errors.network"));
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) {
        toast.error(
          error.code === "same_password"
            ? t("profile.samePassword")
            : error.code === "weak_password"
              ? t("profile.weakPassword")
              : t("errors.internal_error"),
        );
        return;
      }
      toast.success(t("profile.passwordChanged"));
      setCurrent("");
      setNext("");
      setConfirm("");
      setSubmitted(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card icon={KeyRound} title={t("profile.password")}>
      <form onSubmit={change} className="space-y-4" noValidate>
        <PasswordField
          id="pf-current"
          label={t("profile.currentPassword")}
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
          error={currentError ?? (submitted && !current ? t("profile.currentRequired") : null)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordField
            id="pf-new"
            label={t("profile.newPassword")}
            value={next}
            onChange={setNext}
            autoComplete="new-password"
            error={
              submitted && tooShort
                ? t("profile.tooShort", { n: MIN_PASSWORD })
                : submitted && same
                  ? t("profile.samePassword")
                  : null
            }
          />
          <PasswordField
            id="pf-confirm"
            label={t("profile.confirmPassword")}
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            error={submitted && mismatch ? t("profile.mismatch") : null}
          />
        </div>
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {t("profile.changePassword")}
        </Button>
      </form>
    </Card>
  );
}
