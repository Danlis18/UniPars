import { Link } from "react-router-dom";
import { Logo } from "../../components/Logo.jsx";
import { FAQ, SECTIONS, STEPS } from "./content.js";

// Публічна головна для гостей. Рендериться й під час збірки (scripts/prerender.mjs) — тут не можна звертатися до window.
export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="max-w-5xl mx-auto flex items-center justify-between p-4">
        <Link to="/" aria-label="UniPars — на головну"><Logo /></Link>
        <Link to="/login" className="btn-primary">Увійти</Link>
      </header>
      <main>
        <section className="bg-[#0f2a20] text-white">
          <div className="max-w-5xl mx-auto px-4 py-16 md:py-24">
            <h1 className="font-display text-3xl md:text-5xl leading-tight">UniPars — взаємодопомога студентів ЛНУ</h1>
            <p className="mt-5 max-w-2xl text-lg opacity-85">Лабораторні, практичні, перевірені приклади, дедлайни й форум предметів в одному місці.</p>
            <Link to="/login" className="btn bg-lime text-on-lime hover:opacity-90 mt-8">Увійти або зареєструватися</Link>
          </div>
        </section>
        <section className="max-w-5xl mx-auto px-4 py-12" aria-labelledby="l-sections">
          <h2 id="l-sections" className="font-display text-2xl mb-6">Що є на платформі</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SECTIONS.map(([t, d]) => <li key={t} className="card p-5"><h3 className="font-semibold mb-1">{t}</h3><p className="text-sm text-muted">{d}</p></li>)}
          </ul>
        </section>
        <section className="max-w-5xl mx-auto px-4 py-12" aria-labelledby="l-steps">
          <h2 id="l-steps" className="font-display text-2xl mb-6">Як це працює</h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map(([t, d], i) => <li key={t} className="card p-5"><h3 className="font-semibold mb-1">{`${i + 1}. ${t}`}</h3><p className="text-sm text-muted">{d}</p></li>)}
          </ol>
        </section>
        <section className="max-w-3xl mx-auto px-4 py-12" aria-labelledby="l-faq">
          <h2 id="l-faq" className="font-display text-2xl mb-6">Запитання й відповіді</h2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="card p-4 mb-3"><summary className="font-semibold cursor-pointer">{q}</summary><p className="mt-2 text-muted">{a}</p></details>
          ))}
        </section>
      </main>
      <footer className="border-t border-line">
        <nav aria-label="Документи" className="max-w-5xl mx-auto p-4 flex flex-wrap gap-4 text-sm text-muted">
          <Link to="/privacy" className="hover:underline">Конфіденційність</Link>
          <Link to="/terms" className="hover:underline">Умови</Link>
          <Link to="/offer" className="hover:underline">Оферта</Link>
        </nav>
      </footer>
    </div>
  );
}
