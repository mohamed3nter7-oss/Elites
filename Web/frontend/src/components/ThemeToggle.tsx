import { Moon, Sun } from "lucide-react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Light / dark as one switch. Until the user flips it, the page follows the operating
 * system; after that the choice is saved in this browser.
 */
export function ThemeToggle({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  const { t } = useTranslation();
  const { isDark, setTheme } = useTheme();

  return (
    <SwitchPrimitive.Root
      checked={isDark}
      onCheckedChange={(dark) => setTheme(dark ? "dark" : "light")}
      aria-label={t("common.theme.darkMode")}
      title={isDark ? t("common.theme.light") : t("common.theme.dark")}
      dir="ltr"
      className={cn(
        "group relative inline-flex h-8 w-[3.75rem] shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors duration-300 outline-none",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "data-[state=unchecked]:border-amber-300/60 data-[state=unchecked]:bg-amber-100",
        "data-[state=checked]:border-white/10 data-[state=checked]:bg-navy",
        inverted && "data-[state=unchecked]:bg-white/15 data-[state=unchecked]:border-white/25",
        className,
      )}
    >
      {/* Track icons: the one not under the thumb shows what the switch turns on. */}
      <Sun className="absolute start-2 size-3.5 text-amber-500 opacity-0 transition-opacity duration-300 group-data-[state=checked]:opacity-60" aria-hidden />
      <Moon className="absolute end-2 size-3.5 text-navy/70 transition-opacity duration-300 group-data-[state=checked]:opacity-0" aria-hidden />
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none relative z-10 flex size-[1.625rem] items-center justify-center rounded-full shadow-md",
          "transition-[translate,background-color] duration-300 ease-[cubic-bezier(.34,1.56,.64,1)] motion-reduce:transition-none",
          "data-[state=unchecked]:translate-x-0 data-[state=unchecked]:bg-white",
          "data-[state=checked]:translate-x-[1.75rem] data-[state=checked]:bg-slate-800",
        )}
      >
        <Sun className="absolute size-4 rotate-0 text-amber-500 transition-all duration-300 group-data-[state=checked]:-rotate-90 group-data-[state=checked]:scale-0" aria-hidden />
        <Moon className="absolute size-4 scale-0 rotate-90 text-brass transition-all duration-300 group-data-[state=checked]:scale-100 group-data-[state=checked]:rotate-0" aria-hidden />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
}
