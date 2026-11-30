import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api } from "../../lib/api.js";
import { uah } from "../../lib/format.js";
import { ErrorState, Loading, useToast } from "../../components/ui.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";

// ---------- Тестова сторінка оплати (PAYMENT_PROVIDER=mock) ----------
export function MockCheckoutPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const p = useQuery({ queryKey: ["payment", id], queryFn: () => api(`/billing/payments/${id}`) });
  const finish = async (success) => {
    setBusy(true);
    try {
      await api(`/billing/mock/${id}`, { method: "POST", body: { success } });
      nav(`/billing/return/${id}`, { replace: true });
    } catch (e) { toast(e.message, "error"); setBusy(false); }
  };
  if (p.isLoading) return <Loading />;
  if (p.isError) return <ErrorState error={p.error} onRetry={p.refetch} />;
  const x = p.data;
  return (
    <>
      <PageHeader back title="Оплата" subtitle="Тестовий режим" />
      <div className="p-4 max-w-md mx-auto">
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between"><span className="font-display text-lg">UniPars</span><span className="chip bg-amber-400/15 text-amber-600 dark:text-amber-300">Тестова оплата</span></div>
          <div><div className="text-sm text-muted">{x.label}{x.quantity > 1 ? ` × ${x.quantity}` : ""}</div><div className="font-display text-4xl mt-1">{uah(x.amount_kop)}</div></div>
          <p className="text-xs text-muted">Це імітація сторінки банку для перевірки й демонстрації. Реальні гроші не списуються. На продакшні тут відкривається сторінка оплати monobank.</p>
          {x.status === "created" ? (
            <div className="flex flex-col gap-2">
              <button className="btn-primary h-12" disabled={busy} onClick={() => finish(true)}><Lock size={16} /> Оплатити {uah(x.amount_kop)}</button>
              <button className="btn-ghost" disabled={busy} onClick={() => finish(false)}>Скасувати</button>
            </div>
          ) : <Link to={`/billing/return/${id}`} className="btn-primary">Продовжити</Link>}
        </div>
      </div>
    </>
  );
}
