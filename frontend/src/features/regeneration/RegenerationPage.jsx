import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, XCircle } from "lucide-react";
import { api, apiBlob } from "../../lib/api.js";
import { taskFullTitle } from "../../lib/taskTitle.js";
import { Empty, ErrorState, Loading } from "../../components/ui.jsx";
import { PageHeader, UrlTabs } from "../../components/PageHeader.jsx";

// Сторінка PDF: картинка з позначкою, вбудованою на сервері; сам файл у браузер не потрапляє
function ReportPage({ id, n }) {
  const q = useQuery({ queryKey: ["regeneration-page", id, n], queryFn: ({ signal }) => apiBlob(`/regenerations/${id}/pages/${n}`, signal), staleTime: Infinity });
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!q.data) return undefined;
    const u = URL.createObjectURL(q.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data]);
  return (
    <div className="mx-auto mb-4 max-w-[210mm] aspect-[210/297] bg-white shadow-xl rounded-sm overflow-hidden grid place-items-center">
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : url
        ? <img src={url} alt={`Сторінка ${n}`} className="w-full h-full pointer-events-none" draggable={false} />
        : <Loader2 className="animate-spin text-neutral-400" aria-label="Завантаження сторінки" />}
    </div>
  );
}

function Guide({ guide }) {
  if (!guide) return <Empty title="Розбору немає">Цей звіт створено до появи розбору.</Empty>;
  const list = (items) => <ul className="list-disc pl-5 space-y-1.5">{items.map((t, i) => <li key={i} className="break-words">{t}</li>)}</ul>;
  return (
    <div className="p-4 max-w-3xl mx-auto space-y-6">
      <section><h2 className="font-display text-lg mb-3">Запитання на захисті</h2>
        {guide.questions.map((x, i) => (
          <details key={i} className="card p-4 mb-2"><summary className="font-semibold cursor-pointer break-words">{x.q}</summary><p className="mt-2 text-muted whitespace-pre-wrap break-words">{x.a}</p></details>
        ))}
      </section>
      <section><h2 className="font-display text-lg mb-3">Типові помилки</h2>{list(guide.mistakes)}</section>
      <section><h2 className="font-display text-lg mb-3">Що перевіряє викладач</h2>{list(guide.checks)}</section>
      <p className="text-xs text-muted">Розбір склав ШІ за текстом звіту. Він може помилятися, тому звіряйтеся з лекціями.</p>
    </div>
  );
}

export function RegenerationPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = useQuery({
    queryKey: ["regeneration", id], queryFn: () => api(`/regenerations/${id}`),
    refetchInterval: (s) => (s.state.data?.status === "running" ? 2500 : false),
  });
  const block = (e) => e.preventDefault();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data;
  return (
    <>
      <style>{"@media print { .no-print-doc { display: none !important } }"}</style>
      <PageHeader back title="Регенерований звіт" subtitle={r.task?.title ? taskFullTitle(r.task) : undefined}>
        {r.status === "done" && <UrlTabs param="tab" defaultValue="report" tabs={[{ value: "report", label: "Звіт" }, { value: "guide", label: "Розбір до роботи" }]} />}
      </PageHeader>
      {r.status === "running" ? (
        <div className="p-10 text-center"><Loader2 size={40} className="mx-auto animate-spin text-primary" aria-hidden />
          <h2 className="font-display text-xl mt-3">Генеруємо приклад оформлення…</h2><p className="text-sm text-muted">Зазвичай 1–3 хвилини. Сторінка оновиться сама.</p></div>
      ) : r.status === "failed" ? (
        <Empty title="Не вдалося згенерувати" icon={XCircle}>{r.error || "Генерацію повернуто на ваш баланс."}</Empty>
      ) : params.get("tab") === "guide" ? <Guide guide={r.guide} /> : (
        <div className="p-3 sm:p-6 bg-sunken min-h-full">
          <p className="text-xs text-muted text-center mb-3">Лише перегляд: приклад іншого оформлення затвердженого звіту. Збереження й копіювання недоступні.</p>
          <article aria-label="Регенерований звіт" className="no-print-doc select-none" onCopy={block} onContextMenu={block} onDragStart={block}>
            {Array.from({ length: r.pages }, (_, i) => <ReportPage key={i} id={id} n={i + 1} />)}
          </article>
        </div>
      )}
    </>
  );
}
