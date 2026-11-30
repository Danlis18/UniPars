import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import LandingPage from "./LandingPage.jsx";
import { SITE, jsonLd } from "./content.js";

export { SITE, jsonLd };
export const render = () => renderToStaticMarkup(<StaticRouter location="/"><LandingPage /></StaticRouter>);
