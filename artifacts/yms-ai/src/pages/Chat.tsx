import { useState, useRef, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import {
  Send,
  PenSquare,
  Trash2,
  Plus,
  ChevronLeft,
  Copy,
  Check,
  Menu,
  Zap,
  Code2,
  BookOpen,
  Globe,
  Brain,
  Lightbulb,
  SquareTerminal,
  Mic,
  MicOff,
  Paperclip,
  X,
  ImagePlus,
  LogOut,
  User,
  Crown,
  Cloud,
  Loader2,
} from "lucide-react";
import { Link } from "wouter";
import { useAuthClerk, useAuthUser } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useToast } from "@/hooks/use-toast";

interface Message {
  id: number;
  conversationId: number;
  role: string;
  content: string;
  createdAt: string;
  imageUrl?: string;
  isAnime?: boolean;
}

interface Conversation {
  id: number;
  title: string;
  createdAt: string;
}

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const API = `${BASE}/api`;

// ─── Markdown renderer ───
function renderContent(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const parts = text.split(/(```[\w]*\n?[\s\S]*?```)/g);
  parts.forEach((part, pi) => {
    if (part.startsWith("```")) {
      const match = part.match(/```([\w]*)\n?([\s\S]*?)```/);
      const lang = match?.[1] || "";
      const code = match?.[2]?.trimEnd() || "";
      nodes.push(<CodeBlock key={`cb-${pi}`} lang={lang} code={code} />);
    } else {
      const lines = part.split("\n");
      let i = 0;
      const lineNodes: React.ReactNode[] = [];
      while (i < lines.length) {
        const line = lines[i];
        if (line.startsWith("### ")) {
          lineNodes.push(
            <h3 key={`h3-${i}`} className="text-base font-semibold text-white mt-4 mb-1">
              {inlineFormat(line.slice(4))}
            </h3>,
          );
        } else if (line.startsWith("## ")) {
          lineNodes.push(
            <h2
              key={`h2-${i}`}
              className="text-lg font-semibold text-white mt-5 mb-2 border-b border-white/10 pb-1"
            >
              {inlineFormat(line.slice(3))}
            </h2>,
          );
        } else if (line.startsWith("# ")) {
          lineNodes.push(
            <h1 key={`h1-${i}`} className="text-xl font-semibold text-white mt-5 mb-2">
              {inlineFormat(line.slice(2))}
            </h1>,
          );
        } else if (/^[-*] /.test(line)) {
          const items: React.ReactNode[] = [];
          while (i < lines.length && /^[-*] /.test(lines[i])) {
            items.push(
              <li key={i} className="ml-1">
                {inlineFormat(lines[i].slice(2))}
              </li>,
            );
            i++;
          }
          lineNodes.push(
            <ul
              key={`ul-${pi}-${i}`}
              className="list-disc pl-5 space-y-1 my-2 text-[#E2E8F0]"
            >
              {items}
            </ul>,
          );
          continue;
        } else if (/^\d+\. /.test(line)) {
          const items: React.ReactNode[] = [];
          while (i < lines.length && /^\d+\. /.test(lines[i])) {
            const txt = lines[i].replace(/^\d+\. /, "");
            items.push(
              <li key={i} className="ml-1">
                {inlineFormat(txt)}
              </li>,
            );
            i++;
          }
          lineNodes.push(
            <ol
              key={`ol-${pi}-${i}`}
              className="list-decimal pl-5 space-y-1 my-2 text-[#E2E8F0]"
            >
              {items}
            </ol>,
          );
          continue;
        } else if (/^---+$/.test(line.trim())) {
          lineNodes.push(<hr key={`hr-${i}`} className="border-white/10 my-4" />);
        } else if (line.trim() === "") {
          lineNodes.push(<div key={`br-${i}`} className="h-2" />);
        } else {
          lineNodes.push(
            <p key={`p-${i}`} className="leading-relaxed text-[#E2E8F0]">
              {inlineFormat(line)}
            </p>,
          );
        }
        i++;
      }
      nodes.push(<span key={`text-${pi}`}>{lineNodes}</span>);
    }
  });
  return nodes;
}

function inlineFormat(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-white">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith("*") && p.endsWith("*")) {
      return (
        <em key={i} className="italic">
          {p.slice(1, -1)}
        </em>
      );
    }
    if (p.startsWith("`") && p.endsWith("`")) {
      return (
        <code
          key={i}
          dir="ltr"
          className="bg-[#16223B] text-[#7DD3FC] border border-white/10 px-1.5 py-0.5 rounded text-[13px] font-mono"
        >
          {p.slice(1, -1)}
        </code>
      );
    }
    return p;
  });
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const { t } = useLanguage();
  const copy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div
      dir="ltr"
      className="my-3 rounded-xl overflow-hidden border border-white/12 bg-[#060A14]"
    >
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#0D1528] border-b border-white/[0.08]">
        <span className="font-mono text-[11px] text-[#94A3B8] uppercase tracking-wider">
          {lang || "code"}
        </span>
        <button
          type="button"
          onClick={copy}
          className="flex items-center gap-1.5 text-[#CBD5E1] hover:text-white text-xs transition-colors"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copied ? t("Copied", "تم النسخ") : t("Copy", "نسخ")}</span>
        </button>
      </div>
      <pre className="p-4 text-[13px] text-[#E2E8F0] overflow-x-auto leading-relaxed font-mono whitespace-pre">
        {code}
      </pre>
    </div>
  );
}

const SUGGESTIONS = [
  {
    icon: Code2,
    labelEn: "Backend",
    labelAr: "برمجة",
    textEn: "Write a clean FastAPI REST endpoint with input validation",
    textAr: "اكتب لي كود Python لإنشاء API REST مع التحقق من المدخلات",
  },
  {
    icon: Brain,
    labelEn: "Concepts",
    labelAr: "مفاهيم",
    textEn: "Explain vector embeddings and RAG architecture clearly",
    textAr: "اشرح لي كيفية عمل الـ Embeddings و RAG ببساطة",
  },
  {
    icon: BookOpen,
    labelEn: "Review",
    labelAr: "مراجعة",
    textEn: "How should I structure error handling in TypeScript APIs?",
    textAr: "ما أفضل طريقة لتنظيم معالجة الأخطاء في TypeScript؟",
  },
  {
    icon: Lightbulb,
    labelEn: "Architecture",
    labelAr: "تخطيط",
    textEn: "Help me design a modular deployment plan for a web app",
    textAr: "ساعدني في بناء خطة تقنية منظمة لمشروع تطبيق ويب",
  },
  {
    icon: Globe,
    labelEn: "Translation",
    labelAr: "ترجمة",
    textEn: "Translate technical documentation accurately between EN and AR",
    textAr: "ترجم هذا النص التقني إلى العربية بدقة ووضوح",
  },
  {
    icon: Zap,
    labelEn: "Performance",
    labelAr: "أداء",
    textEn: "What's the best way to optimize React rendering performance?",
    textAr: "ما أفضل الطرق لتحسين سرعة وأداء تطبيقات React؟",
  },
];

// ─── Message bubble ───
function MessageBubble({ msg }: { msg: Message }) {
  const isUser = msg.role === "user";
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const { t } = useLanguage();
  const { user } = useAuthUser();

  const copy = () => {
    navigator.clipboard.writeText(msg.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareImage = async () => {
    if (!msg.imageUrl) return;
    try {
      const res = await fetch(msg.imageUrl, { credentials: "include" });
      const blob = await res.blob();
      const file = new File([blob], `yms-ai-image-${msg.id}.png`, {
        type: blob.type || "image/png",
      });

      type NavShare = Navigator & {
        canShare?: (data?: { files?: File[] }) => boolean;
        share?: (data: { files?: File[]; title?: string }) => Promise<void>;
      };
      const nav = navigator as NavShare;
      if (nav.canShare && nav.share && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: "YMS AI" });
        setShared(true);
        setTimeout(() => setShared(false), 2000);
        return;
      }
    } catch {
      /* fall through to download */
    }
    const a = document.createElement("a");
    a.href = msg.imageUrl;
    a.download = `yms-ai-image-${msg.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setShared(true);
    setTimeout(() => setShared(false), 2000);
  };

  return (
    <motion.article
      aria-label={
        isUser
          ? t("Your message", "رسالتك")
          : t("Assistant response", "رد المساعد")
      }
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`group flex gap-3 ${
        isUser ? "max-w-2xl ml-auto flex-row-reverse" : "max-w-3xl mr-auto"
      }`}
    >
      {!isUser && (
        <div className="w-8 h-8 rounded-lg shrink-0 mt-0.5 overflow-hidden border border-white/15 bg-[#0D1528] flex items-center justify-center">
          <img
            src="/images/logo.png"
            alt="YMS AI"
            className="w-5 h-5 object-contain"
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5 min-w-0 max-w-full">
        {msg.imageUrl && (
          <div className="mb-1">
            <img
              src={msg.imageUrl}
              alt="attachment"
              className="max-w-xs rounded-xl border border-white/15"
            />
            <div className="flex items-center justify-between mt-1.5 gap-2">
              {msg.isAnime ? (
                <div className="text-xs text-[#38BDF8] flex items-center gap-1">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{t("Converted to Anime", "تم التحويل إلى أنمي")}</span>
                </div>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={shareImage}
                data-testid={`button-share-image-${msg.id}`}
                className="flex items-center gap-1.5 text-[#CBD5E1] hover:text-white text-xs transition-colors px-2 py-1 rounded-md hover:bg-white/[0.06]"
              >
                {shared ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{shared ? t("Saved", "تم الحفظ") : t("Share / Save", "مشاركة / حفظ")}</span>
              </button>
            </div>
          </div>
        )}

        {isUser ? (
          <div
            dir="auto"
            className="bg-[#16223B]/90 border border-sky-400/20 rounded-xl px-4 py-3 text-[#F8FAFC] text-sm leading-relaxed whitespace-pre-wrap"
          >
            {msg.content}
          </div>
        ) : (
          <div dir="auto" className="text-[#E2E8F0] text-sm leading-relaxed min-w-0">
            {renderContent(msg.content)}
          </div>
        )}

        {!isUser && msg.content && (
          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
            <button
              type="button"
              onClick={copy}
              className="flex items-center gap-1 text-[#94A3B8] hover:text-white text-xs transition-colors px-2 py-1 rounded-md hover:bg-white/[0.05]"
            >
              {copied ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copied ? t("Copied", "تم النسخ") : t("Copy", "نسخ")}</span>
            </button>
          </div>
        )}
      </div>

      {isUser && (
        <div className="w-8 h-8 rounded-lg shrink-0 mt-0.5 bg-[#16223B] border border-white/15 flex items-center justify-center overflow-hidden">
          {user?.imageUrl ? (
            <img
              src={user.imageUrl}
              alt="You"
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="w-4 h-4 text-[#CBD5E1]" />
          )}
        </div>
      )}
    </motion.article>
  );
}

function StreamingBubble({ content }: { content: string }) {
  const { t } = useLanguage();
  return (
    <article
      aria-live="polite"
      aria-label={t("Streaming assistant response", "رد المساعد المباشر")}
      className="flex gap-3 max-w-3xl mr-auto"
    >
      <div className="w-8 h-8 rounded-lg shrink-0 mt-0.5 overflow-hidden border border-white/15 bg-[#0D1528] flex items-center justify-center">
        <img
          src="/images/logo.png"
          alt="YMS AI"
          className="w-5 h-5 object-contain"
        />
      </div>
      <div dir="auto" className="text-[#E2E8F0] text-sm leading-relaxed min-w-0 flex-1">
        {content.length > 0 ? (
          <span>
            {renderContent(content)}
            <span className="inline-block w-0.5 h-4 bg-[#38BDF8] ml-1 align-text-bottom" />
          </span>
        ) : (
          <div className="flex items-center gap-2 h-8 text-xs text-[#CBD5E1]">
            <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
            <span>{t("Generating response...", "جاري تجهيز الرد...")}</span>
          </div>
        )}
      </div>
    </article>
  );
}

// ─── Main component ───
export default function Chat() {
  const { isArabic, lang, t } = useLanguage();
  const { toast } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true,
  );
  const [isListening, setIsListening] = useState(false);
  const [pendingImage, setPendingImage] = useState<{
    base64: string;
    url: string;
    mime: string;
  } | null>(null);
  const [convertingAnime, setConvertingAnime] = useState(false);
  const [generatingImage, setGeneratingImage] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<unknown>(null);

  const { signOut } = useAuthClerk();
  const { user } = useAuthUser();
  const isAdmin =
    user?.emailAddresses?.some(
      (e) => e.emailAddress.toLowerCase() === "yms123456789123456@gmail.com",
    ) ?? false;

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);
  useEffect(() => {
    scrollToBottom();
  }, [messages, streamContent, scrollToBottom]);

  useEffect(() => {
    fetch(`${API}/openai/conversations`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setConversations(Array.isArray(data) ? data : []))
      .catch(() => setConversations([]));
  }, []);

  const loadConversation = useCallback(async (id: number) => {
    setActiveId(id);
    try {
      const res = await fetch(`${API}/openai/conversations/${id}`, {
        credentials: "include",
      });
      if (!res.ok) {
        setMessages([]);
        return;
      }
      const data = await res.json();
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch {
      setMessages([]);
    }
  }, []);

  const newConversation = useCallback(() => {
    setActiveId(null);
    setMessages([]);
    textareaRef.current?.focus();
  }, []);

  const deleteConversation = useCallback(
    async (id: number, e: React.MouseEvent) => {
      e.stopPropagation();
      await fetch(`${API}/openai/conversations/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        setActiveId(null);
        setMessages([]);
      }
    },
    [activeId],
  );

  const autoResize = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 200) + "px";
  }, []);

  // ─── Voice input ───
  const toggleVoice = useCallback(() => {
    type SpeechRecAny = {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onstart: (() => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      onresult:
        | ((e: {
            results: { [i: number]: { [i: number]: { transcript: string } }; length: number };
          }) => void)
        | null;
      start(): void;
      stop(): void;
    };
    type WinWithSpeech = Window & {
      SpeechRecognition?: new () => SpeechRecAny;
      webkitSpeechRecognition?: new () => SpeechRecAny;
    };
    const w = window as WinWithSpeech;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      toast({
        variant: "destructive",
        title: t("Voice Input Unavailable", "الإدخال الصوتي غير مدعوم"),
        description: t(
          "Your browser does not support Speech Recognition. Please use Chrome or Edge.",
          "المتصفح الحالي لا يدعم التعرف على الصوت. يُرجى استخدام Chrome أو Edge.",
        ),
      });
      return;
    }

    if (isListening && recognitionRef.current) {
      (recognitionRef.current as unknown as SpeechRecAny).stop();
      setIsListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = lang === "ar" ? "ar-SA" : "en-US";
    rec.continuous = false;
    rec.interimResults = true;

    rec.onstart = () => setIsListening(true);
    rec.onend = () => setIsListening(false);
    rec.onerror = () => setIsListening(false);
    rec.onresult = (e) => {
      const results = e.results;
      let transcript = "";
      for (let i = 0; i < results.length; i++) transcript += results[i][0].transcript;
      setInput(transcript);
      setTimeout(autoResize, 10);
    };

    recognitionRef.current = rec;
    rec.start();
  }, [isListening, autoResize, lang, t, toast]);

  // ─── Convert to anime ───
  const convertToAnime = useCallback(
    async (image: { base64: string; url: string; mime: string }) => {
      setConvertingAnime(true);
      const timeoutId = setTimeout(
        () =>
          setConvertingAnime((c) => {
            if (c) {
              setMessages((prev) => [
                ...prev,
                {
                  id: Date.now(),
                  conversationId: activeId ?? 0,
                  role: "assistant",
                  content: t(
                    "Conversion is taking longer than usual. Please wait or try again.",
                    "التحويل يستغرق وقتاً أطول من المعتاد... يرجى الانتظار أو المحاولة مجدداً.",
                  ),
                  createdAt: new Date().toISOString(),
                },
              ]);
            }
            return c;
          }),
        25000,
      );
      try {
        const controller = new AbortController();
        const abortTimer = setTimeout(() => controller.abort(), 90000);
        const res = await fetch(`${API}/openai/anime`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: image.base64, mimeType: image.mime }),
          signal: controller.signal,
        });
        clearTimeout(abortTimer);
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errBody?.error || `Anime conversion failed: ${res.status}`);
        }
        const data = await res.json();
        if (data.url) {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now(),
              conversationId: activeId ?? 0,
              role: "assistant",
              content: t("Image converted to anime style.", "تم تحويل الصورة إلى نمط أنمي."),
              createdAt: new Date().toISOString(),
              imageUrl: data.url,
              isAnime: true,
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now(),
              conversationId: activeId ?? 0,
              role: "assistant",
              content: t("Failed to convert image. Please try again.", "فشل تحويل الصورة. حاول مرة أخرى."),
              createdAt: new Date().toISOString(),
            },
          ]);
        }
      } catch (err: unknown) {
        const timedOut = err instanceof Error && err.name === "AbortError";
        const errMsg = err instanceof Error ? err.message : "";
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now(),
            conversationId: activeId ?? 0,
            role: "assistant",
            content: timedOut
              ? t("Conversion timed out. Please try again.", "استغرق التحويل وقتاً طويلاً. حاول مرة أخرى.")
              : errMsg || t("Failed to convert image. Please try again.", "فشل تحويل الصورة. حاول مرة أخرى."),
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        clearTimeout(timeoutId);
        setConvertingAnime(false);
        setPendingImage(null);
      }
    },
    [activeId, t],
  );

  // ─── Generate image from text prompt ───
  const generateImage = useCallback(
    async (prompt: string) => {
      setGeneratingImage(true);
      try {
        const controller = new AbortController();
        const abortTimer = setTimeout(() => controller.abort(), 90000);
        const res = await fetch(`${API}/openai/generate-image`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt }),
          signal: controller.signal,
        });
        clearTimeout(abortTimer);
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errBody?.error || `Image generation failed: ${res.status}`);
        }
        const data = await res.json();
        if (data.url) {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now(),
              conversationId: activeId ?? 0,
              role: "assistant",
              content: t("Image generated successfully.", "تم إنشاء الصورة بنجاح."),
              createdAt: new Date().toISOString(),
              imageUrl: data.url,
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now(),
              conversationId: activeId ?? 0,
              role: "assistant",
              content: t("Failed to generate image. Please try again.", "فشل إنشاء الصورة. حاول مرة أخرى."),
              createdAt: new Date().toISOString(),
            },
          ]);
        }
      } catch (err: unknown) {
        const timedOut = err instanceof Error && err.name === "AbortError";
        const errMsg = err instanceof Error ? err.message : "";
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now(),
            conversationId: activeId ?? 0,
            role: "assistant",
            content: timedOut
              ? t("Image generation timed out. Please try again.", "استغرق إنشاء الصورة وقتاً طويلاً. حاول مرة أخرى.")
              : errMsg || t("Failed to generate image. Please try again.", "فشل إنشاء الصورة. حاول مرة أخرى."),
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        setGeneratingImage(false);
      }
    },
    [activeId, t],
  );

  // ─── File upload ───
  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target?.result as string;
          const base64 = dataUrl.split(",")[1];
          const image = { base64, url: dataUrl, mime: file.type };
          setPendingImage(image);
        };
        reader.readAsDataURL(file);
      } else {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const text = ev.target?.result as string;
          setInput(
            (prev) =>
              prev +
              (prev ? "\n\n" : "") +
              `[${t("File", "ملف")}: ${file.name}]\n${text.slice(0, 3000)}`,
          );
          setTimeout(autoResize, 10);
        };
        reader.readAsText(file);
      }

      e.target.value = "";
    },
    [autoResize, t],
  );

  // ─── Send message ───
  const sendMessage = useCallback(
    async (text?: string) => {
      const content = (text ?? input).trim();
      if (!content || streaming) return;

      const convertKeywords = [
        "حول",
        "حوّل",
        "لانمي",
        "الى انمي",
        "إلى انمي",
        "بانمي",
        "انمي",
        "anime",
        "convert",
      ];
      if (pendingImage && convertKeywords.some((k) => content.toLowerCase().includes(k))) {
        setInput("");
        if (textareaRef.current) textareaRef.current.style.height = "auto";
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now(),
            conversationId: activeId ?? 0,
            role: "user",
            content,
            createdAt: new Date().toISOString(),
          },
        ]);
        const image = pendingImage;
        convertToAnime(image);
        return;
      }

      const generatePatterns = [
        /انشئ\s*(لي|لى)?\s*صور[ةه]?/i,
        /أنشئ\s*(لي|لى)?\s*صور[ةه]?/i,
        /اعمل\s*(لي|لى)?\s*صور[ةه]?/i,
        /اصنع\s*(لي|لى)?\s*صور[ةه]?/i,
        /ارسم\s*(لي|لى)?/i,
        /صمم\s*(لي|لى)?\s*صور[ةه]?/i,
        /generate\s+(an?\s+)?image/i,
        /create\s+(an?\s+)?image/i,
        /draw\s+(an?\s+)?(image|picture)/i,
        /make\s+(an?\s+)?image/i,
      ];
      if (!pendingImage && generatePatterns.some((re) => re.test(content))) {
        setInput("");
        if (textareaRef.current) textareaRef.current.style.height = "auto";
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now(),
            conversationId: activeId ?? 0,
            role: "user",
            content,
            createdAt: new Date().toISOString(),
          },
        ]);
        generateImage(content);
        return;
      }

      let convId = activeId;
      setStreaming(true);

      try {
        if (!convId) {
          const title = content.slice(0, 50) + (content.length > 50 ? "…" : "");
          const res = await fetch(`${API}/openai/conversations`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title }),
          });
          if (!res.ok) throw new Error(`Failed to create conversation: ${res.status}`);
          const conv = await res.json();
          setConversations((prev) => [conv, ...prev]);
          setActiveId(conv.id);
          convId = conv.id;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: Date.now(),
            conversationId: convId!,
            role: "user",
            content,
            createdAt: new Date().toISOString(),
          },
        ]);
        setInput("");
        if (textareaRef.current) textareaRef.current.style.height = "auto";
        setStreamContent("");
        abortRef.current = new AbortController();

        let stallTimer: ReturnType<typeof setTimeout> = setTimeout(() => {}, 0);
        const resetStallTimer = () => {
          clearTimeout(stallTimer);
          stallTimer = setTimeout(() => abortRef.current?.abort(), 45000);
        };
        resetStallTimer();

        const res = await fetch(`${API}/openai/conversations/${convId}/messages`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
          signal: abortRef.current.signal,
        });
        resetStallTimer();
        if (!res.ok) {
          clearTimeout(stallTimer);
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errBody?.error || `Failed to send message: ${res.status}`);
        }

        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let full = "";

        while (reader) {
          const { done, value } = await reader.read();
          resetStallTimer();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            let parsed: { done?: boolean; content?: string; error?: string } | null = null;
            try {
              parsed = JSON.parse(line.slice(6));
            } catch {
              continue;
            }
            if (!parsed) continue;
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.done) break;
            if (parsed.content) {
              full += parsed.content;
              setStreamContent(full);
            }
          }
        }
        clearTimeout(stallTimer);

        setMessages((prev) => [
          ...prev,
          {
            id: Date.now() + 1,
            conversationId: convId!,
            role: "assistant",
            content: full,
            createdAt: new Date().toISOString(),
          },
        ]);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now() + 1,
              conversationId: convId ?? 0,
              role: "assistant",
              content: t(
                "Response timed out before the server completed streaming. Please try again.",
                "استغرق الرد وقتاً طويلاً ولم يكتمل الاتصال بالخادم. يرجى المحاولة مرة أخرى.",
              ),
              createdAt: new Date().toISOString(),
            },
          ]);
        } else if (err instanceof Error) {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now() + 1,
              conversationId: convId ?? 0,
              role: "assistant",
              content:
                err.message ||
                t(
                  "Connection error occurred. Please try again.",
                  "حدث خطأ في الاتصال. يرجى المحاولة مرة أخرى.",
                ),
              createdAt: new Date().toISOString(),
            },
          ]);
        }
      } finally {
        setStreaming(false);
        setStreamContent("");
      }
    },
    [input, streaming, activeId, pendingImage, convertToAnime, generateImage, t],
  );

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const isEmpty = messages.length === 0 && !streaming && !generatingImage;

  return (
    <div
      dir="ltr"
      className="flex h-screen yms-aurora-bg text-[#F8FAFC] overflow-hidden"
    >
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/55 z-20 md:hidden"
        />
      )}

      {/* ── Sidebar (Always anchored on LEFT) ── */}
      {sidebarOpen && (
        <aside
          aria-label={t("Conversation sidebar", "قائمة المحادثات")}
          className="w-[272px] shrink-0 flex flex-col bg-[#080D1B]/95 backdrop-blur-md border-r border-white/[0.08] overflow-hidden fixed md:relative inset-y-0 left-0 z-30 h-full"
        >
          <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.08]">
            <Link href="/" className="flex items-center gap-2.5">
              <img
                src="/images/logo.png"
                alt="YMS AI"
                className="w-6 h-6 object-contain"
              />
              <span className="font-semibold text-sm tracking-tight text-white">
                YMS AI
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={t("Close sidebar", "إغلاق القائمة")}
              className="md:hidden w-8 h-8 flex items-center justify-center text-[#94A3B8] hover:text-white rounded-lg hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3">
            <button
              type="button"
              data-testid="button-new-conversation"
              onClick={newConversation}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t("New Conversation", "محادثة جديدة")}</span>
            </button>
          </div>

          <nav
            aria-label={t("Conversation history", "سجل المحادثات")}
            className="flex-1 overflow-y-auto px-2.5 py-1 text-left"
          >
            {conversations.length > 0 && (
              <div className="mb-2 px-2">
                <span className="text-[11px] uppercase tracking-wider text-[#64748B] font-medium">
                  {t("History", "المحادثات")}
                </span>
              </div>
            )}
            {conversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-center justify-between rounded-lg text-sm transition-colors mb-1 ${
                  activeId === conv.id
                    ? "bg-[#16223B] text-white border border-sky-400/25"
                    : "text-[#94A3B8] hover:bg-white/[0.05] hover:text-white border border-transparent"
                }`}
              >
                <button
                  type="button"
                  data-testid={`conversation-item-${conv.id}`}
                  onClick={() => {
                    loadConversation(conv.id);
                    if (window.innerWidth < 768) setSidebarOpen(false);
                  }}
                  className="flex-1 flex items-center gap-2 min-w-0 text-left px-3 py-2"
                >
                  <SquareTerminal className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                  <span className="truncate text-xs">{conv.title}</span>
                </button>
                <button
                  type="button"
                  data-testid={`button-delete-${conv.id}`}
                  onClick={(e) => deleteConversation(conv.id, e)}
                  className="shrink-0 flex items-center gap-1 text-[#64748B] hover:text-red-400 hover:bg-red-500/10 transition-colors mr-1.5 px-1.5 py-1.5 rounded-md"
                  title={t("Delete conversation", "حذف المحادثة")}
                  aria-label={t(
                    `Delete conversation ${conv.title}`,
                    `حذف المحادثة ${conv.title}`,
                  )}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </nav>

          {/* User profile + navigation */}
          <div className="p-3 border-t border-white/[0.08] space-y-1 text-left">
            {user && (
              <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-[#0E1629] border border-white/[0.08] mb-1.5">
                <div className="w-7 h-7 rounded-md overflow-hidden border border-white/10 shrink-0">
                  {user.imageUrl ? (
                    <img
                      src={user.imageUrl}
                      alt="avatar"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#16223B] flex items-center justify-center">
                      <User className="w-3.5 h-3.5 text-[#CBD5E1]" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <p className="text-xs font-medium text-white truncate">
                      {user.fullName || user.primaryEmailAddress?.emailAddress}
                    </p>
                    {isAdmin && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-[#64748B] truncate">
                    {isAdmin
                      ? t("Architect · YMS", "المؤسس · YMS")
                      : user.primaryEmailAddress?.emailAddress}
                  </p>
                </div>
              </div>
            )}

            <nav
              aria-label={t("Workspace navigation", "التنقل في مساحة العمل")}
              className="space-y-1"
            >
              <Link
                href="/cloud"
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-[#7DD3FC] hover:bg-[#2563EB]/15 text-xs font-medium transition-colors"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{t("Cloud Workspace", "مساحة YMS Cloud")}</span>
              </Link>

              <Link
                href="/"
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.05] text-xs transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{t("Back to Home", "العودة للرئيسية")}</span>
              </Link>

              <button
                type="button"
                onClick={() =>
                  signOut({
                    redirectUrl: `${import.meta.env.BASE_URL.replace(/\/$/, "")}/`,
                  })
                }
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#94A3B8] hover:text-red-400 hover:bg-red-500/10 text-xs transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t("Sign Out", "تسجيل الخروج")}</span>
              </button>
            </nav>
          </div>
        </aside>
      )}

      {/* ── Main area ── */}
      <main className="flex-1 flex flex-col min-w-0 relative">
        {/* Topbar */}
        <header className="h-14 shrink-0 px-3 sm:px-6 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#070B16]/75 backdrop-blur-md">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              data-testid="button-toggle-sidebar"
              onClick={() => setSidebarOpen((v) => !v)}
              className="w-9 h-9 flex items-center justify-center text-[#CBD5E1] hover:text-white rounded-lg hover:bg-white/[0.06] transition-colors shrink-0"
              title={t("Toggle Sidebar", "إظهار/إخفاء القائمة")}
              aria-label={t("Toggle Sidebar", "إظهار/إخفاء القائمة")}
              aria-expanded={sidebarOpen}
            >
              <Menu className="w-4 h-4" />
            </button>
            {!sidebarOpen && (
              <Link href="/" className="flex items-center gap-2 shrink-0">
                <img
                  src="/images/logo.png"
                  alt="YMS AI"
                  className="w-6 h-6 object-contain"
                />
                <span className="font-semibold text-sm text-white">YMS AI</span>
              </Link>
            )}
            <span className="text-xs text-[#94A3B8] hidden sm:inline truncate">
              {t("Engineering & Creative AI Chat", "المساعد الذكي للهندسة والإبداع")}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {activeId && (
              <button
                type="button"
                onClick={newConversation}
                aria-label={t("New conversation", "محادثة جديدة")}
                className="flex items-center gap-1.5 text-xs text-[#CBD5E1] hover:text-white px-2.5 py-1.5 rounded-lg border border-white/10 hover:bg-[#11192D] transition-colors"
              >
                <PenSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t("New", "جديد")}</span>
              </button>
            )}
            <LanguageToggle />
          </div>
        </header>

        {/* Messages / Welcome */}
        <div className="flex-1 overflow-y-auto">
          {isEmpty ? (
            <section
              aria-labelledby="chat-welcome-heading"
              className="flex flex-col items-center justify-center min-h-full px-4 sm:px-6 py-8 sm:py-10"
            >
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="text-center mb-8 space-y-2.5 max-w-lg"
              >
                <div className="w-12 h-12 rounded-xl border border-white/15 bg-[#0F172A]/80 flex items-center justify-center mx-auto mb-4">
                  <img
                    src="/images/logo.png"
                    alt="YMS AI"
                    className="w-7 h-7 object-contain"
                  />
                </div>
                <h1
                  id="chat-welcome-heading"
                  className="text-xl sm:text-2xl font-semibold text-white tracking-tight"
                >
                  {t("Welcome to YMS AI Studio", "مرحباً بك في استوديو YMS AI")}
                </h1>
                <p className="text-[#CBD5E1] text-sm leading-relaxed">
                  {t(
                    "Build architectures, write clean code, analyze files, or brainstorm ideas in a calm, responsive space.",
                    "صمّم الأنظمة، واكتب الأكواد، وحلّل الملفات أو ناقش أفكارك في مساحة عمل مريحة وسريعة.",
                  )}
                </p>
              </motion.div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl">
                {SUGGESTIONS.map((s, i) => {
                  const suggestionText = isArabic ? s.textAr : s.textEn;
                  return (
                    <motion.button
                      type="button"
                      key={i}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.05 * i }}
                      onClick={() => sendMessage(suggestionText)}
                      data-testid={`suggestion-${i}`}
                      className="glass-panel flex items-start gap-3 p-4 rounded-xl hover:border-sky-400/35 hover:-translate-y-0.5 text-left transition-all"
                    >
                      <div className="w-8 h-8 rounded-lg bg-[#091020] border border-white/10 flex items-center justify-center shrink-0 text-[#38BDF8]">
                        <s.icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#38BDF8] mb-1">
                          {isArabic ? s.labelAr : s.labelEn}
                        </div>
                        <div className="text-[#E2E8F0] text-xs leading-relaxed">
                          {suggestionText}
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </section>
          ) : (
            <section
              aria-label={t("Conversation messages", "رسائل المحادثة")}
              className="max-w-3xl mx-auto px-3 sm:px-4 py-5 sm:py-6 space-y-6 pb-8"
            >
              {messages.map((msg) => (
                <MessageBubble key={msg.id} msg={msg} />
              ))}
              {streaming && <StreamingBubble content={streamContent} />}
              {generatingImage && (
                <div className="flex items-center gap-2 text-xs text-[#38BDF8]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t("Generating image...", "جاري إنشاء الصورة...")}</span>
                </div>
              )}
              <div ref={messagesEndRef} className="h-2" />
            </section>
          )}
        </div>

        {/* ── Input area ── */}
        <div className="shrink-0 px-3 sm:px-4 py-3 sm:py-4 border-t border-white/[0.08] bg-[#070B16]/80 backdrop-blur-md">
          <div className="max-w-3xl mx-auto">
            {pendingImage && (
              <div className="mb-2.5 flex items-center gap-2.5 px-3 py-2 rounded-lg glass-panel">
                <img
                  src={pendingImage.url}
                  alt="pending"
                  className="h-10 w-10 object-cover rounded-md border border-white/15"
                />
                {convertingAnime ? (
                  <span className="flex items-center gap-2 text-xs text-[#38BDF8]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {t("Converting image...", "جاري تحويل الصورة إلى أنمي...")}
                    </span>
                  </span>
                ) : (
                  <span className="text-xs text-[#CBD5E1]">
                    {t(
                      'Image attached — write "convert" or "حول" to stylize',
                      'صورة مرفقة — اكتب "حول" في الرسالة للتحويل إلى أنمي',
                    )}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setPendingImage(null)}
                  aria-label={t("Remove attached image", "إزالة الصورة المرفقة")}
                  className="text-[#94A3B8] hover:text-red-400 ml-auto p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="relative flex items-end gap-2 glass-panel rounded-xl px-3 py-2.5 focus-within:border-[#38BDF8]/50 transition-colors">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={t("Attach file or image", "إرفاق ملف أو صورة")}
                aria-label={t("Attach file or image", "إرفاق ملف أو صورة")}
                className="w-8 h-8 flex items-center justify-center text-[#94A3B8] hover:text-white rounded-lg hover:bg-white/[0.06] transition-colors shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.txt,.md,.pdf,.js,.ts,.py,.json,.csv"
                className="hidden"
                onChange={handleFileChange}
              />

              <textarea
                ref={textareaRef}
                data-testid="textarea-chat-input"
                aria-label={t("Message input", "حقل كتابة الرسالة")}
                className="flex-1 bg-transparent text-sm text-[#F8FAFC] placeholder:text-[#64748B] outline-none resize-none leading-relaxed min-h-[24px] max-h-[200px]"
                placeholder={t(
                  "Ask anything... (Enter to send, Shift+Enter for new line)",
                  "اسألني أي شيء... (Enter للإرسال، Shift+Enter لسطر جديد)",
                )}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  autoResize();
                }}
                onKeyDown={handleKey}
                rows={1}
                disabled={streaming}
                dir="auto"
              />

              <button
                type="button"
                onClick={toggleVoice}
                title={
                  isListening
                    ? t("Stop voice input", "إيقاف التسجيل")
                    : t("Voice input", "إدخال صوتي")
                }
                aria-label={
                  isListening
                    ? t("Stop voice input", "إيقاف التسجيل")
                    : t("Voice input", "إدخال صوتي")
                }
                className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                  isListening
                    ? "text-red-400 bg-red-500/15"
                    : "text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                data-testid="button-send-message"
                aria-label={t("Send message", "إرسال الرسالة")}
                onClick={() => sendMessage()}
                disabled={streaming || !input.trim()}
                className={`w-8 h-8 flex items-center justify-center rounded-lg shrink-0 transition-colors ${
                  input.trim() && !streaming
                    ? "bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    : "bg-white/[0.06] text-[#64748B] cursor-not-allowed"
                }`}
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
