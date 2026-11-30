import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CreditCard, Crown, Loader2, Wand2 } from "lucide-react";
import { local } from "../../lib/storage.js";
import { uah } from "../../lib/format.js";
import { taskFullTitle } from "../../lib/taskTitle.js";
import { ErrorState, Loading, Modal, useToast } from "../../components/ui.jsx";
import { useBilling, useCheckout } from "../billing/api.js";
import { PayConsent } from "../billing/PayConsent.jsx";
import { INTENT, startRegeneration } from "../../lib/regeneration.js";

export function RegenerateDialog({ example, task, open, onClose }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const checkout = useCheckout();
  const billing = useBilling();
  const [busy, setBusy] = useState(false);
  const any = true;
  const b = billing.data;
  const options = {};

  const run = async () => {
    setBusy(true);
    try {
      const r = await startRegeneration(example.id, options);
      qc.invalidateQueries({ queryKey: ["billing"] });
      nav(`/regenerations/${r.id}`);
    } catch (e) {
      toast(e.message, "error");
      setBusy(false);
    }
  };
  const buy = (kind) => {
    local.set(INTENT, { submissionId: example.id, options, back: `/tasks/${task.id}` });
    checkout(kind);
  };

  return (
    <Modal open={open} onClose={onClose} title="Регенерувати звіт" labelledBy="regen-h" wide>
      <div className="p-4 sm:p-5 space-y-5">
        <div className="rounded-2xl bg-primary/10 p-4 text-sm leading-relaxed">
          <div className="flex items-center gap-2 font-semibold mb-2"><Wand2 size={16} className="text-primary" aria-hidden /> Що буде зроблено</div>
          <ul className="space-y-1.5">
            <li>✓ <b>Унікальний стиль</b> — для цього звіту він не повторюється: заголовки, абзаци, списки, таблиці, виділення термінів.</li>
            <li>✓ <b>Висновки</b> — живою мовою від першої особи, лише за фактами звіту.</li>
            <li>✓ <b>Розбір до роботи</b> — запитання захисту з відповідями, типові помилки, що перевіряє викладач.</li>
            <li>✓ <b>Без змін:</b> підзаголовки, теорія, хід роботи, скріни, схеми, код і результати.</li>
            <li>✓ Times New Roman 14. PDF лише для перегляду вами на сайті, з позначкою «Приклад оформлення». Зберігається у профілі, вкладка «Мої звіти».</li>
          </ul>
          <div className="mt-2 text-xs text-muted break-words">Основа: {example.file_name} · {taskFullTitle(task)}</div>
        </div>

        {billing.isLoading ? <Loading /> : b && b.available > 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between rounded-2xl border border-line p-4">
            <div className="text-sm">Доступно генерацій: <b>{b.available}</b>{b.subscription && <span className="text-muted"> · підписка до {new Date(b.subscription.period_end).toLocaleDateString("uk-UA")}</span>}</div>
            <button className="btn-primary" disabled={!any || busy} onClick={run}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />} Регенерувати · 1 генерація</button>
          </div>
        ) : b && !b.payments_available ? (
          <div className="rounded-2xl border border-line p-4 text-sm">
            <b>Безкоштовні генерації закінчились.</b>
            <span className="block text-muted mt-1">UniPars зараз у бета-версії: безкоштовних генерацій для кожного: {b.free_generations}. Оплата з'явиться незабаром.</span>
          </div>
        ) : b ? (
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-line p-4 flex flex-col">
              <div className="text-sm text-muted">Одна генерація</div>
              <div className="font-display text-2xl my-1">{uah(b.prices.single_kop)}</div>
              <p className="text-xs text-muted flex-1">Разова покупка, без терміну дії.</p>
              <button className="btn-primary mt-3" disabled={!any} onClick={() => buy("single")}><CreditCard size={16} /> Купити</button>
            </div>
            <div className="rounded-2xl border border-primary/60 bg-primary/5 p-4 flex flex-col">
              <div className="text-sm text-primary font-semibold flex items-center gap-1.5"><Crown size={15} aria-hidden /> Підписка на місяць</div>
              <div className="font-display text-2xl my-1">{uah(b.prices.subscription_kop)}</div>
              <p className="text-xs text-muted flex-1">{b.prices.subscription_credits} генерацій на 30 днів, далі — по {uah(b.prices.topup_kop)} за кожну.</p>
              <button className="btn-accent mt-3" disabled={!any} onClick={() => buy("subscription")}><Crown size={16} /> Оформити</button>
            </div>
          </div>
        ) : <ErrorState error={billing.error} onRetry={billing.refetch} />}
        {b?.welcome_note && !(b.available > 0) && <p className="text-xs text-muted text-center" role="note">{b.welcome_note}</p>}
        {b?.payments_available && !(b.available > 0) && <PayConsent className="text-center" />}
        {b?.payments_available && b.prices.provider === "mock" && <p className="text-xs text-muted text-center">Тестовий режим оплати: гроші не списуються.</p>}
      </div>
    </Modal>
  );
}
