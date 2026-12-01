import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bell, BookOpen, Check, ChevronDown, Clock, FileText, MessageCircle, MessagesSquare, Newspaper, ShieldCheck } from "lucide-react";
import { Logo, LogoMark } from "../../components/Logo.jsx";
import { FAQ, SECTIONS, STEPS } from "./content.js";
import "../../styles/landing.css";

// Публічна головна для гостей. Рендериться й під час збірки (scripts/prerender.mjs) — під час рендеру не можна
// звертатися до window. Готовий HTML починає анімації ще до React; LEAD — скільки вони вже тривають, щоб після
// заміни розмітки рух продовжився з того самого місця, а не почався знову.
const LOADED = typeof performance === "undefined" ? 0 : performance.now();
const LEAD = typeof document === "undefined" ? 0 : document.querySelector(".lp-blob")?.getAnimations?.()[0]?.currentTime || 0;
const lead = () => (LEAD && performance.now() - LOADED < 2000 ? LEAD + performance.now() - LOADED : 0);

const KINDS = ["Лабораторні", "Практичні", "Модулі", "Екзамени", "Дедлайни", "Перевірені приклади", "Форум", "Новини"];
const ICONS = [BookOpen, ShieldCheck, Clock, MessagesSquare, MessageCircle, Newspaper];

function Cta({ children, className = "", ...rest }) {
  return <Link to="/login" className={`lp-cta ${className}`} {...rest}><span>{children}</span><ArrowRight size={20} aria-hidden /></Link>;
}

function Stage() {
  // спершу легкий нерухомий кадр, а махання (554 КБ) — коли сторінку вже показано; кадри збігаються, тому підміни не видно
  const [src, setSrc] = useState("/landing/pars.webp");
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData) return;
    const img = new Image();
    let alive = true;
    img.onload = () => alive && setSrc(img.src);
    const t = setTimeout(() => { img.src = "/landing/pars-wave.webp"; }, 600);
    return () => { alive = false; clearTimeout(t); };
  }, []);
  return (
    <div className="lp-stage" aria-hidden>
      <span className="lp-halo" /><span className="lp-ring" /><span className="lp-ring two" />
      <div className="lp-pars">
        <img src={src} alt="" width="318" height="520" draggable="false" />
      </div>
      <div className="lp-float f1"><div><span className="ic"><FileText size={18} /></span><p><b>Лабораторна №9</b><small>Маршрутизація</small></p><span className="ok"><Check size={14} strokeWidth={3} />Перевірено</span></div></div>
      <div className="lp-float f2"><div><span className="ic sun"><Bell size={18} /></span><p><b>Дедлайн завтра</b><small>Основи програмування</small></p></div></div>
      <div className="lp-float f3"><div className="chat"><span className="msg">Хто вже здав ЛР7?</span><span className="msg me"><span className="dots"><i /><i /><i /></span><span className="txt">Я! Зараз поясню 🙌</span></span></div></div>
    </div>
  );
}

// Маленька жива ілюстрація в картці розділу
const ART = [
  <div className="art-list" key="0">{["Лабораторні", "Практичні", "Модулі", "Екзамени"].map((t, i) => <span key={t} style={{ "--i": i }}><b>{i + 1}</b>{t}</span>)}</div>,
  <div className="art-check" key="1"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="26" pathLength="1" /><path d="M19 31l8 8 15-17" pathLength="1" /></svg></div>,
  <div className="art-days" key="2">{["пн", "вт", "ср", "чт", "пт"].map((d, i) => <span key={d} style={{ "--i": i }} className={i === 3 ? "on" : ""}>{d}</span>)}</div>,
  <div className="art-chat" key="3"><span>Чому 55₁₆?</span><span>Дві цифри, по індикатору на кожну</span></div>,
];

export default function LandingPage() {
  const root = useRef(null);
  const [offset] = useState(lead);

  useEffect(() => {
    const el = root.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // поява під час прокрутки: ховаємо лише те, що ще нижче екрана, — видиме не блимає
    const io = new IntersectionObserver((items) => items.forEach((x) => {
      if (!x.isIntersecting) return;
      x.target.classList.add("lp-in");
      x.target.classList.remove("lp-wait");
      io.unobserve(x.target);
    }), { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    el.querySelectorAll("[data-reveal]").forEach((n) => {
      if (!calm && n.getBoundingClientRect().top > innerHeight) n.classList.add("lp-wait");
      io.observe(n);
    });
    // нижня кнопка на телефоні: коли головної кнопки вже не видно, а фінальної ще ні
    const seen = new Set();
    const bar = new IntersectionObserver((items) => {
      items.forEach((x) => (x.isIntersecting ? seen.add(x.target) : seen.delete(x.target)));
      el.classList.toggle("lp-show-bar", seen.size === 0);
      el.querySelector(".lp-bar").inert = seen.size > 0;
    });
    el.querySelectorAll(".lp-hero-cta, .lp-final, .lp-foot").forEach((n) => bar.observe(n));
    // лінія кроків росте разом із прокруткою
    const steps = el.querySelector(".lp-steps");
    let raf = 0;
    const draw = () => {
      raf = 0;
      const b = steps.getBoundingClientRect();
      steps.style.setProperty("--p", Math.max(0, Math.min(1, (innerHeight * 0.72 - b.top) / b.height)));
    };
    const onScroll = () => { raf ||= requestAnimationFrame(draw); };
    draw();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    // комп'ютер: сцена стежить за курсором, картки підсвічуються під ним
    const onMove = (e) => {
      if (e.pointerType !== "mouse" || calm) return;
      el.style.setProperty("--mx", (e.clientX / innerWidth - 0.5).toFixed(3));
      el.style.setProperty("--my", (e.clientY / innerHeight - 0.5).toFixed(3));
      const card = e.target.closest?.(".lp-card");
      if (!card) return;
      const b = card.getBoundingClientRect();
      card.style.setProperty("--x", `${e.clientX - b.left}px`);
      card.style.setProperty("--y", `${e.clientY - b.top}px`);
    };
    el.addEventListener("pointermove", onMove);
    return () => {
      io.disconnect();
      bar.disconnect();
      cancelAnimationFrame(raf);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      el.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div ref={root} className="lp dark" style={offset ? { "--lead": `${-offset}ms` } : undefined}>
      <div className="lp-sky" aria-hidden><span className="lp-blob a" /><span className="lp-blob b" /><span className="lp-blob c" /><span className="lp-grid" /></div>
      <header className="lp-head">
        <Link to="/" aria-label="UniPars — на головну"><Logo onDark /></Link>
        <Link to="/login" className="lp-login">Увійти</Link>
      </header>
      <main>
        <section className="lp-hero">
          <div className="lp-copy">
            <p className="lp-chip lp-rise"><i />Незалежний студентський проєкт</p>
            <h1 className="lp-rise" style={{ "--d": "80ms" }}>UniPars — <span className="lp-shine">взаємодопомога</span> студентів ЛНУ</h1>
            <p className="lp-lead lp-rise" style={{ "--d": "180ms" }}>Лабораторні, практичні, перевірені приклади, дедлайни й форум предметів в одному місці.</p>
            <div className="lp-hero-cta lp-rise" style={{ "--d": "280ms" }}>
              <Cta className="hop">Приєднатися безкоштовно</Cta>
              <p>Увійти можна через Google або email</p>
            </div>
          </div>
          <Stage />
        </section>

        <div className="lp-marquee" aria-hidden>
          <div>{[0, 1].map((k) => <span key={k}>{KINDS.map((t) => <b key={t}>{t}<LogoMark size={20} animated={false} /></b>)}</span>)}</div>
        </div>

        <section className="lp-sec" aria-labelledby="l-sections">
          <h2 id="l-sections" data-reveal>Що є <span className="text-brand-light">на платформі</span></h2>
          <ul className="lp-bento">
            {SECTIONS.map(([t, d], i) => {
              const Icon = ICONS[i];
              return (
                <li key={t} className={`lp-card c${i}`} data-reveal>
                  <span className="lp-ic"><Icon size={24} aria-hidden /></span>
                  <h3>{t}</h3><p>{d}</p>
                  {ART[i] && <div className="lp-art" aria-hidden>{ART[i]}</div>}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="lp-sec lp-narrow" aria-labelledby="l-steps">
          <h2 id="l-steps" data-reveal>Як це <span className="text-brand-light">працює</span></h2>
          <ol className="lp-steps">
            {STEPS.map(([t, d], i) => <li key={t} data-reveal><span className="n" aria-hidden>{i + 1}</span><div><h3>{t}</h3><p>{d}</p></div></li>)}
          </ol>
        </section>

        <section className="lp-sec lp-narrow" aria-labelledby="l-faq">
          <h2 id="l-faq" data-reveal>Запитання <span className="text-brand-light">й відповіді</span></h2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="lp-faq" name="faq" data-reveal><summary>{q}<ChevronDown size={20} aria-hidden /></summary><p>{a}</p></details>
          ))}
        </section>

        <section className="lp-final" data-reveal>
          <h2>Навчатися разом <span className="text-brand-light">легше</span></h2>
          <p>Знайдіть приклад, запитайте однокурсників, поділіться своїм.</p>
          <Cta className="hop">Приєднатися безкоштовно</Cta>
        </section>
      </main>
      <footer className="lp-foot">
        <nav aria-label="Документи">
          <Link to="/privacy">Конфіденційність</Link>
          <Link to="/terms">Умови</Link>
          <Link to="/offer">Оферта</Link>
        </nav>
      </footer>
      <div className="lp-bar"><Cta>Приєднатися</Cta></div>
    </div>
  );
}
