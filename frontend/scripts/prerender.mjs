// Готовий HTML для пошуковиків. Запускається після збірки (плагін у vite.config.js):
//   index.html — лендинг; privacy/terms/offer.html — власні title, description, canonical;
//   app.html — оболонка для закритих сторінок (noindex); 404.html — те саме, сервер віддає її з кодом 404.
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

const PAGES = {
  privacy: ["Конфіденційність — UniPars", "Які дані збирає UniPars, навіщо та як їх видалити."],
  terms: ["Умови користування — UniPars", "Правила користування платформою UniPars."],
  offer: ["Публічна оферта — UniPars", "Ціни, порядок оплати й повернення коштів на UniPars."],
};

export default function prerender() {
  let root, out;
  return {
    name: "unipars-prerender",
    apply: "build",
    configResolved(c) { root = c.root; out = path.resolve(c.root, c.build.outDir); },
    async closeBundle() {
      const server = await createServer({
        root, configFile: false, appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
        server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
      });
      try {
        const { SITE, jsonLd, render } = await server.ssrLoadModule("/src/features/landing/prerender.jsx");
        const shell = fs.readFileSync(path.join(out, "index.html"), "utf8");
        const put = (html, from, to) => {
          if (html.split(from).length !== 2) throw new Error(`prerender: у index.html має бути рівно один «${from}»`);
          return html.replace(from, () => to);
        };
        const head = (html, extra) => put(html, "</head>", `${extra}\n  </head>`);
        const write = (name, html) => fs.writeFileSync(path.join(out, name), html);

        const ld = JSON.stringify(jsonLd()).replace(/</g, "\\u003c");
        write("index.html", head(
          put(shell, '<div id="root"></div>', `<div id="root">${render()}</div>`),
          `<link rel="canonical" href="${SITE}/" />\n    <script type="application/ld+json">${ld}</script>`,
        ));
        for (const [name, [title, description]] of Object.entries(PAGES)) {
          const html = shell
            .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
            .replace(/(<meta (?:property="og:title") content=")[^"]*/, `$1${title}`)
            .replace(/(<meta (?:name="description") content=")[^"]*/, `$1${description}`)
            .replace(/(<meta (?:property="og:description") content=")[^"]*/, `$1${description}`)
            .replace(/(<meta (?:property="og:url") content=")[^"]*/, `$1${SITE}/${name}`);
          write(`${name}.html`, head(html, `<link rel="canonical" href="${SITE}/${name}" />`));
        }
        const closed = head(shell, '<meta name="robots" content="noindex" data-shell />');
        write("app.html", closed);
        write("404.html", closed);
      } finally {
        await server.close();
      }
    },
  };
}
