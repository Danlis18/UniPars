// Випадковий ідентифікатор браузера: захист безкоштовної генерації від мультиакаунтів (описано в /privacy)
const KEY = "unipars.device";
let id = null;

function random() {
  const b = crypto.getRandomValues(new Uint8Array(16)); // randomUUID є не в усіх браузерах
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}

export function deviceId() {
  if (id) return id;
  try {
    id = localStorage.getItem(KEY);
    if (!id) {
      id = random();
      localStorage.setItem(KEY, id);
    }
  } catch {
    id = id || random();
  }
  return id;
}
