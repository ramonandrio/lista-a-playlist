// Pegar canciones: una por línea, o enlaces de YouTube. La lista se crea como las de Inicio y empieza a sonar sola.
import { builder, paste, stop } from "../builder.js";
import { prime, start, unprime } from "../playback.js";
import { h, iconButton } from "./dom.js";

const NOTE = "Cada canción gasta una de las 100 búsquedas del día. Los enlaces no gastan.";

export default function pasteSongs({ go }){
  let problem = "";
  const text = h("textarea", {
    "aria-label": "Canciones", rows: 8, placeholder: "Rosalía - Malamente\nRadiohead - No Surprises",
    oninput: () => { problem = ""; draw() }, // solo cambia el aviso: el campo no se toca mientras se escribe
  });
  const action = h("button", { type: "button", class: "btn main", onclick: () => builder.state ? stop() : run() });
  const status = h("p", { role: "status" });

  const draw = () => {
    const busy = builder.state;
    text.disabled = !!busy;
    action.textContent = busy ? "Parar" : "Buscar canciones";
    status.hidden = !busy && !problem;
    status.className = problem ? "bad" : "soft";
    status.textContent = busy ? busy.step || "Buscando…" : problem;
  };

  // prime() tiene que llamarse en el clic: así la lista puede empezar a sonar sola cuando esté lista.
  async function run(){
    problem = "";
    if (!text.value.trim()){ problem = "Escribe al menos una canción o un enlace."; return draw() }
    prime();
    try {
      const id = await paste(text.value);
      go("lista/" + id);
      start("list", id, { quiet: true });
    } catch (e){
      unprime();
      problem = e.name === "AbortError" ? "" : e.message;
      draw();
    }
  }

  const unlisten = builder.subscribe(draw);
  draw();
  return {
    title: "Pegar canciones", tab: "Inicio", leave: unlisten,
    node: h("div", {},
      h("div", { class: "top" }, iconButton("left", "Volver a Inicio", { onclick: () => go("") }), h("h1", {}, "Pegar canciones")),
      h("div", { class: "lead" },
        h("label", { class: "field" }, "Canciones, una por línea", text),
        h("p", { class: "soft" }, NOTE),
        action,
        status)),
  };
}
