import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Trash2 } from "lucide-react";
import { api } from "../../lib/api.js";
import { timeAgo } from "../../lib/format.js";
import { taskFullTitle } from "../../lib/taskTitle.js";
import { Empty, ErrorState, Loading, useConfirm, useToast } from "../../components/ui.jsx";

// «Мої звіти» у профілі: регенеровані звіти за предметами. Бачить лише власник (перевіряє backend).
export function MyReports() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ["regenerations"], queryFn: () => api("/regenerations") });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const items = q.data.filter((r) => r.status !== "failed");
  if (!items.length) return <Empty title="Ще немає звітів">Відкрийте затверджений приклад біля завдання й натисніть «Регенерувати звіт».</Empty>;

  const groups = new Map();
  for (const r of items) {
    const name = r.task.subject?.name || "Інше";
    groups.set(name, [...(groups.get(name) || []), r]);
  }
  const remove = async (r) => {
    if (!(await confirm({ title: "Видалити звіт?", message: "Звіт і розбір буде видалено назавжди. Генерація на баланс не повертається.", confirmLabel: "Видалити", danger: true }))) return;
    try {
      await api(`/regenerations/${r.id}`, { method: "DELETE" });
      qc.removeQueries({ queryKey: ["regeneration", r.id] });
      qc.removeQueries({ queryKey: ["regeneration-page", r.id] });
      await qc.invalidateQueries({ queryKey: ["regenerations"] });
    } catch (e) {
      toast(e.message, "error");
    }
  };

  return (
    <div className="p-4 space-y-6">
      {[...groups].sort(([a], [b]) => a.localeCompare(b, "uk")).map(([name, rows]) => (
        <section key={name}>
          <h3 className="font-display text-base mb-2 break-words">{name}</h3>
          <ul className="card divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2 pr-2">
                <Link to={`/regenerations/${r.id}`} className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3 hover:bg-sunken/60 rounded-2xl">
                  <FileText size={20} className="text-primary shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium break-words">{r.task.number ? taskFullTitle(r.task) : "Звіт"}</span>
                    <span className="block text-xs text-muted">PDF · {r.status === "running" ? "генерується" : timeAgo(r.created_at)}</span>
                  </span>
                </Link>
                {r.status === "done" && (
                  <button className="icon-btn shrink-0" onClick={() => remove(r)} aria-label={`Видалити звіт: ${r.task.number ? taskFullTitle(r.task) : name}`}><Trash2 size={17} /></button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
