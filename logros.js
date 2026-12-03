// Logros: guardado en Firestore, entrega de vales de logros, avisos y sección "Logros".
// Se carga después de app.js y usa la misma app de Firebase.
// Los botones de canjear usan data-accion="usar-comodin", que ya gestiona app.js.
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, updateDoc, writeBatch, runTransaction, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { SIMPLES, CON_NIVEL, LOGROS_POR_VALE, infoLogro, evaluar } from "./logros-reglas.js";

const auth = getAuth();
const db = getFirestore();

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
  toast("Error con los logros. Revisa la conexión.");
}

/* ---------- Estado ---------- */
let me = null;
let datos = {};          // colecciones cargadas (undefined = todavía sin cargar)
let unsubs = [];
let viendoPareja = false;
const abiertos = new Set();   // logros con las condiciones desplegadas
const vistos = new Set();     // avisos ya cerrados en este móvil
const marcando = new Set();   // canjes a los que se les está anotando "laMasCara"
const guardando = new Set();  // uids con un guardado en curso

const NECESARIOS = ["users", "movs", "canjes", "sugerencias", "vales", "recs", "logros", "estados", "inicio", "rachasInicio"];
const listo = () => me && NECESARIOS.every((k) => datos[k] !== undefined);
const parejaId = () => Object.keys(datos.users || {}).find((id) => id !== me?.uid) || null;
const nombreDe = (uid) => datos.users?.[uid]?.nombre || "Alguien";

// logrosEstado/<uid>: { desde: último restablecimiento (0 = nunca), valesDados }
const estadoDe = (uid) => ({ desde: 0, valesDados: 0, ...datos.estados?.[uid] });
// Logros guardados de alguien (los anteriores al último restablecimiento no cuentan)
function logrosDe(uid) {
  const { desde } = estadoDe(uid);
  return datos.logros.filter((l) => l.uid === uid && l.gen === desde);
}

function evaluarUid(uid) {
  const reinicio = estadoDe(uid).desde;
  return evaluar(uid, {
    ...datos,
    cumple: datos.users[uid]?.cumple,
    desde: Math.max(datos.inicio, reinicio),
    reinicio,
    ahora: Date.now()
  });
}

/* ---------- Desbloquear logros y entregar vales ---------- */
// No hay servidor: cualquiera de los dos móviles comprueba los logros de ambos.
// Todo se hace en transacciones con ids fijos, así nada se crea dos veces.
function guardarLogros(uid, ids, gen) {
  return runTransaction(db, async (tx) => {
    const est = await tx.get(doc(db, "logrosEstado", uid));
    if ((est.data()?.desde || 0) !== gen) return; // se acaba de restablecer
    const refs = ids.map((id) => doc(db, "logros", `${uid}_${gen}_${id}`));
    const snaps = [];
    for (const ref of refs) snaps.push(await tx.get(ref));
    snaps.forEach((s, i) => {
      if (!s.exists()) tx.set(refs[i], { uid, logro: ids[i], gen, visto: false, fecha: serverTimestamp() });
    });
  });
}

function entregarVales(uid, de, total, gen) {
  const ref = doc(db, "logrosEstado", uid);
  return runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    const actual = { desde: 0, valesDados: 0, ...s.data() };
    if (actual.desde !== gen || actual.valesDados >= total) return;
    for (let n = actual.valesDados + 1; n <= total; n++) {
      tx.set(doc(db, "vales", `logros_${uid}_${gen}_${n}`), {
        comodin: true, logros: true, recompensaId: null, nombre: "Vale de logros",
        de, para: uid, fecha: serverTimestamp()
      });
    }
    tx.set(ref, { desde: gen, valesDados: total });
  });
}

// Al usar un vale sorpresa se anota en el canje si era la recompensa más cara disponible
// (hay que mirarlo en ese momento, porque las recompensas pueden cambiar después).
function anotarLaMasCara() {
  for (const c of datos.canjes) {
    if (c.estado !== "pendiente" || !c.valeId?.startsWith("sorpresa_") || c.laMasCara !== undefined) continue;
    if (marcando.has(c.id)) continue;
    const ocupadas = new Set(datos.canjes
      .filter((x) => x.estado === "pendiente" && x.id !== c.id)
      .map((x) => x.recompensaId));
    const libres = datos.recs.filter((r) => r.paraUid === c.de && !ocupadas.has(r.id));
    const elegida = libres.find((r) => r.id === c.recompensaId);
    if (!elegida) continue;
    marcando.add(c.id);
    updateDoc(doc(db, "canjes", c.id), { laMasCara: libres.every((r) => r.coste <= elegida.coste) })
      .catch((e) => console.error(e));
  }
}

function revisar() {
  if (!listo()) return;
  anotarLaMasCara();

  const uids = Object.keys(datos.users);
  for (const uid of uids) {
    if (guardando.has(uid)) continue;
    const gen = estadoDe(uid).desde;
    const tengo = new Set(logrosDe(uid).map((l) => l.logro));
    const nuevos = [...evaluarUid(uid).cumplidos].filter((id) => !tengo.has(id));
    const total = Math.floor(tengo.size / LOGROS_POR_VALE);
    const otro = uids.find((u) => u !== uid);

    let tarea = null;
    if (nuevos.length) tarea = guardarLogros(uid, nuevos, gen);
    else if (otro && total > estadoDe(uid).valesDados) tarea = entregarVales(uid, otro, total, gen);
    if (!tarea) continue;

    guardando.add(uid);
    tarea.catch((e) => console.error(e)).finally(() => {
      guardando.delete(uid);
      programar();
    });
  }
}

/* ---------- Aviso al desbloquear (solo lo ve quien lo consigue) ---------- */
function sinVer() {
  if (!listo()) return [];
  return logrosDe(me.uid)
    .filter((l) => !l.visto && !vistos.has(l.id) && infoLogro(l.logro))
    .sort((a, b) => a.ms - b.ms);
}

function renderAviso() {
  const cola = sinVer();
  $("#aviso-logro").classList.toggle("oculto", cola.length === 0);
  if (!cola.length) return;
  const info = infoLogro(cola[0].logro);
  $("#aviso-logro").dataset.id = cola[0].id;
  $("#aviso-logro-icono").textContent = info.icono;
  $("#aviso-logro-nombre").textContent = info.nombre;
  $("#aviso-logro-desc").textContent = info.desc;
  $("#aviso-logro-resto").textContent = cola.length > 1 ? `Y ${cola.length - 1} más` : "";
}

$("#aviso-logro-ok").addEventListener("click", () => {
  const id = $("#aviso-logro").dataset.id;
  vistos.add(id);
  updateDoc(doc(db, "logros", id), { visto: true }).catch((e) => console.error(e));
  renderAviso();
});

/* ---------- Sección Logros ---------- */
function fila({ clave, icono, nombre, estado, bloqueado, condiciones, extra = "" }) {
  const abierto = abiertos.has(clave);
  const boton = condiciones
    ? `<button class="boton chico neutro" data-logro="${clave}">${abierto ? "Ocultar" : "Ver condiciones"}</button>`
    : "";
  return `
    <div class="item col logro ${bloqueado ? "bloqueado" : ""}">
      <div class="fila">
        <div class="icono">${icono}</div>
        <div class="texto">
          <div class="titulo">${esc(nombre)}</div>
          <div class="detalle">${estado}</div>
        </div>
        ${boton}
      </div>
      ${extra}
      ${condiciones && abierto ? `<div class="condiciones">${esc(condiciones)}</div>` : ""}
    </div>`;
}

function filaSimple(l, tengo, mio) {
  const hecho = tengo.has(l.id);
  const secreto = l.oculto && !hecho;
  return fila({
    clave: l.id,
    icono: secreto ? "❓" : l.icono,
    nombre: secreto ? "???" : l.nombre,
    estado: hecho ? "✅ Desbloqueado" : l.oculto ? "🔒 Logro oculto" : "🔒 Bloqueado",
    bloqueado: !hecho,
    // De un logro oculto solo se enseña la descripción, nunca la condición exacta
    condiciones: hecho || !mio && l.oculto ? "" : secreto ? l.desc : l.como
  });
}

function filaNivel(c, tengo, progreso) {
  // Solo se enseña el nombre e icono del nivel alcanzado
  let nivel = 0;
  c.niveles.forEach((_, i) => { if (tengo.has(`${c.id}_${i + 1}`)) nivel = i + 1; });
  const alcanzado = c.niveles[nivel - 1];
  const siguiente = c.niveles[nivel];

  let barra = `<div class="detalle">Nivel máximo alcanzado 🎉</div>`;
  if (siguiente) {
    const meta = siguiente[2];
    const llevas = Math.min(progreso[c.id], meta);
    barra = `
      <div class="progreso"><div style="width:${(llevas / meta) * 100}%"></div></div>
      <div class="detalle">Llevas ${llevas} de ${meta} ${c.unidad} · te faltan ${meta - llevas}</div>`;
  }
  return fila({
    clave: c.id,
    icono: alcanzado ? alcanzado[0] : "🔒",
    nombre: alcanzado ? alcanzado[1] : c.titulo,
    estado: alcanzado ? `✅ ${c.titulo} · nivel ${nivel} de ${c.niveles.length}` : "🔒 Bloqueado",
    bloqueado: !alcanzado,
    condiciones: siguiente ? `Siguiente nivel: llegar a ${siguiente[2]} ${c.unidad}.` : "",
    extra: barra
  });
}

function renderSeccion() {
  if (!listo()) return;
  const pid = parejaId();
  if (!pid) viendoPareja = false;
  const mio = !viendoPareja;
  const uid = mio ? me.uid : pid;

  const tengo = new Set(logrosDe(uid).map((l) => l.logro));
  const { progreso } = evaluarUid(uid);
  // Del otro no se ven los logros ocultos (ni aunque los tenga)
  const simples = SIMPLES.filter((l) => mio || !l.oculto);
  // De la pareja no se enseña el texto "te faltan" en primera persona
  let niveles = CON_NIVEL.map((c) => filaNivel(c, tengo, progreso)).join("");
  if (!mio) niveles = niveles.replaceAll("Llevas ", "Lleva ").replaceAll("te faltan", "le faltan");

  // Vales de logros (solo en los míos)
  let cabecera = "";
  if (mio) {
    const enUso = new Set(datos.canjes.filter((c) => c.estado === "pendiente").map((c) => c.valeId));
    const valesLogros = datos.vales.filter((v) => v.logros && v.para === me.uid);
    const libres = valesLogros.filter((v) => !enUso.has(v.id));
    const faltan = LOGROS_POR_VALE - (tengo.size % LOGROS_POR_VALE);
    const boton = libres.length
      ? `<button class="boton ancho" data-accion="usar-comodin" data-id="${libres[0].id}">🏆 Canjear vale de logros (×${libres.length})</button>`
      : "";
    const pendientes = valesLogros.length - libres.length;
    cabecera = `
      ${boton}
      <p class="aviso">Cada ${LOGROS_POR_VALE} logros ganas un vale de logros para canjear gratis cualquier recompensa.
        ${faltan === 1 ? "Te falta 1 logro" : `Te faltan ${faltan} logros`} para el siguiente.${pendientes ? ` Tienes ${pendientes} en canjes pendientes.` : ""}</p>`;
  }

  const total = simples.filter((l) => tengo.has(l.id)).length +
    CON_NIVEL.reduce((t, c) => t + c.niveles.filter((_, i) => tengo.has(`${c.id}_${i + 1}`)).length, 0);

  const selector = pid
    ? `<div class="selector">
        <button type="button" data-ver="mio" class="${mio ? "activo" : ""}">Míos</button>
        <button type="button" data-ver="pareja" class="${mio ? "" : "activo"}">De ${esc(nombreDe(pid))}</button>
      </div>`
    : "";

  $("#contenido-logros").innerHTML = `
    ${selector}
    ${cabecera}
    <h2 class="subtitulo">Desbloqueados: ${total}</h2>
    <h2 class="subtitulo">Con niveles</h2>
    <div class="lista">${niveles}</div>
    <h2 class="subtitulo">Especiales</h2>
    <div class="lista">${simples.map((l) => filaSimple(l, tengo, mio)).join("")}</div>
    ${mio ? `<button type="button" class="boton peligro ancho" id="btn-reset-logros">Restablecer mis logros</button>` : ""}`;
}

/* ---------- Restablecer (3 confirmaciones) ---------- */
function restablecer() {
  const enUso = new Set(datos.canjes.filter((c) => c.estado === "pendiente").map((c) => c.valeId));
  const valesLogros = datos.vales.filter((v) => v.logros && v.para === me.uid);
  if (valesLogros.some((v) => enUso.has(v.id))) {
    return toast("Tienes un vale de logros en un canje pendiente. Cancélalo o espera a que se cumpla.");
  }

  if (!confirm("1 de 3 · ¿Restablecer tus logros?\n\nSe borrarán todos y los contadores empezarán de cero.")) return;
  if (!confirm(`2 de 3 · También perderás los vales de logros sin usar (${valesLogros.length}). ¿Continuar?`)) return;
  if (!confirm("3 de 3 · ÚLTIMO AVISO: esto no se puede deshacer. ¿Borrar tus logros?")) return;

  const batch = writeBatch(db);
  batch.set(doc(db, "logrosEstado", me.uid), { desde: Date.now(), valesDados: 0 });
  for (const l of datos.logros) if (l.uid === me.uid) batch.delete(doc(db, "logros", l.id));
  for (const v of valesLogros) batch.delete(doc(db, "vales", v.id));
  batch.commit().then(() => toast("Logros restablecidos")).catch(fallo);
}

$("#contenido-logros").addEventListener("click", (e) => {
  const cond = e.target.closest("[data-logro]");
  if (cond) {
    const clave = cond.dataset.logro;
    if (!abiertos.delete(clave)) abiertos.add(clave);
    return renderSeccion();
  }
  const ver = e.target.closest("[data-ver]");
  if (ver) {
    viendoPareja = ver.dataset.ver === "pareja";
    abiertos.clear();
    return renderSeccion();
  }
  if (e.target.closest("#btn-reset-logros")) restablecer();
});

/* ---------- Navegación ---------- */
// app.js ya oculta las demás vistas; aquí se muestra o esconde la de Logros
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const esLogros = btn.dataset.tab === "logros";
    $("#vista-logros").classList.toggle("oculto", !esLogros);
    if (esLogros) {
      $("#titulo").textContent = "Logros";
      renderSeccion();
    }
  });
});

/* ---------- Carga de datos ---------- */
let temporizador;
function programar() {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => {
    if (!listo()) return;
    revisar();
    renderSeccion();
    renderAviso();
  }, 300);
}

// Para el aniversario y los cambios de día con la app abierta
setInterval(programar, 60000);

const ms = (t) => t?.toMillis?.() ?? null;

function escuchar(clave, ref, convertir) {
  unsubs.push(onSnapshot(ref, (s) => {
    datos[clave] = convertir(s);
    programar();
  }, fallo));
}

const lista = (s) => s.docs.map((d) => {
  const data = d.data({ serverTimestamps: "estimate" });
  return {
    id: d.id, ...data,
    ms: ms(data.fecha) ?? Date.now(),
    resueltaMs: ms(data.resuelta),
    borradoMs: ms(data.borradoEn)
  };
});
const porId = (s) => Object.fromEntries(s.docs.map((d) => [d.id, d.data()]));

// Momento desde el que cuentan los logros (se crea solo la primera vez)
let creandoInicio = false;
function crearInicio() {
  if (creandoInicio) return;
  creandoInicio = true;
  const ref = doc(db, "config", "logros");
  runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists()) tx.set(ref, { desde: Date.now() });
  }).catch((e) => console.error(e)).finally(() => { creandoInicio = false; });
}

onAuthStateChanged(auth, (user) => {
  unsubs.forEach((u) => u());
  unsubs = [];
  datos = {};
  viendoPareja = false;
  abiertos.clear();
  vistos.clear();
  marcando.clear();
  me = user;
  $("#aviso-logro").classList.add("oculto");
  $("#contenido-logros").innerHTML = "";
  if (!user) return;

  escuchar("users", collection(db, "users"), porId);
  escuchar("movs", collection(db, "movimientos"), lista);
  escuchar("canjes", collection(db, "canjes"), lista);
  escuchar("sugerencias", collection(db, "sugerencias"), lista);
  escuchar("vales", collection(db, "vales"), lista);
  escuchar("recs", collection(db, "recompensas"), lista);
  escuchar("logros", collection(db, "logros"), lista);
  escuchar("estados", collection(db, "logrosEstado"), porId);
  escuchar("rachasInicio", doc(db, "config", "rachas"), (s) => s.data()?.inicio ?? null);
  escuchar("inicio", doc(db, "config", "logros"), (s) => {
    if (!s.exists()) { crearInicio(); return undefined; }
    return s.data().desde;
  });
});