import { Languages } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

interface Props {
  className?: string;
}

export function LanguageToggle({ className = "" }: Props) {
  const { isArabic, toggleLang } = useLanguage();

  return (
    <button
      type="button"
      onClick={toggleLang}
      data-testid="button-language-toggle"
      aria-label={isArabic ? "Switch interface to English" : "ترجمة الواجهة إلى العربية"}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#111724] hover:border-white/25 hover:bg-[#172033] text-xs font-medium text-[#E2E8F0] px-3 py-2 min-h-[38px] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${className}`}
    >
      <Languages className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
      <span>{isArabic ? "English" : "العربية"}</span>
    </button>
  );
}
