import { useEffect, useState } from "react";
import { BookOpen, FlaskConical, GraduationCap, MessageCircle, PenLine, Sigma } from "lucide-react";
import { LogoMark } from "../../components/Logo.jsx";
import "../../styles/auth.css";

const GLYPHS = [
  [BookOpen, "5%", "24px", 30, "0s"], [Sigma, "87%", "28px", 28, "-2s"], [FlaskConical, "40%", "24%", 38, "-4s", 1],
  [PenLine, "20%", "14%", 28, "-1s", 1], [GraduationCap, "44%", "6%", 32, "-3s", 1], [MessageCircle, "38%", "80%", 30, "-5s", 1], [BookOpen, "12%", "84%", 30, "-6s", 1],
];

// Спільна оболонка входу, реєстрації та онбордингу. Телефон: шапка й панель знизу; комп'ютер: два стовпці.
export default function AuthShell({ title, accent, text, children, wide = false, compact = false }) {
  return (
    <div className="auth relative min-h-[100svh] flex flex-col lg:grid lg:grid-cols-2">
      <div className="auth-sky" aria-hidden>
        <span className="auth-blob a" /><span className="auth-blob b" /><span className="auth-blob c" />
        {GLYPHS.map(([I, left, top, size, delay, wide], i) => <I key={i} size={size} className={`auth-glyph ${wide ? "hidden lg:block" : ""}`} style={{ left, top, animationDelay: delay }} />)}
      </div>
      <div className={`relative flex flex-col items-center text-center lg:items-start lg:text-left lg:justify-center px-6 lg:p-16 ${compact ? "pt-6 pb-5" : "pt-9 pb-7"}`}>
        <a href="/" aria-label="UniPars — на головну" className="auth-mark flex items-center gap-2.5">
          <LogoMark size={compact ? 38 : 50} /><span className="font-display font-semibold text-2xl">Uni<span className="text-brand-light">Pars</span></span>
        </a>
        {title && <p className={`auth-rise font-display leading-tight text-2xl lg:text-5xl lg:mt-10 ${compact ? "mt-3 hidden lg:block" : "mt-5"}`} style={{ animationDelay: ".15s" }}>{title}{accent && <> <span className="text-brand-light">{accent}</span></>}</p>}
        {text && <p className="auth-rise hidden lg:block mt-5 max-w-md opacity-80" style={{ animationDelay: ".25s" }}>{text}</p>}
        <nav aria-label="Документи" className="hidden lg:flex gap-4 mt-12 text-sm opacity-70">
          <a href="/privacy" className="hover:underline">Конфіденційність</a><a href="/terms" className="hover:underline">Умови</a><a href="/offer" className="hover:underline">Оферта</a>
        </nav>
      </div>
      <main className="auth-sheet relative flex-1 bg-bg text-ink rounded-t-[32px] lg:rounded-none lg:rounded-l-[40px] px-5 pt-6 lg:p-10 lg:grid lg:place-items-center"
        style={{ paddingBottom: "max(1.75rem, env(safe-area-inset-bottom))" }}>
        <div className={`w-full mx-auto ${wide ? "max-w-2xl" : "max-w-md"}`}>{children}</div>
      </main>
    </div>
  );
}

// Крок форми: поява по черзі — один раз, далі вміст не рухається
export function AuthStep({ children }) {
  const [enter, setEnter] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setEnter(false), 900);
    return () => clearTimeout(timer);
  }, []);
  return <div className={enter ? "auth-enter" : undefined}>{children}</div>;
}

// Перемикач «Вхід / Реєстрація» з рухомим повзунком
export function AuthSwitch({ value, onChange }) {
  const items = [["signin", "Вхід"], ["signup", "Реєстрація"]];
  return (
    <div className="relative grid grid-cols-2 p-1 rounded-full bg-sunken mb-6" role="group" aria-label="Вхід або реєстрація">
      <span className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-surface shadow transition-transform duration-300 ease-out ${value === "signup" ? "translate-x-full" : ""}`} aria-hidden />
      {items.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`relative h-11 rounded-full text-[15px] font-semibold transition-colors ${value === v ? "text-ink" : "text-muted"}`}>{label}</button>
      ))}
    </div>
  );
}
