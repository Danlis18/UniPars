import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { api } from "../../lib/api.js";
import { local } from "../../lib/storage.js";
import { uah } from "../../lib/format.js";
import { ErrorState, Loading } from "../../components/ui.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { INTENT, startRegeneration } from "../../lib/regeneration.js";

// Повернення після оплати: далі автоматично запускається генерація, з якої прийшли
export function PaymentReturnPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [startError, setStartError] = useState(null);
  const p = useQuery({
    queryKey: ["payment", id], queryFn: () => api(`/billing/payments/${id}`),
    refetchInterval: (q) => (["success", "failure", "expired"].includes(q.state.data?.status) ? false : 2000),
  });
  const status = p.data?.status;
  useEffect(() => {
    if (status !== "success") return;
    qc.invalidateQueries({ queryKey: ["billing"] });
    const intent = local.get(INTENT);
    if (!intent) return;
    local.remove(INTENT);
    startRegeneration(intent.submissionId, intent.options)
      .then((r) => nav(`/regenerations/${r.id}`, { replace: true }))
      .catch((e) => setStartError(e.message));
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (p.isLoading) return <Loading />;
  if (p.isError) return <ErrorState error={p.error} onRetry={p.refetch} />;
  return (
    <>
      <PageHeader title="Оплата" />
      <div className="p-6 max-w-md mx-auto text-center space-y-3">
        {status === "success" ? (
          <><CheckCircle2 size={44} className="mx-auto text-primary" aria-hidden /><h2 className="font-display text-xl">Оплату зараховано</h2>
            <p className="text-sm text-muted">{p.data.label} · {uah(p.data.amount_kop)}</p>
            {startError ? <p className="text-sm text-danger">{startError}</p> : local.get(INTENT) ? <p className="text-sm text-muted">Запускаємо генерацію…</p> : null}
            <Link to="/billing" className="btn-primary">До моїх генерацій</Link></>
        ) : ["failure", "expired"].includes(status) ? (
          <><XCircle size={44} className="mx-auto text-danger" aria-hidden /><h2 className="font-display text-xl">Оплата не пройшла</h2>
            <p className="text-sm text-muted">{p.data.failure_reason || "Кошти не списано."}</p>
            <Link to="/billing" className="btn-ghost">Спробувати ще раз</Link></>
        ) : (
          <><Loader2 size={40} className="mx-auto animate-spin text-primary" aria-hidden /><h2 className="font-display text-xl">Чекаємо підтвердження банку…</h2>
            <p className="text-sm text-muted">Зазвичай це кілька секунд.</p></>
        )}
      </div>
    </>
  );
}
