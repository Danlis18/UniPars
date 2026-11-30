import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Crown, Wand2 } from "lucide-react";
import { api } from "../../lib/api.js";
import { timeAgo, uah } from "../../lib/format.js";
import { taskFullTitle } from "../../lib/taskTitle.js";
import { ErrorState, Loading } from "../../components/ui.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { useBilling, useCheckout } from "./api.js";
import { PayConsent } from "./PayConsent.jsx";

// ---------- Кабінет: баланс, підписка, історія ----------
export function BillingPage() {
  const billing = useBilling();
  const checkout = useCheckout();
  const [qty, setQty] = useState(5);
  const hist = useQuery({ queryKey: ["billing-history"], queryFn: () => api("/billing/history") });
  const regs = useQuery({ queryKey: ["regenerations"], queryFn: () => api("/regenerations") });
  if (billing.isLoading) return <Loading />;
  if (billing.isError) return <ErrorState error={billing.error} onRetry={billing.refetch} />;
  const b = billing.data;
  return (
    <>
      <PageHeader title="Генерації" subtitle="Баланс, підписка та ваші регенеровані звіти" />
      <div className="p-4 space-y-4">
        <section className="grid sm:grid-cols-2 gap-3">
          <div className="card p-4">
            <div className="text-sm text-muted">Доступно генерацій</div>
            <div className="font-display text-4xl mt-1">{b.available}</div>
            <div className="text-xs text-muted mt-1">Разових: {b.credits}{b.subscription ? ` · з підписки: ${b.subscription.credits_left}` : ""}</div>
            {b.welcome_note && <p className="text-xs text-muted mt-2" role="note">{b.welcome_note}</p>}
            {b.payments_available && <button className="btn-ghost mt-3" onClick={() => checkout("single")}><CreditCard size={16} /> Купити 1 за {uah(b.prices.single_kop)}</button>}
          </div>
          {!b.payments_available ? (
            <div className="card p-4 border-primary/50">
              <div className="text-sm text-primary font-semibold flex items-center gap-1.5"><Wand2 size={15} aria-hidden /> Бета-версія</div>
              <p className="text-sm mt-1">Безкоштовних генерацій для кожного: <b>{b.free_generations}</b>.</p>
              <p className="text-xs text-muted mt-1">Оплата з'явиться незабаром: підписка {uah(b.prices.subscription_kop)} на 30 днів — {b.prices.subscription_credits} генерацій, далі по {uah(b.prices.topup_kop)}.</p>
            </div>
          ) : (
          <div className="card p-4 border-primary/50">
            <div className="text-sm text-primary font-semibold flex items-center gap-1.5"><Crown size={15} aria-hidden /> Підписка</div>
            {b.subscription ? (
              <>
                <div className="mt-1">Активна до <b>{new Date(b.subscription.period_end).toLocaleDateString("uk-UA")}</b></div>
                <div className="text-xs text-muted">Лишилось {b.subscription.credits_left} з {b.subscription.credits_included}</div>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(Number(e.target.value) || 1)} className="input h-9 w-20" aria-label="Кількість генерацій" />
                  <button className="btn-primary h-9" onClick={() => checkout("topup", qty)}>Докупити за {uah(b.prices.topup_kop * qty)}</button>
                </div>
                <button className="btn-quiet h-8 px-2 mt-2 text-xs" onClick={() => checkout("subscription")}>Продовжити ще на 30 днів · {uah(b.prices.subscription_kop)}</button>
              </>
            ) : (
              <>
                <div className="font-display text-2xl mt-1">{uah(b.prices.subscription_kop)} <span className="text-sm text-muted font-sans">/ 30 днів</span></div>
                <p className="text-xs text-muted">{b.prices.subscription_credits} генерацій, далі — по {uah(b.prices.topup_kop)}.</p>
                <button className="btn-accent mt-3" onClick={() => checkout("subscription")}><Crown size={16} /> Оформити підписку</button>
              </>
            )}
          </div>
          )}
        </section>
        {b.payments_available && <PayConsent />}
        {b.payments_available && b.prices.provider === "mock" && <p className="text-xs text-muted">Тестовий режим оплати: гроші не списуються.</p>}

        <section className="card overflow-hidden">
          <h2 className="font-display text-base px-4 pt-3 pb-2">Мої регенеровані звіти</h2>
          {regs.data?.length ? (
            <ul className="divide-y divide-line">
              {regs.data.map((r) => (
                <li key={r.id}><Link to={`/regenerations/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sunken/60">
                  <span className="min-w-0"><span className="block text-sm font-medium break-words">{r.task?.title ? taskFullTitle(r.task) : "Звіт"}</span>
                    <span className="block text-xs text-muted">{timeAgo(r.created_at)}</span></span>
                  <span className={`chip shrink-0 ${r.status === "done" ? "bg-primary/15 text-primary" : r.status === "failed" ? "bg-danger/15 text-danger" : "bg-sunken text-muted"}`}>
                    {{ done: "Готово", failed: "Помилка", running: "Генерується" }[r.status]}</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="px-4 pb-4 text-sm text-muted">Відкрийте затверджений приклад біля завдання й натисніть «Регенерувати».</p>}
        </section>

        <section className="card overflow-hidden">
          <h2 className="font-display text-base px-4 pt-3 pb-2">Історія оплат</h2>
          {hist.data?.payments?.length ? (
            <ul className="divide-y divide-line text-sm">
              {hist.data.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="min-w-0"><span className="block truncate">{p.label}{p.quantity > 1 ? ` × ${p.quantity}` : ""}</span>
                    <span className="block text-xs text-muted">{timeAgo(p.created_at)}</span></span>
                  <span className="text-right shrink-0"><span className="block font-medium">{uah(p.amount_kop)}</span>
                    <span className={`text-xs ${p.status === "success" ? "text-primary" : p.status === "failure" ? "text-danger" : "text-muted"}`}>
                      {{ success: "Оплачено", failure: "Не пройшла", expired: "Прострочено", created: "Очікує", processing: "Обробляється" }[p.status]}</span>
                    {p.refunded_kop > 0 && <span className="block text-xs text-muted">Повернено {uah(p.refunded_kop)}</span>}</span>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 pb-4 text-sm text-muted">Оплат ще не було.</p>}
        </section>
      </div>
    </>
  );
}
