import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Copy, ExternalLink, Loader2 } from "lucide-react";
import { api } from "../../lib/api.js";
import { LogoMark } from "../../components/Logo.jsx";
import { ErrorState, Loading, useToast } from "../../components/ui.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";

// Картка для поповнення: увесь номер — кнопка копіювання
function BankCard({ number, onCopy }) {
  return (
    <button type="button" onClick={onCopy} aria-label="Скопіювати номер картки"
      className="relative block w-full aspect-[1.586] rounded-[22px] overflow-hidden text-left text-white shadow-xl bg-gradient-to-br from-[#0f2a20] via-[#14523f] to-[#0b8f7f] p-5 sm:p-7 transition-transform hover:-translate-y-0.5">
      <span className="absolute -top-24 -right-16 w-64 h-64 rounded-full bg-[radial-gradient(circle,#a3e63566,transparent_70%)]" aria-hidden />
      <span className="absolute -bottom-28 -left-16 w-72 h-72 rounded-full bg-[radial-gradient(circle,#2fe0c455,transparent_70%)]" aria-hidden />
      <span className="relative h-full flex flex-col justify-between">
        <span className="flex items-center justify-between">
          <span className="font-display text-lg sm:text-xl">UniPars</span>
          <LogoMark size={38} animated={false} />
        </span>
        <span className="block w-11 h-8 rounded-md bg-gradient-to-br from-[#f3e3a3] to-[#c9a44a]" aria-hidden />
        <span className="block font-mono whitespace-nowrap tabular-nums text-[clamp(1.05rem,5.6vw,1.7rem)] tracking-wide">{number}</span>
        <span className="flex items-end justify-between gap-3 text-xs sm:text-sm">
          <span className="opacity-80">Картка Банки · monobank</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 font-semibold"><Copy size={14} aria-hidden /> Копіювати</span>
        </span>
      </span>
    </button>
  );
}

// Оплата на картку monobank «Банки» (PAYMENT_PROVIDER=jar)
export function JarPaymentPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const p = useQuery({
    queryKey: ["payment", id], queryFn: () => api(`/billing/payments/${id}`),
    refetchInterval: (q) => (q.state.data?.status === "success" ? false : 5000),
  });
  const status = p.data?.status;
  useEffect(() => {
    if (status === "success") nav(`/billing/return/${id}`, { replace: true }); // далі — як після будь-якої оплати
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (p.isLoading) return <Loading />;
  if (p.isError) return <ErrorState error={p.error} onRetry={p.refetch} />;
  const x = p.data;
  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(text); toast(`${what} скопійовано`); } catch { toast(text); }
  };
  // ціла сума — без «,00»; копійки лишаються тільки в рахунках, створених раніше
  const amount = x.amount_kop % 100 ? (x.amount_kop / 100).toFixed(2).replace(".", ",") : String(x.amount_kop / 100);
  const field = "flex-1 min-w-0 rounded-2xl border border-line bg-surface p-4 text-left hover:border-primary transition-colors";
  return (
    <>
      <PageHeader back title="Оплата" subtitle={`${x.label}${x.quantity > 1 ? ` × ${x.quantity}` : ""}`} />
      <div className="p-4 sm:py-8 max-w-md mx-auto space-y-4">
        {x.jar_card && <BankCard number={x.jar_card} onCopy={() => copy(x.jar_card.replace(/ /g, ""), "Номер картки")} />}
        <div className="flex gap-3">
          <button type="button" className={field} onClick={() => copy(amount, "Суму")} aria-label="Скопіювати суму">
            <span className="flex items-center justify-between text-xs text-muted">Сума <Copy size={14} aria-hidden /></span>
            <span className="block font-display text-2xl mt-1 whitespace-nowrap">{amount} ₴</span>
          </button>
          <button type="button" className={field} onClick={() => copy(x.code, "Код")} aria-label="Скопіювати код коментаря">
            <span className="flex items-center justify-between text-xs text-muted">Коментар <Copy size={14} aria-hidden /></span>
            <span className="block font-mono text-xl sm:text-2xl mt-1 whitespace-nowrap">{x.code}</span>
          </button>
        </div>
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-primary/10 text-primary text-sm font-medium p-3" role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Очікуємо надходження…
        </div>
        <ol className="space-y-3 text-sm">
          {[
            <>Перекажіть <b>рівно {amount} ₴</b> на цю картку з будь-якого банку.</>,
            <>У коментарі вкажіть <b>{x.code}</b>. Якщо поля коментаря немає, пропустіть цей крок.</>,
            <>Поверніться сюди: генерації зарахуються самі, зазвичай протягом хвилини.</>,
          ].map((t, i) => (
            <li key={i} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-sunken grid place-items-center text-xs font-semibold" aria-hidden>{i + 1}</span>
              <span className="pt-0.5">{t}</span>
            </li>
          ))}
        </ol>
        {x.jar_url && <a href={x.jar_url} target="_blank" rel="noopener noreferrer" className="btn-ghost w-full"><ExternalLink size={16} aria-hidden /> Оплатити через сторінку Банки</a>}
        <p className="text-xs text-muted text-center">Переказали, а генерацій немає? Напишіть у підтримку, зарахуємо вручну. <Link to="/offer" className="text-primary hover:underline">Умови оплати й повернення</Link></p>
      </div>
    </>
  );
}
