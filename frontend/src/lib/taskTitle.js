// Розділи предмета: порядок вкладок і підписи
export const KINDS = {
  lab: { tab: "Лабораторні", one: "Лабораторна робота", short: "ЛР" },
  practical: { tab: "Практичні", one: "Практична робота", short: "ПР" },
  module: { tab: "Модулі", one: "Модульна контрольна", short: "МК" },
  exam: { tab: "Екзамени", one: "Екзамен", short: "ЕК" },
};

export function taskLabel(t) {
  return `${KINDS[t.kind]?.one || "Завдання"} №${t.number}`;
}

// «Лабораторна робота №1 · Назва», без повтору, якщо назва збігається з типовою
export function taskFullTitle(t) {
  const label = taskLabel(t);
  return !t.title || t.title.trim() === label ? label : `${label} · ${t.title}`;
}
