// Arranque, acceso y navegación.
import { api, whenLocked } from "./api.js";
import { h, swap } from "./ui/dom.js";
import login from "./ui/login.js";
/* Dirección → pantalla. Cada pantalla es un archivo de js/ui/ que exporta por defecto una función:
     ({params, go}) → {title, tab, node, update(kinds), leave()}
   node: lo que se enseña. update (opcional): han cambiado los datos de esos tipos, p. ej. Set("list"). leave (opcional): se va a otra pantalla. */
const routes = [
  [/^$/, () => import("./ui/home.js")],
  [/^lista\/([\w-]+)$/, () => import("./ui/list.js")],
  [/^biblioteca$/, () => import("./ui/library.js")],
  [/^pegar$/, () => import("./ui/paste.js")],
  [/^ajustes$/, () => import("./ui/settings.js")],
  [/^gustos$/, () => import("./ui/tastes.js")],
  [/^modelo$/, () => import("./ui/model.js")],
  [/^sonando$/, () => import("./ui/now.js")], // el resumen que suena, ampliado
  [/^coche$/, () => import("./ui/car.js")],
  [/^importar\/(.+)$/, () => import("./ui/import.js")],
  [/^compartida\/([\w-]+)$/, () => import("./ui/shared.js"), "abierta"], // se ve sin código
  [/^fuentes$/, () => import("./ui/sources.js")], // etapa 2
  [/^suscripciones$/, () => import("./ui/subscriptions.js")], // etapa 2
  [/^programa\/([\w-]+)$/, () => import("./ui/program.js")], // etapa 2
  [/^bienvenida$/, () => import("./ui/welcome.js")], // la primera vez
  [/^informativo$/, () => import("./ui/morning.js")], // etapa 3
];
const view = document.getElementById("view"), tabs = document.getElementById("tabs"), scrolls = new Map();
const TABS = [["", "Inicio"], ["biblioteca", "Biblioteca"], ["ajustes", "Ajustes"]];
let current = null, path = null, session = null, turn = 0, linkProblem = "";
export const go = to => { location.hash = "#/" + to };
const missing = () => ({ title: "En construcción", node: h("div", { class: "empty" }, h("h1", {}, "En construcción"), h("p", { class: "soft" }, "Esta pantalla todavía no existe.")) });

const inside = () => { try { return localStorage.getItem("dentro") === "1" } catch { return true } };
const mark = yes => { try { yes ? localStorage.setItem("dentro", "1") : localStorage.removeItem("dentro") } catch {} };
whenLocked(() => { if (inside()){ mark(false); open() } });
// Lo que necesita acceso se carga una sola vez, después de entrar.
const start = () => session ??= (async () => {
  const [{ docs }, { setup }] = await Promise.all([import("./session.js"), import("./playback.js")]);
  setup({ slot: document.getElementById("yt"), sound: document.getElementById("audio") });
  await import("./ui/players.js").catch(() => {}); // tareas 1.7 y 1.8
  docs.subscribe(kinds => current?.update?.(kinds)); docs.sync().catch(() => {}); return docs;
})();
function show(screen){
  current = screen; swap(view, screen.node); document.title = screen.title ? `${screen.title} · Sintonía` : "Sintonía";
  tabs.hidden = !screen.tab; tabs.replaceChildren(...TABS.map(([to, text]) => h("a", { href: "#/" + to, "aria-current": screen.tab === text ? "page" : null }, text)));
}
async function open(){
  const mine = ++turn; // si mientras carga se abre otra pantalla, o caduca el acceso, esta ya no se enseña
  if (path !== null) scrolls.set(path, scrollY);
  const link = /^#\/entrar\/([0-9a-f]{32})$/.exec(location.hash);
  if (link){ // viene de un QR o de un enlace de «Usar en otro dispositivo»
    history.replaceState(null, "", "#/"); // el enlace vale una vez: que no se quede en la dirección
    try { await api("/api/login", { method: "POST", body: { pair: link[1] } }); mark(true) }
    catch { if (!inside()) linkProblem = "Ese enlace ya se ha usado o ha caducado. Pide otro, o escribe el código." }
    if (mine !== turn) return;
  }
  const to = location.hash.replace(/^#\/?/, ""), [pattern, load, isOpen] = routes.find(([r]) => r.test(to)) || routes[0]; path = to;
  current?.leave?.(); current = null;
  if (!isOpen && !inside()) return show(login(linkProblem, () => { linkProblem = ""; mark(true); open(); session?.then(docs => docs.sync()).catch(() => {}) })); // al volver a entrar, baja los datos sin esperar
  if (!isOpen) await start();
  const module = await load().catch(e => { console.warn(e.message); return { default: missing } }); if (mine !== turn) return;
  const screen = await module.default({ params: pattern.exec(to)?.slice(1) || [], go }); if (mine !== turn) return screen.leave?.();
  show(screen); scrollTo(0, scrolls.get(to) || 0);
}
// Con el teclado abierto, el menú de abajo se quedaría flotando encima de la página: se esconde mientras se escribe.
const typing = e => e.target.matches?.("textarea, input:not([type=range], [type=checkbox], [type=radio], [type=button])");
addEventListener("focusin", e => { if (typing(e)) document.body.classList.add("typing") });
addEventListener("focusout", e => { if (typing(e)) document.body.classList.remove("typing") });
addEventListener("hashchange", open);
open();
