import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, updateDoc, writeBatch, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const auth = getAuth();
const db = getFirestore();

const EMOJIS = ["😄", "😊", "🥰", "😌", "😐", "🥱", "😴", "🤒", "😔", "😢", "😠", "😰", "🤩", "🥺", "🐶", "🔥"];
const MIMOS = ["🤗", "😘", "❤️", "🫂"];

const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("visible"), 2600);
}

function fallo(e) {
  console.error(e);
  toast("Error con la base de datos.");
}

const fechaCorta = (ms) => new Date(ms).toLocaleString("es-ES", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
});
const hoy = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

/* ---------- Estado ---------- */
let me = null;
let users, animos, notas;   // undefined = sin cargar
let unsubs = [];
let elegido = null;         // emoji marcado en la ventana
let manual = false;         // ventana abierta a mano (no la diaria)

const parejaId = () => Object.keys(users || {}).find((id) => id !== me?.uid) || null;
const nombreDe = (uid) => users?.[uid]?.nombre || "Alguien";

function avisar(uid, texto) {
  const url = users[uid]?.webhook;
  if (!url) return;
  const datos = new FormData();
  datos.append("payload_json", JSON.stringify({
    content: texto, username: "Good Puppy", allowed_mentions: { parse: [] }
  }));
  fetch(url, { method: "POST", body: datos, mode: "no-cors" }).catch(() => {});
}

/* ---------- HTML ---------- */
$("#form-dar").insertAdjacentHTML("beforebegin", `<div id="zona-animo"></div>`);

$(".ajustes").insertAdjacentHTML("afterbegin",
  `<button type="button" class="enlace" id="btn-aviso-animo">Avisos de ánimo: sí</button>`);

document.body.insertAdjacentHTML("beforeend", `
  <div id="ventana-animo" class="ventana-animo oculto" role="dialog" aria-modal="true">
    <form id="form-animo" class="caja formulario">
      <h2>¿Cómo estás hoy?</h2>
      <div class="emojis">
        ${EMOJIS.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join("")}
      </div>
      <input id="animo-frase" type="text" maxlength="60" placeholder="Una frase corta sobre cómo estás">
      <input id="animo-nota" type="text" maxlength="200">
      <button type="submit" class="boton">Guardar</button>
      <button type="button" class="boton neutro" id="animo-cerrar">Ahora no</button>
    </form>
  </div>`);

/* ---------- Tarjetas del Inicio ---------- */
function render() {
  if (!me || !users || !animos || !notas) return;
  const pid = parejaId();
  $("#btn-aviso-animo").textContent = `Avisos de ánimo: ${users[me.uid]?.avisoAnimo === false ? "no" : "sí"}`;

  const mio = animos[me.uid];
  const suyo = pid ? animos[pid] : null;
  const suNota = pid ? notas[pid] : null;
  const miNota = notas[me.uid];

  const estado = (a, titulo) => `
    <div class="estado">
      <div class="cara">${a ? esc(a.emoji) : "❔"}</div>
      <div class="nombre">${esc(titulo)}</div>
      ${a?.frase ? `<div class="frase">${esc(a.frase)}</div>` : ""}
      <div class="hora">${a ? fechaCorta(a.ms) : "Sin estado"}</div>
    </div>`;

  const mimos = suyo ? `
    <div class="mimos">
      ${MIMOS.map((m) => `<button type="button" data-mimo="${m}" class="${suyo.reaccion === m ? "activo" : ""}">${m}</button>`).join("")}
    </div>` : "";

  $("#zona-animo").innerHTML = `
    ${suNota ? `
      <div class="tarjeta nota">
        <h2>💌 Nota de ${esc(nombreDe(pid))}</h2>
        <p>${esc(suNota.texto)}</p>
        <div class="hora">${fechaCorta(suNota.ms)}</div>
      </div>` : ""}
    <div class="tarjeta">
      <div class="estados">
        ${pid ? estado(suyo, nombreDe(pid)) : ""}
        ${estado(mio, "Tú")}
      </div>
      ${mimos}
      ${mio?.reaccion ? `<p class="aviso">${esc(nombreDe(pid))} te ha mandado ${esc(mio.reaccion)}</p>` : ""}
      ${miNota ? `<div class="hora mi-nota">Tu nota: «${esc(miNota.texto)}» · ${fechaCorta(miNota.ms)}</div>` : ""}
      <button type="button" class="boton neutro ancho-animo" data-animo="editar">Cambiar mi estado o nota</button>
    </div>`;
}

/* ---------- Ventana ---------- */
function marcarEmoji(emoji) {
  elegido = emoji;
  document.querySelectorAll("[data-emoji]").forEach((b) => b.classList.toggle("activo", b.dataset.emoji === emoji));
}

function abrir(aMano) {
  manual = aMano;
  const actual = aMano ? animos?.[me.uid] : null;
  $("#form-animo").reset();
  marcarEmoji(actual?.emoji || null);
  $("#animo-frase").value = actual?.frase || "";
  const pid = parejaId();
  $("#animo-nota").placeholder = `Frase del día para ${pid ? nombreDe(pid) : "tu pareja"}`;
  $("#ventana-animo").classList.remove("oculto");
}

const cerrar = () => $("#ventana-animo").classList.add("oculto");
const marcarDia = () => setDoc(doc(db, "users", me.uid), { popupDia: hoy() }, { merge: true }).catch(fallo);

// Primera vez del día (se guarda en la base de datos, así vale para todos tus dispositivos)
function revisarDia() {
  if (!me || !animos || !users?.[me.uid]?.nombre || document.hidden) return;
  if (users[me.uid].popupDia === hoy() || !$("#ventana-animo").classList.contains("oculto")) return;
  abrir(false);
}

$("#form-animo").addEventListener("click", (e) => {
  const b = e.target.closest("[data-emoji]");
  if (b) marcarEmoji(b.dataset.emoji);
});

$("#animo-cerrar").addEventListener("click", () => {
  cerrar();
  if (!manual) marcarDia();
});

$("#form-animo").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!elegido) return toast("Elige un emoji.");

  const frase = $("#animo-frase").value.trim().slice(0, 60);
  const texto = $("#animo-nota").value.trim().slice(0, 200);
  const antes = animos[me.uid];
  const cambiaEstado = !manual || antes?.emoji !== elegido || (antes?.frase || "") !== frase;
  const pid = parejaId();
  const batch = writeBatch(db);

  // Sin merge: al cambiar de estado se borra la reacción anterior
  if (cambiaEstado) batch.set(doc(db, "animos", me.uid), { emoji: elegido, frase, fecha: serverTimestamp() });
  if (texto) batch.set(doc(db, "notas", me.uid), { texto, fecha: serverTimestamp() });
  batch.set(doc(db, "users", me.uid), { popupDia: hoy() }, { merge: true });
  batch.commit().catch(fallo);
  cerrar();
  toast("Guardado 💗");

  if (!pid) return;
  if (cambiaEstado && users[pid]?.avisoAnimo !== false) {
    avisar(pid, `${elegido} ${nombreDe(me.uid)} ha cambiado su estado${frase ? ` — ${frase}` : ""}`);
  }
  if (texto) avisar(pid, `💌 ${nombreDe(me.uid)} te ha dejado una nota: ${texto}`);
});

/* ---------- Mimos y ajustes ---------- */
$("#zona-animo").addEventListener("click", (e) => {
  if (e.target.closest('[data-animo="editar"]')) return abrir(true);

  const b = e.target.closest("[data-mimo]");
  const pid = parejaId();
  if (!b || !pid) return;
  const mimo = b.dataset.mimo;
  if (animos[pid]?.reaccion === mimo) return toast("Ya le has mandado ese mimo.");
  updateDoc(doc(db, "animos", pid), { reaccion: mimo }).catch(fallo);
  toast(`${mimo} enviado`);
  avisar(pid, `${mimo} ${nombreDe(me.uid)} ha reaccionado a tu estado`);
});

// Cada uno decide si quiere recibir el aviso de cambio de estado del otro
$("#btn-aviso-animo").addEventListener("click", () => {
  const activar = users?.[me.uid]?.avisoAnimo === false;
  setDoc(doc(db, "users", me.uid), { avisoAnimo: activar }, { merge: true })
    .then(() => toast(activar ? "Avisos de ánimo activados 🔔" : "Avisos de ánimo desactivados"))
    .catch(fallo);
});

/* ---------- Carga de datos ---------- */
function escuchar(nombre, guardar) {
  unsubs.push(onSnapshot(collection(db, nombre), (s) => {
    guardar(Object.fromEntries(s.docs.map((d) => {
      const data = d.data({ serverTimestamps: "estimate" });
      return [d.id, { ...data, ms: data.fecha?.toMillis?.() ?? Date.now() }];
    })));
    render();
    revisarDia();
  }, fallo));
}

onAuthStateChanged(auth, (user) => {
  unsubs.forEach((u) => u());
  unsubs = [];
  users = animos = notas = undefined;
  me = user;
  cerrar();
  $("#zona-animo").innerHTML = "";
  if (!user) return;

  escuchar("users", (d) => (users = d));
  escuchar("animos", (d) => (animos = d));
  escuchar("notas", (d) => (notas = d));
});

// La PWA puede quedarse abierta de un día para otro
document.addEventListener("visibilitychange", revisarDia);
setInterval(revisarDia, 60000);