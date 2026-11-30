import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../../components/Logo.jsx";

// Сервер віддає застосунок за будь-якою адресою (код 200), тому від індексації захищає noindex
export default function NotFoundPage() {
  useEffect(() => {
    const before = document.title;
    document.title = "Сторінку не знайдено — UniPars";
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex";
    document.head.append(m);
    return () => { m.remove(); document.title = before; };
  }, []);
  return (
    <main className="min-h-dvh bg-bg text-ink grid place-items-center p-6 text-center">
      <div className="space-y-4 max-w-md">
        <div className="flex justify-center"><Logo /></div>
        <div className="font-display text-6xl text-primary">404</div>
        <h1 className="font-display text-xl">Сторінку не знайдено</h1>
        <p className="text-muted">Можливо, її видалили або в адресі є помилка.</p>
        <Link to="/" className="btn-primary">На головну</Link>
      </div>
    </main>
  );
}
