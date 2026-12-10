import { useEffect, useRef } from "react";
import { Switch, Route, useLocation, Router as WouterRouter, Redirect, Link } from "wouter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ClerkProvider, SignIn, SignUp, useClerk } from "@clerk/react";
import { shadcn } from "@clerk/themes";
import { MotionConfig } from "framer-motion";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { hasClerkKey, isDevGuestEnabled, SignedInGate } from "@/lib/auth";
import { LanguageProvider, useLanguage } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import Chat from "@/pages/Chat";
import Cloud from "@/pages/Cloud";

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/images/logo.png`,
    socialButtonsPlacement: "top" as const,
    socialButtonsVariant: "blockButton" as const,
  },
  variables: {
    colorPrimary: "#2563EB",
    colorForeground: "#F8FAFC",
    colorMutedForeground: "#94A3B8",
    colorDanger: "#EF4444",
    colorBackground: "#0D1528",
    colorInput: "#070B16",
    colorInputForeground: "#F8FAFC",
    colorNeutral: "#1E293B",
    fontFamily: "'DM Sans', 'IBM Plex Sans Arabic', sans-serif",
    borderRadius: "0.75rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox:
      "bg-[#0D1528]/90 backdrop-blur-md border border-white/15 rounded-2xl w-[440px] max-w-full overflow-hidden shadow-none",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-white font-semibold",
    headerSubtitle: "text-[#94A3B8]",
    socialButtonsBlockButtonText: "text-[#F8FAFC] font-medium",
    socialButtonsBlockButton:
      "border-white/10 bg-[#070B16]/80 hover:bg-[#16223B]",
    formFieldLabel: "text-[#CBD5E1]",
    formFieldInput: "bg-[#070B16]/90 border-white/15 text-[#F8FAFC]",
    formButtonPrimary:
      "bg-[#2563EB] text-white hover:bg-[#1D4ED8] font-medium shadow-none",
    footerActionLink: "text-[#38BDF8] hover:text-white",
    footerActionText: "text-[#94A3B8]",
    dividerText: "text-[#64748B]",
    dividerLine: "bg-white/10",
    identityPreviewEditButton: "text-[#38BDF8]",
    formFieldSuccessText: "text-emerald-400",
    alertText: "text-[#F8FAFC]",
    alert: "bg-[#070B16] border-white/10",
    logoBox: "flex justify-center mb-2",
    logoImage: "w-10 h-10 object-contain",
    footerAction: "border-t border-white/10",
    otpCodeFieldInput: "bg-[#070B16] border-white/15 text-[#F8FAFC]",
    formFieldRow: "gap-2",
    main: "gap-4",
  },
};

function AuthShell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <div
      dir="ltr"
      className="min-h-screen yms-aurora-bg text-[#F8FAFC] flex flex-col"
    >
      <header className="h-16 border-b border-white/[0.08] bg-[#070B16]/75 backdrop-blur-md px-6 flex items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-white hover:opacity-90 transition-opacity"
        >
          <img
            src="/images/logo.png"
            alt="YMS AI"
            className="w-7 h-7 object-contain"
          />
          <span>YMS AI</span>
        </Link>
        <div className="flex items-center gap-3">
          <LanguageToggle />
          <Link
            href="/"
            className="text-xs text-[#CBD5E1] hover:text-white transition-colors px-3 py-1.5"
          >
            {t("Home", "الرئيسية")}
          </Link>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        {children}
      </main>
    </div>
  );
}

function SignInPage() {
  const { t } = useLanguage();

  if (!hasClerkKey) {
    if (isDevGuestEnabled) {
      return (
        <AuthShell>
          <div className="glass-panel rounded-2xl p-8 w-[440px] max-w-full space-y-5 text-left">
            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-wider text-[#64748B]">
                {t("Local Workspace", "بيئة العمل المحلية")}
              </p>
              <h1 className="text-white font-semibold text-xl">
                {t("Development Guest Mode", "وضع الضيف للتطوير")}
              </h1>
              <p className="text-[#94A3B8] text-sm leading-relaxed">
                {t(
                  "Local guest authentication is active for testing the workspace without external Clerk keys.",
                  "تم تفعيل وضع الضيف المحلي لاختبار مساحة العمل دون مفاتيح مصادقة خارجية.",
                )}
              </p>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <Link
                href="/chat"
                className="flex-1 text-center bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-4 py-2.5 rounded-lg font-medium text-sm transition-colors"
              >
                {t("Open Chat", "فتح المحادثة")}
              </Link>
              <Link
                href="/cloud"
                className="flex-1 text-center border border-white/10 bg-[#0B0F17] hover:bg-[#161F30] text-[#F1F5F9] px-4 py-2.5 rounded-lg font-medium text-sm transition-colors"
              >
                {t("Cloud Console", "لوحة السحابة")}
              </Link>
            </div>
          </div>
        </AuthShell>
      );
    }
    return (
      <AuthShell>
        <div className="glass-panel rounded-2xl p-8 w-[440px] max-w-full space-y-5 text-left">
          <div className="space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-amber-400">
              {t("Access Restricted", "الوصول مقيّد")}
            </p>
            <h1 className="text-white font-semibold text-xl">
              {t("Authentication Required", "المصادقة مطلوبة")}
            </h1>
            <p className="text-[#CBD5E1] text-sm leading-relaxed">
              {t(
                "Clerk authentication keys are not configured on this deployment. Protected workspace routes remain locked.",
                "لم يتم إعداد مفاتيح مصادقة Clerk في هذا النشر، لذلك تظل المسارات المحمية مغلقة.",
              )}
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center w-full border border-white/10 bg-[#070B16]/80 hover:bg-[#16223B] text-[#F8FAFC] px-4 py-2.5 rounded-lg font-medium text-sm transition-colors"
          >
            {t("Back to Home", "العودة للرئيسية")}
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
        appearance={clerkAppearance}
      />
    </AuthShell>
  );
}

function SignUpPage() {
  if (!hasClerkKey) {
    return <Redirect to={isDevGuestEnabled ? "/chat" : "/sign-in"} />;
  }
  return (
    <AuthShell>
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        signInUrl={`${basePath}/sign-in`}
        appearance={clerkAppearance}
      />
    </AuthShell>
  );
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsub = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsub;
  }, [addListener, qc]);

  return null;
}

function HomeRedirect() {
  return <Home />;
}

function ChatRoute() {
  return (
    <SignedInGate fallback={<Redirect to="/sign-in" />}>
      <Chat />
    </SignedInGate>
  );
}

function CloudRoute() {
  return (
    <SignedInGate fallback={<Redirect to="/sign-in" />}>
      <Cloud />
    </SignedInGate>
  );
}

const queryClient = new QueryClient();

function AppRoutes({ withClerk }: { withClerk: boolean }) {
  return (
    <QueryClientProvider client={queryClient}>
      {withClerk && <ClerkQueryClientCacheInvalidator />}
      <TooltipProvider>
        <Switch>
          <Route path="/" component={HomeRedirect} />
          <Route path="/chat" component={ChatRoute} />
          <Route path="/cloud" component={CloudRoute} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
          <Route component={NotFound} />
        </Switch>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  const { t } = useLanguage();

  if (!hasClerkKey || !clerkPubKey) {
    return <AppRoutes withClerk={false} />;
  }

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: t("Sign in to YMS AI", "تسجيل الدخول إلى YMS AI"),
            subtitle: t(
              "Access your engineering chat and cloud workspace",
              "ادخل إلى مساحة المحادثة والبيئة السحابية",
            ),
          },
        },
        signUp: {
          start: {
            title: t("Create your account", "إنشاء حساب جديد"),
            subtitle: t(
              "Get started with the YMS AI engineering workspace",
              "ابدأ العمل عبر منصة YMS AI الهندسية",
            ),
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <AppRoutes withClerk={true} />
    </ClerkProvider>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <LanguageProvider>
        <WouterRouter base={basePath}>
          <ClerkProviderWithRoutes />
        </WouterRouter>
      </LanguageProvider>
    </MotionConfig>
  );
}
