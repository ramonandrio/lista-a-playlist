// Pantalla de acceso. El código se comprueba en el servidor, que deja una cookie; aquí no se guarda.
import { api } from "../api.js";
import { h } from "./dom.js";
export default function login(notice, done){
  const code = h("input", { type: "password", autocomplete: "current-password", required: true }), problem = h("p", { class: "bad", role: "alert" }, notice), button = h("button", { class: "btn main" }, "Entrar");
  const form = h("form", { class: "gate", onsubmit: async e => {
    e.preventDefault(); button.disabled = true; problem.textContent = "";
    try { await api("/api/login", { method: "POST", body: { code: code.value } }); done() }
    catch (x){ problem.textContent = x.code === "bad_code" ? "Ese código no es correcto." : x.code === "no_code_set" ? "Falta poner ACCESS_CODE en Cloudflare, con 20 caracteres o más." : x.message; button.disabled = false; code.focus() }
  } }, h("h1", {}, "Tu emisora"), h("p", {}, "Listas de YouTube, resúmenes hablados y programas hechos a tu medida."),
    h("p", { class: "soft" }, "Escribe tu código. Si ya la usas en otro dispositivo, allí puedes sacar un QR para entrar sin teclearlo: Ajustes, «Usar en otro dispositivo»."),
    h("input", { type: "text", autocomplete: "username", value: "mi-emisora", hidden: true }), // para que el llavero ofrezca guardarlo
    h("label", { class: "field" }, "Código de acceso", code), problem, button);
  return { title: "Entrar", node: form };
}
