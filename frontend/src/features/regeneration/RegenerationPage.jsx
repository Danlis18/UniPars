import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, XCircle } from "lucide-react";
import { api } from "../../lib/api.js";
import { taskFullTitle } from "../../lib/taskTitle.js";
import { Empty, ErrorState, Loading } from "../../components/ui.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";

// ---------- Перегляд регенерованого звіту (лише на сайті) ----------
function Inline({ text }) {
  // **жирний**, *курсив*, __підкреслення__
  const parts = useMemo(() => text.split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)/g).filter(Boolean), [text]);
  return parts.map((p, i) =>
    p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b>
      : p.startsWith("__") ? <u key={i}>{p.slice(2, -2)}</u>
      : p.startsWith("*") ? <i key={i}>{p.slice(1, -1)}</i> : <span key={i}>{p}</span>);
}

const HEADING_CLASS = { "bold-caps": "uppercase tracking-wide", "bold-underline": "underline underline-offset-4", "bold-italic": "italic" };

const WATERMARK = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='420' height='260'><text x='20' y='150' transform='rotate(-24 210 130)' font-family='Arial' font-size='20' fill='rgba(15,90,70,0.10)'>Приклад оформлення · UniPars</text></svg>")}")`;

export function RegenerationPage() {
  const { id } = useParams();
  const q = useQuery({
    queryKey: ["regeneration", id], queryFn: () => api(`/regenerations/${id}`),
    refetchInterval: (s) => (s.state.data?.status === "running" ? 2500 : false),
  });
  const block = (e) => e.preventDefault();
  // спільне для аркушів: Times New Roman 14, водяний знак, без виділення й копіювання
  const sheet = {
    className: "no-print-doc mx-auto max-w-[210mm] bg-white text-black shadow-xl rounded-sm px-6 sm:px-[20mm] py-8 sm:py-[18mm] select-none",
    style: { fontFamily: "'Times New Roman', Times, serif", fontSize: "14pt", lineHeight: 1.5, backgroundImage: WATERMARK },
    onCopy: block, onCut: block, onContextMenu: block, onDragStart: block,
  };
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data;
  return (
    <>
      <style>{"@media print { .no-print-doc { display: none !important } }"}</style>
      <PageHeader back title="Регенерований звіт" subtitle={r.task?.title ? taskFullTitle(r.task) : undefined}
        actions={r.status === "done" && <button className="btn-ghost h-9" onClick={() => q.refetch()} aria-label="Оновити рисунки"><RefreshCw size={15} /></button>} />
      {r.status === "running" ? (
        <div className="p-10 text-center"><Loader2 size={40} className="mx-auto animate-spin text-primary" aria-hidden />
          <h2 className="font-display text-xl mt-3">Генеруємо приклад оформлення…</h2><p className="text-sm text-muted">Зазвичай до хвилини. Сторінка оновиться сама.</p></div>
      ) : r.status === "failed" ? (
        <Empty title="Не вдалося згенерувати" icon={XCircle}>{r.error || "Генерацію повернуто на ваш баланс."}</Empty>
      ) : (
        <div className="p-3 sm:p-6 bg-sunken min-h-full">
          <p className="text-xs text-muted text-center mb-3">Лише перегляд: приклад іншого оформлення затвердженого звіту. Збереження й копіювання недоступні.</p>
          {r.result.title_page && (
            // Титулка — окремий аркуш, розкладка як в оригіналі
            <article {...sheet} aria-label="Титульна сторінка"
              className={`${sheet.className} mb-6 flex flex-col justify-between min-h-[160mm] sm:min-h-[257mm]`}>
              <div className="text-center font-bold">{r.result.title_page.top.map((l, i) => <div key={i}>{l}</div>)}</div>
              <div className="text-center">
                {r.result.title_page.center.map((l, i) => <div key={i} className={i === 0 ? "font-bold text-[16pt]" : /^«.*»$/.test(l) ? "font-bold" : ""}>{l}</div>)}
              </div>
              <div className="self-end text-right">{r.result.title_page.right.map((l, i) => <div key={i}>{l}</div>)}</div>
              <div className="text-center font-bold">{r.result.title_page.bottom.map((l, i) => <div key={i}>{l}</div>)}</div>
            </article>
          )}
          <article {...sheet} aria-label="Регенерований звіт">
            {!r.result.title_page && r.result.title && <h1 className="text-center font-bold mb-4" style={{ fontSize: "14pt" }}>{r.result.title}</h1>}
            {r.result.sections.map((s, i) => (
              <section key={i} className="mb-3">
                {s.heading && <h2 className={`font-bold mt-3 mb-1 ${HEADING_CLASS[r.result.heading_style] || ""}`} style={{ fontSize: "14pt" }}><Inline text={s.heading} /></h2>}
                {s.blocks.map((bl, j) =>
                  bl.type === "paragraph" ? <p key={j} className="mb-2 text-justify indent-[1.25cm]"><Inline text={bl.text} /></p>
                  : bl.type === "list" ? (bl.ordered ? <ol key={j} start={bl.start || 1} className="list-decimal pl-[1.25cm] mb-2">{bl.items.map((it, k) => <li key={k}><Inline text={it} /></li>)}</ol>
                    : <ul key={j} className="list-disc pl-[1.25cm] mb-2">{bl.items.map((it, k) => <li key={k}><Inline text={it} /></li>)}</ul>)
                  : bl.type === "code" ? <pre key={j} className="mb-2 p-3 bg-neutral-100 text-[11pt] whitespace-pre-wrap" style={{ fontFamily: "Consolas, monospace" }}>{bl.text}</pre>
                  : bl.type === "table" ? (
                    <table key={j} className="w-full mb-2 border-collapse text-[12pt]"><tbody>{bl.rows.map((row, k) => (
                      <tr key={k}>{row.map((c, m) => <td key={m} className="border border-black px-2 py-1"><Inline text={String(c)} /></td>)}</tr>))}</tbody></table>)
                  : bl.type === "figure" ? (
                    <figure key={j} className="my-3 text-center">
                      {r.result.figure_urls?.[bl.n - 1]
                        ? <img src={r.result.figure_urls[bl.n - 1]} alt="" className="mx-auto max-h-[110mm] pointer-events-none" draggable={false} />
                        : <div className="mx-auto h-24 border border-dashed border-neutral-400" aria-hidden />}
                    </figure>)
                  : null)}
              </section>
            ))}
          </article>
        </div>
      )}
    </>
  );
}
