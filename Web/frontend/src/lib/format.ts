import i18n from "./i18n";

function locale() {
  return i18n.language === "ar" ? "ar-EG" : "en-GB";
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat(locale()).format(n);
}

export function formatBytes(bytes: number): string {
  const ar = i18n.language === "ar";
  const units = ar ? ["بايت", "ك.ب", "م.ب", "ج.ب"] : ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(value)} ${units[unit]}`;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(locale(), {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatPercent(value: number): string {
  return new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 0 }).format(value / 100);
}

/**
 * A calendar date (YYYY-MM-DD, no time zone) at the precision the source gives:
 * exact → day month year, month → month year, year → year. Never shifts the day.
 */
export function formatCalendarDate(iso: string, precision: "exact" | "month" | "year" | "approximate" | "unknown"): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const opts: Intl.DateTimeFormatOptions =
    precision === "year"
      ? { year: "numeric", timeZone: "UTC" }
      : precision === "month"
        ? { month: "long", year: "numeric", timeZone: "UTC" }
        : { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
  return new Intl.DateTimeFormat(locale(), opts).format(date);
}

export function formatDateRange(
  start: string,
  end: string | null,
  precision: "exact" | "month" | "year" | "approximate" | "unknown",
): string {
  const a = formatCalendarDate(start, precision);
  if (!end || end === start) return a;
  return `${a} – ${formatCalendarDate(end, precision)}`;
}

/** "45 s", "2 min 5 s", "1 h 3 min": a task's duration in the current language. */
export function formatDuration(ms: number): string {
  const unit = (value: number, u: "second" | "minute" | "hour") =>
    new Intl.NumberFormat(locale(), { style: "unit", unit: u, unitDisplay: "short" }).format(value);
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return m ? `${unit(h, "hour")} ${unit(m, "minute")}` : unit(h, "hour");
  if (m) return s ? `${unit(m, "minute")} ${unit(s, "second")}` : unit(m, "minute");
  return unit(s, "second");
}

/** Library numbers (article "37 مكرر", law "182", year 1960) in the reader's digits, no grouping. */
export function localizeDigits(value: string | number): string {
  const s = String(value);
  if (i18n.language !== "ar") return s;
  return s.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

/** "Sunday, 6 December 2026" in the interface language. */
export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);
}

/** Day of month and short month of a calendar date (YYYY-MM-DD), for date tiles. */
export function calendarParts(iso: string): { day: string; month: string; weekday: string } {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { ...o, timeZone: "UTC" }).format(date);
  return { day: f({ day: "numeric" }), month: f({ month: "short" }), weekday: f({ weekday: "short" }) };
}
