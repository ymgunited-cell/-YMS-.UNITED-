import { Link } from "wouter";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";

export default function NotFound() {
  const { t } = useLanguage();

  return (
    <div
      dir="ltr"
      className="min-h-screen w-full flex flex-col yms-aurora-bg text-[#F8FAFC]"
    >
      <header className="h-16 border-b border-white/[0.08] bg-[#070B16]/75 backdrop-blur-md px-6 flex items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-sm font-semibold text-white"
        >
          <img
            src="/images/logo.png"
            alt="YMS AI"
            className="w-7 h-7 object-contain"
          />
          <span>YMS AI</span>
        </Link>
        <LanguageToggle />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md glass-panel rounded-2xl p-7 space-y-5 text-left">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl border border-red-500/25 bg-red-500/10 flex items-center justify-center text-red-400 shrink-0">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-[#64748B]">
                404
              </p>
              <h1 className="text-lg font-semibold text-white">
                {t("Page Not Found", "الصفحة غير موجودة")}
              </h1>
            </div>
          </div>

          <p className="text-sm text-[#CBD5E1] leading-relaxed">
            {t(
              "The requested route does not exist or has been moved.",
              "المسار المطلوب غير موجود أو تم نقله إلى عنوان آخر.",
            )}
          </p>

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 w-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t("Back to Home", "العودة إلى الرئيسية")}</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
