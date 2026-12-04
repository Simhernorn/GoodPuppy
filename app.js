import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, setDoc, addDoc, deleteDoc, updateDoc, writeBatch,
  runTransaction, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { festejar, revisarRecibidos } from "./festejo.js";
import { escucharApuestas, renderApuestas, enApuestas } from "./apuestas.js";
import { iniciarFiltros, filtrar } from "./filtros.js";
import { MAX_METAS, metasValidas, botonMeta, alternarMeta, renderMetas } from "./metas.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* ---------- Utilidades ---------- */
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

function mostrarPantalla(id) {
  for (const p of ["cargando", "login", "app"]) {
    $("#" + p).classList.toggle("oculto", p !== id);
  }
}

function fechaCorta(ms) {
  return new Date(ms).toLocaleString("es-ES", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
  });
}

/* ---------- Estado ---------- */
let me = null;          // usuario autenticado
let users = {};         // { uid: { nombre, email } }
let movs = [];          // movimientos (dar / quitar / canje / vale / vale_canje / bonus). Los borrados se conservan con borrado: true
let recs = [];          // recompensas
let vales = [];         // vales (un documento por vale)
let canjes = [];        // canjes (pendiente / cumplido / cancelado)
let sugerencias = [];   // sugerencias de recompensas (pendiente / aceptada / rechazada)
let sorpresasDesde = null;       // día desde el que se entregan vales sorpresa (config/sorpresas)
let sorpresasEntregadas = null;  // Set con los ids de las sorpresas ya entregadas (null = sin cargar)
let rachasInicio = null; // día (AAAA-MM-DD) desde el que cuentan las rachas (config/rachas)
let listoMovs = false;  // ya se han cargado los movimientos de la base de datos
let editandoId = null;  // recompensa que se está editando
let unsubs = [];
let tabActual = "inicio";
let modo = "dar";       // "dar" o "quitar"

const nombreDe = (uid) => users[uid]?.nombre || "Alguien";
const parejaId = () => Object.keys(users).find((id) => id !== me?.uid) || null;
const misMetas = () => metasValidas(users[me.uid]?.metas, recs, me.uid);

// Los movimientos borrados no cuentan para nada (saldo, racha, bonus), pero siguen guardados.
function saldo(uid) {
  let total = 0;
  for (const m of movs) {
    if (m.borrado) continue;
    if (m.tipo === "dar" && m.para === uid) total += m.puntos;
    if (m.tipo === "bonus" && m.para === uid) total += m.puntos;
    if (m.tipo === "canje" && m.de === uid) total -= m.puntos;
    if (m.tipo === "quitar" && m.para === uid) total -= m.puntos;
    if (m.tipo === "apuesta" && m.para === uid) total += m.puntos;
    if (m.tipo === "apuesta" && m.de === uid) total -= m.puntos;
  }
  return total;
}

// Canjes que siguen pendientes (todavía no han descontado nada)
const pendientes = () => canjes.filter((c) => c.estado === "pendiente");
// ¿Hay ya un canje pendiente de esta recompensa (por puntos o por vale)?
const pendienteDe = (recompensaId) => pendientes().find((c) => c.recompensaId === recompensaId);
// Puntos "reservados" por canjes pendientes de puntos: aún no se han descontado,
// pero no se pueden gastar en otra cosa.
const reservados = (uid) =>
  pendientes()
    .filter((c) => c.metodo === "puntos" && c.de === uid)
    .reduce((t, c) => t + c.coste, 0) + enApuestas(uid);

function fallo(e) {
  console.error(e);
  toast("Error con la base de datos. Revisa las reglas de Firestore.");
}

/* ---------- Rachas ---------- */
// Los días se cuentan en hora de España, así los dos móviles coinciden.
const ZONA = "Europe/Madrid";
const diaDe = (ms) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: ZONA }); // AAAA-MM-DD
// +10% por cada 10 días de racha, con un máximo del 50%
const porcentajeBonus = (racha) => Math.min(50, Math.floor(racha / 10) * 10);

// La racha se calcula recorriendo, en orden, lo que ha recibido esa persona:
//  - "dar": si ese día todavía no contaba, la racha suma 1
//  - "quitar": la racha vuelve a 0 (y si luego recibe puntos ese mismo día, vuelve a ser 1)
//  - canjear puntos o usar un vale no cuenta: no rompe la racha
// Solo se tienen en cuenta los movimientos no borrados desde rachasInicio.
// "excluirId" sirve para calcular cómo quedaría la racha si se borrara ese movimiento.
// Devuelve la racha actual, el último día contado y, por día, los puntos recibidos y la racha al terminar el día.
function estadoRacha(uid, excluirId = null) {
  let racha = 0;
  let ultimo = null;
  const dias = {};
  if (!rachasInicio) return { racha, ultimo, dias };

  const eventos = movs
    .filter((m) => !m.borrado && m.id !== excluirId && (m.tipo === "dar" || m.tipo === "quitar") && m.para === uid)
    .map((m) => ({ tipo: m.tipo, puntos: m.puntos, ms: m.ms, dia: diaDe(m.ms) }))
    .filter((m) => m.dia >= rachasInicio)
    .sort((a, b) => a.ms - b.ms);

  for (const m of eventos) {
    if (!dias[m.dia]) dias[m.dia] = { dar: 0, racha: 0 };
    if (m.tipo === "dar") {
      dias[m.dia].dar += m.puntos;
      if (ultimo !== m.dia) { racha += 1; ultimo = m.dia; }
    } else {
      racha = 0;
      ultimo = null;
    }
    dias[m.dia].racha = racha;
  }
  return { racha, ultimo, dias };
}

// Crea (una sola vez) el día de inicio de las rachas
let creandoInicio = false;
function crearInicioRachas() {
  if (creandoInicio) return;
  creandoInicio = true;
  const ref = doc(db, "config", "rachas");
  runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists()) tx.set(ref, { inicio: diaDe(Date.now()) });
  }).catch((e) => { console.error(e); creandoInicio = false; });
}

// Bonus de racha: al acabar el día se suma a tu saldo un porcentaje de los puntos que recibiste ese día
// (según tu racha al terminar el día). Se guarda como un movimiento con id fijo
// "bonus_<uid>_<día>", así aunque los dos móviles lo intenten a la vez solo se crea uno.
// No hay servidor: se apunta la primera vez que alguno de los dos tiene la app abierta pasada la medianoche.
// Si luego se borra un movimiento y cambia lo que correspondía, el bonus de esos días se corrige solo.
// (Un bonus que se hubiera borrado a mano en la base de datos no se vuelve a crear.)
const bonusEnCurso = new Set();
function revisarBonus() {
  if (!me || !listoMovs || !rachasInicio) return;
  const hoy = diaDe(Date.now());

  for (const uid of Object.keys(users)) {
    const { dias } = estadoRacha(uid);
    const diasRevisar = new Set(Object.keys(dias));
    for (const m of movs) if (m.tipo === "bonus" && m.para === uid && m.dia) diasRevisar.add(m.dia);

    for (const dia of diasRevisar) {
      if (dia >= hoy) continue; // solo días ya terminados
      const d = dias[dia] || { dar: 0, racha: 0 };
      const porcentaje = d.dar > 0 ? porcentajeBonus(d.racha) : 0;
      const puntos = Math.round((d.dar * porcentaje) / 100);

      const id = `bonus_${uid}_${dia}`;
      const actual = movs.find((m) => m.id === id);
      if (actual?.borrado) continue;
      const alDia = actual
        ? actual.puntos === puntos && actual.porcentaje === porcentaje && actual.racha === d.racha
        : puntos <= 0;
      if (alDia || bonusEnCurso.has(id)) continue;
      bonusEnCurso.add(id);

      const datos = { puntos, porcentaje, racha: d.racha, motivo: `Bonus de racha (${porcentaje}%)` };
      const ref = doc(db, "movimientos", id);
      runTransaction(db, async (tx) => {
        const s = await tx.get(ref);
        if (s.exists()) {
          if (!s.data().borrado) tx.update(ref, datos);
        } else if (puntos > 0) {
          tx.set(ref, { tipo: "bonus", para: uid, dia, ...datos, fecha: serverTimestamp() });
        }
      }).catch((e) => console.error(e)).finally(() => bonusEnCurso.delete(id));
    }
  }
}

// Al terminar el día (con la app abierta) se refresca la pantalla y se revisa el bonus
setInterval(() => {
  if (!me) return;
  revisarBonus();
  revisarSorpresas();
  render();
}, 60000);

/* ---------- Vales sorpresa ---------- */
// Días especiales en formato MM-DD. El cumpleaños de cada uno está en users.cumple.
const FESTIVOS = [
  { id: "aniversario", nombre: "Aniversario", dia: "04-17" },
  { id: "navidad", nombre: "Navidad", dia: "12-25" },
  { id: "sanvalentin", nombre: "San Valentín", dia: "02-14" },
  { id: "noudoctubre", nombre: "Nou d'Octubre", dia: "10-09" },
  { id: "anonuevo", nombre: "Año Nuevo", dia: "01-01" },
  { id: "crema", nombre: "Crema de Fallas", dia: "03-19" },
  { id: "sanjuan", nombre: "San Juan", dia: "06-24" }
];

let creandoDesde = false;
function crearInicioSorpresas() {
  if (creandoDesde) return;
  creandoDesde = true;
  const ref = doc(db, "config", "sorpresas");
  runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists()) tx.set(ref, { desde: diaDe(Date.now()) });
  }).catch((e) => { console.error(e); creandoDesde = false; });
}

// No hay servidor: los vales se crean cuando alguno de los dos abre la app el día señalado
// o después (si nadie la abrió ese día, no se pierden). La colección "sorpresas" recuerda
// lo ya entregado, así no se repite aunque el vale ya se haya gastado.
const sorpresasEnCurso = new Set();
function revisarSorpresas() {
  const pid = parejaId();
  if (!me || !pid || !sorpresasDesde || !sorpresasEntregadas) return;
  const hoy = diaDe(Date.now());
  const uids = [me.uid, pid];

  for (let año = Number(sorpresasDesde.slice(0, 4)); año <= Number(hoy.slice(0, 4)); año++) {
    const eventos = [];
    for (const uid of uids) {
      for (const f of FESTIVOS) eventos.push({ ...f, uid });
      const cumple = users[uid]?.cumple;
      if (cumple) eventos.push({ id: "cumple", nombre: "Cumpleaños", dia: cumple, uid });
    }
    for (const ev of eventos) {
      const fecha = `${año}-${ev.dia}`;
      if (fecha < sorpresasDesde || fecha > hoy) continue;
      // Un solo cumpleaños por persona y año, aunque se cambie la fecha
      const id = `${año}_${ev.id}_${ev.uid}`;
      if (sorpresasEntregadas.has(id) || sorpresasEnCurso.has(id)) continue;
      entregarSorpresa(id, ev, fecha, uids.find((u) => u !== ev.uid));
    }
  }
}

function entregarSorpresa(id, ev, dia, de) {
  sorpresasEnCurso.add(id);
  const nombre = `Vale por ${ev.nombre}`;
  const ref = doc(db, "sorpresas", id);
  runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    if (s.exists()) return false;
    tx.set(ref, { para: ev.uid, nombre, dia, fecha: serverTimestamp() });
    tx.set(doc(db, "vales", `sorpresa_${id}`), {
      comodin: true, recompensaId: null, nombre, de, para: ev.uid, fecha: serverTimestamp()
    });
    tx.set(doc(db, "movimientos", `sorpresa_${id}`), {
      tipo: "sorpresa", para: ev.uid, motivo: nombre, fecha: serverTimestamp()
    });
    return true;
  }).then((creado) => {
    if (creado) avisar(ev.uid, `🎉 ¡Sorpresa! Tienes un **${nombre}**: canjea gratis la recompensa que quieras`);
  }).catch((e) => console.error(e)).finally(() => sorpresasEnCurso.delete(id));
}

// ¿Este vale está ya metido en un canje pendiente?
const valeEnUso = (valeId) => pendientes().some((c) => c.valeId === valeId);

// Un vale sorpresa sirve para cualquier recompensa de las que me ofrecen
function usarComodin(id) {
  const v = vales.find((x) => x.id === id);
  if (!v || v.para !== me.uid) return;
  if (valeEnUso(v.id)) return toast("Este vale ya está en un canje pendiente.");

  const libres = recs
    .filter((r) => r.paraUid === me.uid && !pendienteDe(r.id))
    .sort((a, b) => a.coste - b.coste);
  if (!libres.length) return toast("No hay recompensas disponibles para canjear ahora.");

  const lista = libres.map((r, i) => `${i + 1}. ${r.nombre} (${r.coste})`).join("\n");
  const entrada = prompt(`${v.nombre}: escribe el número de la recompensa que quieres.\n\n${lista}`);
  if (entrada === null) return;
  const r = libres[Number(entrada.trim()) - 1];
  if (!r) return toast("Ese número no está en la lista.");
  if (!confirm(`¿Usar "${v.nombre}" para "${r.nombre}"?\n\nQuedará pendiente hasta que ${nombreDe(v.de)} la marque como cumplida.`)) return;

  addDoc(collection(db, "canjes"), {
    recompensaId: r.id, nombre: r.nombre, coste: 0, metodo: "vale", valeId: v.id,
    de: me.uid, para: v.de, estado: "pendiente", fecha: serverTimestamp()
  }).catch(fallo);
  toast("Vale pendiente ⏳");
  festejar();
  avisar(v.de, `🎉 ${nombreDe(me.uid)} ha usado su **${v.nombre}** para **${r.nombre}**. Queda pendiente hasta que la marques como cumplida ⏳`);
}

$("#btn-cumple").addEventListener("click", () => {
  const actual = users[me.uid]?.cumple;
  const entrada = prompt(
    "Tu cumpleaños (día/mes, por ejemplo 05/09):",
    actual ? actual.split("-").reverse().join("/") : ""
  );
  if (entrada === null) return;
  const m = entrada.trim().match(/^(\d{1,2})\/(\d{1,2})$/);
  const dia = Number(m?.[1]);
  const mes = Number(m?.[2]);
  // 2000 es bisiesto, así que el 29/02 también vale
  if (!m || mes < 1 || mes > 12 || dia < 1 || dia > new Date(2000, mes, 0).getDate()) {
    return toast("Escribe la fecha como día/mes.");
  }
  const cumple = `${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  setDoc(doc(db, "users", me.uid), { cumple }, { merge: true })
    .then(() => toast("Cumpleaños guardado 🎂"))
    .catch(fallo);
});

/* ---------- Autenticación ---------- */
$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = $("#login-error");
  error.textContent = "";
  try {
    await signInWithEmailAndPassword(auth, $("#login-email").value.trim(), $("#login-pass").value);
  } catch (err) {
    const credenciales = ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-email"];
    error.textContent = credenciales.includes(err.code)
      ? "Email o contraseña incorrectos."
      : "No se pudo iniciar sesión. Inténtalo de nuevo.";
  }
});

$("#btn-salir").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  unsubs.forEach((u) => u());
  unsubs = [];
  listoMovs = false;
  rachasInicio = null;
  creandoInicio = false;
  sorpresasDesde = null;
  sorpresasEntregadas = null;
  creandoDesde = false;

  if (!user) {
    me = null; users = {}; movs = []; recs = []; vales = []; canjes = []; sugerencias = [];
    cerrarFormSugerencia();
    mostrarPantalla("login");
    return;
  }

  me = user;
  mostrarPantalla("app");

  try {
    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const base = (user.email || "yo").split("@")[0];
      await setDoc(ref, {
        nombre: base.charAt(0).toUpperCase() + base.slice(1),
        email: user.email || ""
      });
    }
  } catch (e) { fallo(e); }

  unsubs.push(onSnapshot(collection(db, "users"), (s) => {
    users = {};
    s.forEach((d) => (users[d.id] = d.data()));
    render();
    revisarBonus();
    revisarSorpresas();
  }, fallo));

  unsubs.push(onSnapshot(doc(db, "config", "sorpresas"), (s) => {
    if (s.exists()) {
      sorpresasDesde = s.data().desde || null;
      revisarSorpresas();
    } else {
      crearInicioSorpresas();
    }
  }, fallo));

  unsubs.push(onSnapshot(collection(db, "sorpresas"), (s) => {
    sorpresasEntregadas = new Set(s.docs.map((d) => d.id));
    revisarSorpresas();
  }, fallo));

  unsubs.push(onSnapshot(collection(db, "movimientos"), (s) => {
    movs = s.docs.map((d) => {
      const data = d.data({ serverTimestamps: "estimate" });
      return { id: d.id, ...data, ms: data.fecha?.toMillis?.() ?? Date.now() };
    });
    listoMovs = true;
    revisarRecibidos(movs, me.uid);
    render();
    revisarBonus();
  }, fallo));

  unsubs.push(onSnapshot(doc(db, "config", "rachas"), (s) => {
    if (s.exists()) {
      rachasInicio = s.data().inicio || null;
      render();
      revisarBonus();
    } else {
      crearInicioRachas();
    }
  }, fallo));

  unsubs.push(onSnapshot(collection(db, "recompensas"), (s) => {
    recs = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  }, fallo));

  unsubs.push(onSnapshot(collection(db, "vales"), (s) => {
    vales = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  }, fallo));

  unsubs.push(onSnapshot(collection(db, "canjes"), (s) => {
    canjes = s.docs.map((d) => {
      const data = d.data({ serverTimestamps: "estimate" });
      return { id: d.id, ...data, ms: data.fecha?.toMillis?.() ?? Date.now() };
    });
    render();
  }, fallo));

  unsubs.push(onSnapshot(collection(db, "sugerencias"), (s) => {
    sugerencias = s.docs.map((d) => {
      const data = d.data({ serverTimestamps: "estimate" });
      return { id: d.id, ...data, ms: data.fecha?.toMillis?.() ?? Date.now() };
    });
    render();
  }, fallo));

  unsubs.push(escucharApuestas({
    db, me: () => me?.uid, pid: parejaId, nombreDe, saldo, reservados,
    avisar, toast, fallo, esc, fechaCorta, render
  }));
});

/* ---------- Navegación ---------- */
const titulos = {
  inicio: "Inicio", recompensas: "Recompensas", sugerencias: "Sugerencias", historial: "Historial",
  rachas: "Rachas", apuestas: "Apuestas", ajustes: "Ajustes"
};

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    tabActual = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("activo", b === btn));
    for (const v of Object.keys(titulos)) {
      $("#vista-" + v).classList.toggle("oculto", v !== tabActual);
    }
    $("#titulo").textContent = titulos[tabActual];
    window.scrollTo(0, 0);
  });
});

/* ---------- Dar puntos ---------- */
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    $("#dar-cantidad").value = chip.dataset.cant;
    document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("activo", c === chip));
  });
});

$("#dar-cantidad").addEventListener("input", () => {
  const v = $("#dar-cantidad").value;
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("activo", c.dataset.cant === v));
});

document.querySelectorAll(".modo").forEach((btn) => {
  btn.addEventListener("click", () => {
    modo = btn.dataset.modo;
    document.querySelectorAll(".modo").forEach((b) => b.classList.toggle("activo", b === btn));
    render();
  });
});

$("#form-dar").addEventListener("submit", (e) => {
  e.preventDefault();
  const pid = parejaId();
  if (!pid) return toast("Tu pareja todavía no ha entrado en la app.");

  const puntos = parseInt($("#dar-cantidad").value, 10);
  if (!(puntos >= 1 && puntos <= 1000)) return toast("Pon una cantidad entre 1 y 1000.");

  if (modo === "quitar" && saldo(pid) - enApuestas(pid) < puntos) {
    return toast(`${nombreDe(pid)} solo tiene ${saldo(pid) - enApuestas(pid)} puntos que se puedan quitar.`);
  }

  // Racha que perdería la pareja si le quitan puntos (se mira antes de guardar el movimiento)
  const rachaPerdida = modo === "quitar" ? estadoRacha(pid).racha : 0;

  const motivo = $("#dar-motivo").value.trim().slice(0, 120);
  addDoc(collection(db, "movimientos"), {
    tipo: modo, de: me.uid, para: pid, puntos, motivo, fecha: serverTimestamp()
  }).catch(fallo);

  $("#dar-motivo").value = "";
  if (modo === "dar") {
    toast(`+${puntos} para ${nombreDe(pid)} 💗`);
    avisar(pid, `💗 ${nombreDe(me.uid)} te ha dado **+${puntos}** puntos${motivo ? ` — ${motivo}` : ""}`);
  } else {
    toast(`−${puntos} a ${nombreDe(pid)} 💔`);
    avisar(pid, `💔 ${nombreDe(me.uid)} te ha quitado **−${puntos}** puntos${motivo ? ` — ${motivo}` : ""}`);
    if (rachaPerdida > 0) {
      const dias = `${rachaPerdida} día${rachaPerdida > 1 ? "s" : ""}`;
      const texto = `🔥💔 Se ha roto la racha de **${nombreDe(pid)}** (${dias}) porque ${nombreDe(me.uid)} le ha quitado puntos`;
      avisar(pid, texto);
      avisar(me.uid, texto);
    }
  }
});

/* ---------- Recompensas ---------- */
function salirDeEdicion() {
  editandoId = null;
  $("#rec-nombre").value = "";
  $("#rec-coste").value = "";
  $("#titulo-form-rec").textContent = "Nueva recompensa";
  $("#btn-rec").textContent = "Añadir recompensa";
  $("#btn-cancelar-rec").classList.add("oculto");
}

$("#btn-cancelar-rec").addEventListener("click", salirDeEdicion);

$("#form-rec").addEventListener("submit", (e) => {
  e.preventDefault();
  const pid = parejaId();
  if (!pid) return toast("Tu pareja todavía no ha entrado en la app.");

  const nombre = $("#rec-nombre").value.trim().slice(0, 80);
  const coste = parseInt($("#rec-coste").value, 10);
  if (!nombre || !(coste >= 1 && coste <= 10000)) return toast("Revisa el nombre y el coste.");

  if (editandoId) {
    updateDoc(doc(db, "recompensas", editandoId), { nombre, coste }).catch(fallo);
    salirDeEdicion();
    toast("Recompensa actualizada ✏️");
    return;
  }

  addDoc(collection(db, "recompensas"), {
    nombre, coste, creadaPor: me.uid, paraUid: pid, fecha: serverTimestamp()
  }).catch(fallo);

  $("#rec-nombre").value = "";
  $("#rec-coste").value = "";
  toast("Recompensa añadida 🎁");
});

/* ---------- Sugerencias de recompensas ---------- */
// Cada uno sugiere recompensas que le gustaría recibir. Si el otro la acepta, pasa a ser
// una recompensa que él ofrece ("Las que ofreces") a quien la sugirió.
function cerrarFormSugerencia() {
  $("#form-sug").reset();
  $("#form-sug").classList.add("oculto");
  $("#btn-sugerir").classList.remove("oculto");
}

$("#btn-sugerir").addEventListener("click", () => {
  if (!parejaId()) return toast("Tu pareja todavía no ha entrado en la app.");
  $("#btn-sugerir").classList.add("oculto");
  $("#form-sug").classList.remove("oculto");
  $("#sug-nombre").focus();
});

$("#btn-cancelar-sug").addEventListener("click", cerrarFormSugerencia);

$("#form-sug").addEventListener("submit", (e) => {
  e.preventDefault();
  const pid = parejaId();
  if (!pid) return toast("Tu pareja todavía no ha entrado en la app.");

  const nombre = $("#sug-nombre").value.trim().slice(0, 80);
  const coste = parseInt($("#sug-coste").value, 10);
  if (!nombre || !(coste >= 1 && coste <= 10000)) return toast("Revisa el nombre y el coste.");

  addDoc(collection(db, "sugerencias"), {
    nombre, coste, de: me.uid, para: pid, estado: "pendiente", fecha: serverTimestamp()
  }).catch(fallo);

  cerrarFormSugerencia();
  toast("Sugerencia enviada 💡");
  avisar(pid, `💡 ${nombreDe(me.uid)} te ha sugerido la recompensa **${nombre}** (${coste} puntos). Acéptala o recházala en Sugerencias`);
});

// Acepta o rechaza una sugerencia pendiente. Se hace en una transacción para que
// no se pueda resolver dos veces (ni crear la recompensa duplicada).
// Al aceptar, la recompensa se crea en la misma transacción.
// Devuelve los datos de la sugerencia, o null si ya no estaba pendiente.
function resolverSugerencia(id, nuevoEstado, { coste, motivo } = {}) {
  const ref = doc(db, "sugerencias", id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().estado !== "pendiente") return null;
    const s = snap.data();
    const cambios = { estado: nuevoEstado, resuelta: serverTimestamp() };

    if (nuevoEstado === "aceptada") {
      const recRef = doc(collection(db, "recompensas"));
      tx.set(recRef, {
        nombre: s.nombre, coste, creadaPor: s.para, paraUid: s.de, fecha: serverTimestamp()
      });
      cambios.recompensaId = recRef.id;
      cambios.costeFinal = coste;
    } else {
      cambios.motivoRechazo = motivo;
    }

    tx.update(ref, cambios);
    return s;
  });
}

function aceptarSugerencia(id) {
  const s = sugerencias.find((x) => x.id === id);
  if (!s || s.estado !== "pendiente" || s.para !== me.uid) return;

  const entrada = prompt(
    `Vas a aceptar "${s.nombre}". ¿Cuántos puntos costará?\n\n${nombreDe(s.de)} propone ${s.coste}.`,
    String(s.coste)
  );
  if (entrada === null) return;
  const coste = Number(entrada.trim());
  if (!(Number.isInteger(coste) && coste >= 1 && coste <= 10000)) return toast("Pon un coste entre 1 y 10000.");

  resolverSugerencia(id, "aceptada", { coste }).then((res) => {
    if (!res) return toast("Esta sugerencia ya no estaba pendiente.");
    toast("Sugerencia aceptada ✅");
    const cambio = coste !== res.coste ? `, propusiste ${res.coste}` : "";
    avisar(res.de, `✅ ${nombreDe(me.uid)} ha aceptado tu sugerencia **${res.nombre}** (${coste} puntos${cambio}). Ya la puedes canjear en Recompensas`);
  }).catch(fallo);
}

function rechazarSugerencia(id) {
  const s = sugerencias.find((x) => x.id === id);
  if (!s || s.estado !== "pendiente" || s.para !== me.uid) return;

  const entrada = prompt(`Rechazar "${s.nombre}".\n\nMotivo del rechazo (opcional):`, "");
  if (entrada === null) return;
  const motivo = entrada.trim().slice(0, 200);

  resolverSugerencia(id, "rechazada", { motivo }).then((res) => {
    if (!res) return toast("Esta sugerencia ya no estaba pendiente.");
    toast("Sugerencia rechazada");
    avisar(res.de, `❌ ${nombreDe(me.uid)} ha rechazado tu sugerencia **${res.nombre}**${motivo ? `\nMotivo: ${motivo}` : ""}`);
  }).catch(fallo);
}

/* ---------- Canjes pendientes ---------- */
// Cierra un canje pendiente como "cumplido" o "cancelado".
// Se hace en una transacción para que, si los dos pulsan a la vez
// (uno cancela y el otro cumple), solo valga el primero y no se descuente dos veces.
// Devuelve los datos del canje, o null si ya no estaba pendiente.
function resolverCanje(id, nuevoEstado) {
  const ref = doc(db, "canjes", id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().estado !== "pendiente") return null;
    const c = snap.data();

    tx.update(ref, { estado: nuevoEstado, resuelta: serverTimestamp() });

    // Solo al cumplirse se quitan los puntos / el vale
    if (nuevoEstado === "cumplido") {
      if (c.metodo === "vale") {
        if (c.valeId) tx.delete(doc(db, "vales", c.valeId));
        tx.set(doc(collection(db, "movimientos")), {
          tipo: "vale_canje", de: c.de, motivo: c.nombre, fecha: serverTimestamp()
        });
      } else {
        tx.set(doc(collection(db, "movimientos")), {
          tipo: "canje", de: c.de, puntos: c.coste, motivo: c.nombre, fecha: serverTimestamp()
        });
      }
    }
    return c;
  });
}

/* ---------- Borrar movimientos ---------- */
// Texto de un movimiento de puntos (para la confirmación y para el aviso de Discord)
function describirMov(m, negrita) {
  const b = (t) => (negrita ? `**${t}**` : t);
  const motivo = m.motivo ? ` — ${m.motivo}` : "";
  const signo = m.tipo === "dar" ? `${m.tipo === "dar" ? "💗" : ""} ` : "💔 ";
  const cant = m.tipo === "dar" ? `+${m.puntos}` : `−${m.puntos}`;
  return `${signo}${nombreDe(m.de)} → ${nombreDe(m.para)}: ${b(`${cant} puntos`)}${motivo} (${fechaCorta(m.ms)})`;
}

// Borrar = marcar el movimiento como borrado (no se elimina de la base de datos, queda en el Historial tachado).
// Como saldo y racha se calculan a partir de los movimientos no borrados, los puntos se corrigen
// y la racha vuelve a como estaría sin ese movimiento.
function borrarMovimiento(id) {
  const m = movs.find((x) => x.id === id);
  if (!m || m.borrado || (m.tipo !== "dar" && m.tipo !== "quitar")) return;

  // Si se borra un "dar", la persona no puede quedarse con menos puntos de los que ya ha gastado o reservado
  if (m.tipo === "dar" && saldo(m.para) - m.puntos < reservados(m.para)) {
    return toast(`${nombreDe(m.para)} ya ha usado o reservado esos puntos.`);
  }

  const antes = estadoRacha(m.para).racha;
  const despues = estadoRacha(m.para, m.id).racha;
  const notaRacha = antes !== despues
    ? `La racha de ${nombreDe(m.para)} pasará de ${antes} a ${despues} día${despues === 1 ? "" : "s"}.`
    : "";

  if (!confirm(`¿Borrar este movimiento?\n\n${describirMov(m, false)}${notaRacha ? `\n\n${notaRacha}` : ""}`)) return;

  updateDoc(doc(db, "movimientos", id), {
    borrado: true, borradoPor: me.uid, borradoEn: serverTimestamp()
  }).then(() => {
    toast("Movimiento borrado 🗑️");
    const texto = `🗑️ ${nombreDe(me.uid)} ha borrado un movimiento: ${describirMov(m, true)}${notaRacha ? `\n🔥 ${notaRacha}` : ""}`;
    avisar(m.para, texto);
    avisar(me.uid, texto);
  }).catch(fallo);
}

/* ---------- Reacciones del historial ---------- */
// Reacciona quien NO hizo el movimiento (en bonus y sorpresas, quien no lo recibió)
const puedeReaccionar = (m) => !m.borrado && (m.de || m.para) !== me.uid;

function conReaccion(m, html) {
  if (!html) return "";
  const texto = m.reaccion
    ? `<div class="reaccion">${esc(nombreDe(m.reaccionDe))}: ${esc(m.reaccion)}</div>`
    : "";
  const boton = puedeReaccionar(m)
    ? `<button class="enlace btn-reaccion" data-accion="reaccionar" data-id="${m.id}">${m.reaccion ? "Cambiar reacción" : "😊 Reaccionar"}</button>`
    : "";
  return `<div class="mov">${html}${texto}${boton}</div>`;
}

function reaccionar(id) {
  const m = movs.find((x) => x.id === id);
  if (!m || !puedeReaccionar(m)) return;
  const entrada = prompt("Responde con un emoji o una frase corta (ej.: gracias 💗). Vacío = quitar.", m.reaccion || "");
  if (entrada === null) return;
  const reaccion = entrada.trim().slice(0, 60);
  if (reaccion === (m.reaccion || "")) return;

  updateDoc(doc(db, "movimientos", id), { reaccion, reaccionDe: me.uid }).then(() => {
    toast(reaccion ? "Reacción enviada 💬" : "Reacción quitada");
    const pid = parejaId();
    if (!reaccion || !pid) return;
    const sobre = m.motivo ? ` (${m.motivo})` : "";
    avisar(pid, `💬 ${nombreDe(me.uid)} ha reaccionado a un movimiento del historial${sobre}: ${reaccion}`);
  }).catch(fallo);
}

// Clics en las listas (canjear / borrar), delegados porque se redibujan
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-accion]");
  if (!btn) return;
  const id = btn.dataset.id;

  if (btn.dataset.accion === "borrar-mov") {
    borrarMovimiento(id);
  }

  if (btn.dataset.accion === "meta") {
    const metas = alternarMeta(misMetas(), id);
    if (!metas) return toast(`Solo puedes tener ${MAX_METAS} objetivos. Quita uno antes.`);
    setDoc(doc(db, "users", me.uid), { metas }, { merge: true }).catch(fallo);
  }

  if (btn.dataset.accion === "reaccionar") {
    reaccionar(id);
  }

  if (btn.dataset.accion === "aceptar-sug") {
    aceptarSugerencia(id);
  }

  if (btn.dataset.accion === "rechazar-sug") {
    rechazarSugerencia(id);
  }

  if (btn.dataset.accion === "usar-comodin") {
    usarComodin(id);
  }

  if (btn.dataset.accion === "canjear") {
    const r = recs.find((x) => x.id === id);
    if (!r) return;
    if (pendienteDe(r.id)) return toast("Ya tienes un canje pendiente de esta recompensa.");
    if (saldo(me.uid) - reservados(me.uid) < r.coste) {
      return toast("No tienes puntos suficientes (cuentan los que ya tienes reservados en canjes pendientes).");
    }
    if (!confirm(`¿Canjear "${r.nombre}" por ${r.coste} puntos?\n\nQuedará pendiente y los puntos se descontarán cuando ${nombreDe(r.creadaPor)} la marque como cumplida.`)) return;

    addDoc(collection(db, "canjes"), {
      recompensaId: r.id, nombre: r.nombre, coste: r.coste, metodo: "puntos", valeId: null,
      de: me.uid, para: r.creadaPor, estado: "pendiente", fecha: serverTimestamp()
    }).catch(fallo);
    toast("Canje pendiente ⏳");
    festejar();
    avisar(r.creadaPor, `🎁 ${nombreDe(me.uid)} ha canjeado **${r.nombre}** (${r.coste} puntos). Queda pendiente hasta que la marques como cumplida ⏳`);
  }

  if (btn.dataset.accion === "borrar") {
    const valesDe = vales.filter((v) => v.recompensaId === id).length;
    const aviso = valesDe
      ? `Hay ${valesDe} vale(s) de esta recompensa que seguirán siendo válidos. ¿Borrarla igualmente?`
      : "¿Borrar esta recompensa?";
    if (!confirm(aviso)) return;
    if (editandoId === id) salirDeEdicion();
    deleteDoc(doc(db, "recompensas", id)).catch(fallo);
  }

  if (btn.dataset.accion === "editar") {
    const r = recs.find((x) => x.id === id);
    if (!r) return;
    editandoId = id;
    $("#rec-nombre").value = r.nombre;
    $("#rec-coste").value = r.coste;
    $("#titulo-form-rec").textContent = "Editar recompensa";
    $("#btn-rec").textContent = "Guardar cambios";
    $("#btn-cancelar-rec").classList.remove("oculto");
    $("#form-rec").scrollIntoView({ behavior: "smooth", block: "center" });
    $("#rec-nombre").focus();
  }

  if (btn.dataset.accion === "dar-vale") {
    const r = recs.find((x) => x.id === id);
    const pid = parejaId();
    if (!r || !pid) return;
    const entrada = prompt(`¿Cuántos vales de "${r.nombre}" quieres dar a ${nombreDe(pid)}?`, "1");
    if (entrada === null) return;
    const n = parseInt(entrada, 10);
    if (!(n >= 1 && n <= 10)) return toast("Pon un número entre 1 y 10.");

    const batch = writeBatch(db);
    for (let i = 0; i < n; i++) {
      batch.set(doc(collection(db, "vales")), {
        recompensaId: r.id, nombre: r.nombre, de: me.uid, para: pid, fecha: serverTimestamp()
      });
    }
    batch.set(doc(collection(db, "movimientos")), {
      tipo: "vale", de: me.uid, para: pid, cantidad: n, motivo: r.nombre, fecha: serverTimestamp()
    });
    batch.commit().catch(fallo);

    const plural = n > 1 ? "s" : "";
    toast(`🎟️ ${n} vale${plural} para ${nombreDe(pid)}`);
    avisar(pid, `🎟️ ${nombreDe(me.uid)} te ha dado **${n} vale${plural}** de **${r.nombre}**`);
  }

  if (btn.dataset.accion === "usar-vale") {
    const v = vales.find((x) => x.id === id);
    if (!v) return;
    const nombre = recs.find((r) => r.id === v.recompensaId)?.nombre ?? v.nombre;
    if (pendienteDe(v.recompensaId)) return toast("Ya tienes un canje pendiente de esta recompensa.");
    if (!confirm(`¿Usar un vale de "${nombre}"?\n\nQuedará pendiente y el vale se gastará cuando ${nombreDe(v.de)} la marque como cumplida.`)) return;

    addDoc(collection(db, "canjes"), {
      recompensaId: v.recompensaId, nombre, coste: 0, metodo: "vale", valeId: v.id,
      de: me.uid, para: v.de, estado: "pendiente", fecha: serverTimestamp()
    }).catch(fallo);
    toast("Vale pendiente ⏳");
    festejar();
    avisar(v.de, `🎟️ ${nombreDe(me.uid)} ha usado un vale de **${nombre}**. Queda pendiente hasta que la marques como cumplida ⏳`);
  }

  // Quien ofrece la recompensa la marca como cumplida
  if (btn.dataset.accion === "cumplir") {
    const c = canjes.find((x) => x.id === id);
    if (!c || c.estado !== "pendiente" || c.para !== me.uid) return;
    if (c.metodo === "puntos" && saldo(c.de) < c.coste) {
      return toast(`${nombreDe(c.de)} ya no tiene puntos suficientes para esto.`);
    }
    if (!confirm(`¿Marcar "${c.nombre}" como cumplida?`)) return;

    resolverCanje(id, "cumplido").then((res) => {
      if (!res) return toast("Este canje ya no estaba pendiente.");
      toast("¡Marcada como cumplida! ✅");
      const coste = res.metodo === "vale" ? "se ha gastado el vale" : `−${res.coste} puntos`;
      avisar(res.de, `✅ ${nombreDe(me.uid)} ha cumplido **${res.nombre}** (${coste})`);
    }).catch(fallo);
  }

  // Solo quien canjeó puede cancelar (por si se canjeó por error)
  if (btn.dataset.accion === "cancelar-canje") {
    const c = canjes.find((x) => x.id === id);
    if (!c || c.estado !== "pendiente" || c.de !== me.uid) return;
    if (!confirm(`¿Cancelar el canje de "${c.nombre}"? No se descontará nada.`)) return;

    resolverCanje(id, "cancelado").then((res) => {
      if (!res) return toast("Este canje ya no estaba pendiente.");
      toast("Canje cancelado");
      const texto = `↩️ ${nombreDe(res.de)} ha cancelado el canje de **${res.nombre}**. No se ha descontado nada`;
      avisar(res.para, texto);
      avisar(res.de, texto);
    }).catch(fallo);
  }
});

/* ---------- Nombre ---------- */
$("#btn-nombre").addEventListener("click", () => {
  const actual = nombreDe(me.uid);
  const nuevo = prompt("¿Cómo quieres que te vea tu pareja?", actual);
  if (nuevo && nuevo.trim()) {
    setDoc(doc(db, "users", me.uid), { nombre: nuevo.trim().slice(0, 30) }, { merge: true }).catch(fallo);
  }
});

/* ---------- Avisos por Discord ---------- */
function enviarWebhook(url, texto) {
  const datos = new FormData();
  datos.append("payload_json", JSON.stringify({
    content: texto,
    username: "Good Puppy",
    allowed_mentions: { parse: [] }
  }));
  // no-cors: Discord no devuelve cabeceras CORS, pero el mensaje se entrega igualmente
  fetch(url, { method: "POST", body: datos, mode: "no-cors" }).catch(() => {});
}

function avisar(uidDestino, texto) {
  const url = users[uidDestino]?.webhook;
  if (url) enviarWebhook(url, texto);
}

$("#btn-webhook").addEventListener("click", () => {
  const actual = users[me.uid]?.webhook || "";
  const entrada = prompt(
    "Pega la URL del webhook de Discord donde quieres recibir los avisos (vacío = desactivar):",
    actual
  );
  if (entrada === null) return;
  const url = entrada.trim();
  if (url && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(url)) {
    return toast("Esa URL no parece un webhook de Discord.");
  }
  setDoc(doc(db, "users", me.uid), { webhook: url }, { merge: true })
    .then(() => {
      toast(url ? "Avisos activados 🔔" : "Avisos desactivados");
      if (url) enviarWebhook(url, "✅ Avisos de Good Puppy activados");
    })
    .catch(fallo);
});

/* ---------- Tema (claro / oscuro) ---------- */
const mediaOscuro = window.matchMedia("(prefers-color-scheme: dark)");
const nombresTema = { auto: "automático", claro: "claro", oscuro: "oscuro" };

function temaGuardado() {
  try { return localStorage.getItem("tema") || "auto"; } catch (e) { return "auto"; }
}

function aplicarTema() {
  const tema = temaGuardado();
  if (tema === "auto") delete document.documentElement.dataset.tema;
  else document.documentElement.dataset.tema = tema;

  const oscuro = tema === "oscuro" || (tema === "auto" && mediaOscuro.matches);
  document.querySelector('meta[name="theme-color"]').setAttribute("content", oscuro ? "#17121a" : "#e8476a");
  $("#btn-tema").textContent = `Tema: ${nombresTema[tema]}`;
}

$("#btn-tema").addEventListener("click", () => {
  const orden = ["auto", "claro", "oscuro"];
  const siguiente = orden[(orden.indexOf(temaGuardado()) + 1) % orden.length];
  try {
    if (siguiente === "auto") localStorage.removeItem("tema");
    else localStorage.setItem("tema", siguiente);
  } catch (e) {}
  aplicarTema();
});

mediaOscuro.addEventListener("change", aplicarTema);
aplicarTema();
iniciarFiltros(render);

/* ---------- Dibujado ---------- */
function renderRachas(pid) {
  const ids = pid ? [me.uid, pid] : [me.uid];
  const hoy = diaDe(Date.now());
  let tarjetas = "";
  let filas = "";

  for (const uid of ids) {
    const e = estadoRacha(uid);
    const porcentaje = porcentajeBonus(e.racha);
    const mio = uid === me.uid;
    const hoyDar = e.dias[hoy]?.dar ?? 0;
    const previsto = Math.round((hoyDar * porcentaje) / 100);

    const siguiente = porcentaje >= 50
      ? "Bonus máximo alcanzado"
      : `Faltan ${10 - (e.racha % 10)} días para el ${porcentaje + 10}%`;
    const hoyTexto = e.ultimo === hoy ? "Hoy ya cuenta ✅" : "Hoy aún no ha recibido puntos";
    const bonusHoy = previsto > 0 ? ` · Bonus de hoy: +${previsto} (se suma al acabar el día)` : "";

    tarjetas += `
    <div class="saldo ${mio ? "mio" : ""}">
      <div class="nombre">${mio ? "Tú · " : ""}${esc(nombreDe(uid))}</div>
      <div class="numero">${e.racha}</div>
      <div class="unidad">${e.racha === 1 ? "día" : "días"} de racha 🔥</div>
    </div>`;

    filas += `
    <div class="item">
      <div class="icono">${e.racha > 0 ? "🔥" : "💤"}</div>
      <div class="texto">
        <div class="titulo">${mio ? "Tu bonus" : `Bonus de ${esc(nombreDe(uid))}`}</div>
        <div class="detalle">${hoyTexto} · ${siguiente}${bonusHoy}</div>
      </div>
      <div class="coste">${porcentaje}%</div>
    </div>`;
  }

  $("#rachas-saldos").innerHTML = tarjetas;
  $("#rachas-saldos").style.gridTemplateColumns = pid ? "1fr 1fr" : "1fr";
  $("#lista-rachas").innerHTML = filas;
}

// Las pendientes primero y, dentro de cada grupo, las más recientes arriba
function renderSugerencias(pid) {
  const ordenar = (lista) => lista.sort((a, b) =>
    (b.estado === "pendiente") - (a.estado === "pendiente") || b.ms - a.ms);
  const iconos = { pendiente: "⏳", aceptada: "✅", rechazada: "❌" };

  const fila = (s, recibida) => {
    const porResponder = recibida && s.estado === "pendiente";
    const coste = s.estado === "aceptada" ? s.costeFinal : s.coste;
    let estado;
    if (s.estado === "aceptada") estado = "Aceptada";
    else if (s.estado === "rechazada") estado = "Rechazada";
    else estado = recibida ? "Esperando tu respuesta" : `Esperando a ${esc(nombreDe(s.para))}`;
    const motivo = s.estado === "rechazada" && s.motivoRechazo
      ? `<div class="detalle">Motivo: ${esc(s.motivoRechazo)}</div>`
      : "";
    const botones = porResponder
      ? `<div class="botones">
          <button class="boton chico" data-accion="aceptar-sug" data-id="${s.id}">Aceptar</button>
          <button class="boton chico peligro" data-accion="rechazar-sug" data-id="${s.id}">Rechazar</button>
        </div>`
      : "";
    return `
      <div class="item col">
        <div class="fila">
          <div class="icono">${iconos[s.estado] || "💡"}</div>
          <div class="texto">
            <div class="titulo">${esc(s.nombre)}</div>
            <div class="detalle">${estado} · ${fechaCorta(s.ms)}</div>
            ${motivo}
          </div>
          <div class="coste">${esc(coste)}</div>
        </div>
        ${botones}
      </div>`;
  };

  const recibidas = ordenar(sugerencias.filter((s) => s.para === me.uid));
  const enviadas = ordenar(sugerencias.filter((s) => s.de === me.uid));

  $("#titulo-sug-recibidas").textContent = `Te ha sugerido ${pid ? nombreDe(pid) : "tu pareja"}`;
  $("#lista-sug-recibidas").innerHTML = recibidas.length
    ? recibidas.map((s) => fila(s, true)).join("")
    : `<div class="vacio">Todavía no te han sugerido nada.</div>`;
  $("#lista-sug-enviadas").innerHTML = enviadas.length
    ? enviadas.map((s) => fila(s, false)).join("")
    : `<div class="vacio">Aún no has sugerido ninguna.</div>`;
}

function render() {
  if (!me) return;
  const pid = parejaId();
  const nombrePareja = pid ? nombreDe(pid) : "tu pareja";

  // Inicio
  let saldosHtml = `
    <div class="saldo mio">
      <div class="nombre">Tú · ${esc(nombreDe(me.uid))}</div>
      <div class="numero">${saldo(me.uid)}</div>
      <div class="unidad">puntos</div>
    </div>`;
  if (pid) {
    saldosHtml += `
    <div class="saldo">
      <div class="nombre">${esc(nombrePareja)}</div>
      <div class="numero">${saldo(pid)}</div>
      <div class="unidad">puntos</div>
    </div>`;
  }
  $("#saldos").innerHTML = saldosHtml;
  $("#saldos").style.gridTemplateColumns = pid ? "1fr 1fr" : "1fr";
  $("#aviso-pareja").classList.toggle("oculto", !!pid);
  $("#titulo-dar").textContent = `${modo === "dar" ? "Dar puntos a" : "Quitar puntos a"} ${nombrePareja}`;
  $("#btn-dar").textContent = modo === "dar" ? "Dar puntos" : "Quitar puntos";
  $("#btn-dar").disabled = !pid;

  // Rachas
  renderRachas(pid);

  // Sugerencias
  renderSugerencias(pid);

  // Apuestas
  renderApuestas();

  // Canjes pendientes en los que participo (los míos para cancelar, los que me piden para cumplir)
  const misPendientes = pendientes()
    .filter((c) => c.de === me.uid || c.para === me.uid)
    .sort((a, b) => a.ms - b.ms);
  const filasPend = misPendientes.map((c) => {
    const mio = c.de === me.uid;
    const que = c.metodo === "vale" ? "con vale" : `${c.coste} puntos`;
    const quien = mio
      ? `Esperando a que ${esc(nombreDe(c.para))} la cumpla`
      : `Canjeada por ${esc(nombreDe(c.de))}`;
    const boton = mio
      ? `<button class="boton chico peligro" data-accion="cancelar-canje" data-id="${c.id}">Cancelar</button>`
      : `<button class="boton chico" data-accion="cumplir" data-id="${c.id}">Cumplida ✅</button>`;
    return `
      <div class="item">
        <div class="icono">⏳</div>
        <div class="texto">
          <div class="titulo">${esc(c.nombre)}</div>
          <div class="detalle">${quien} · ${que} · ${fechaCorta(c.ms)}</div>
        </div>
        ${boton}
      </div>`;
  });
  $("#seccion-pendientes").classList.toggle("oculto", filasPend.length === 0);
  $("#lista-pendientes").innerHTML = filasPend.join("");

  // Vales que tengo (agrupados por recompensa)
  const grupos = {};
  for (const v of vales.filter((x) => x.para === me.uid && !x.comodin)) {
    (grupos[v.recompensaId] = grupos[v.recompensaId] || []).push(v);
  }
  const filasVales = Object.entries(grupos).map(([recId, lista]) => {
    const nombre = recs.find((r) => r.id === recId)?.nombre ?? lista[0].nombre;
    const enCurso = !!pendienteDe(recId);
    return `
      <div class="item">
        <div class="icono">🎟️</div>
        <div class="texto">
          <div class="titulo">${esc(nombre)}</div>
          <div class="detalle">Gratis · de ${esc(nombreDe(lista[0].de))}</div>
        </div>
        <div class="coste">×${lista.length}</div>
        <button class="boton chico" data-accion="usar-vale" data-id="${lista[0].id}" ${enCurso ? "disabled" : ""}>${enCurso ? "Pendiente" : "Usar"}</button>
      </div>`;
  });
  // Vales sorpresa (sirven para cualquier recompensa)
  for (const v of vales.filter((x) => x.para === me.uid && x.comodin)) {
    const enCurso = valeEnUso(v.id);
    filasVales.unshift(`
      <div class="item">
        <div class="icono">🎉</div>
        <div class="texto">
          <div class="titulo">${esc(v.nombre)}</div>
          <div class="detalle">Gratis · cualquier recompensa</div>
        </div>
        <button class="boton chico" data-accion="usar-comodin" data-id="${v.id}" ${enCurso ? "disabled" : ""}>${enCurso ? "Pendiente" : "Usar"}</button>
      </div>`);
  }
  $("#seccion-vales").classList.toggle("oculto", filasVales.length === 0);
  $("#lista-vales").innerHTML = filasVales.join("");

  // Recompensas para canjear (las que mi pareja ha creado para mí)
  const misPuntos = saldo(me.uid) - reservados(me.uid);
  const metas = misMetas();
  renderMetas({ metas, recs, puntos: misPuntos, pendienteDe });
  const paraMi = recs.filter((r) => r.paraUid === me.uid).sort((a, b) => a.coste - b.coste);
  $("#lista-canje").innerHTML = paraMi.length
    ? paraMi.map((r) => {
        const enCurso = !!pendienteDe(r.id);
        return `
      <div class="item">
        <div class="icono">🎁</div>
        <div class="texto">
          <div class="titulo">${esc(r.nombre)}</div>
          <div class="detalle">Por ${esc(nombreDe(r.creadaPor))}</div>
          ${botonMeta(r.id, metas)}
        </div>
        <div class="coste">${r.coste}</div>
        <button class="boton chico" data-accion="canjear" data-id="${r.id}" ${enCurso || misPuntos < r.coste ? "disabled" : ""}>${enCurso ? "Pendiente" : "Canjear"}</button>
      </div>`;
      }).join("")
    : `<div class="vacio">Todavía no hay recompensas para ti.</div>`;

  // Recompensas que yo ofrezco
  $("#titulo-ofrecidas").textContent = `Las que ofreces a ${nombrePareja}`;
  const ofrecidas = recs.filter((r) => r.creadaPor === me.uid).sort((a, b) => a.coste - b.coste);
  $("#lista-ofrecidas").innerHTML = ofrecidas.length
    ? ofrecidas.map((r) => `
      <div class="item col">
        <div class="fila">
          <div class="texto">
            <div class="titulo">${esc(r.nombre)}</div>
          </div>
          <div class="coste">${r.coste}</div>
        </div>
        <div class="botones">
          <button class="boton chico" data-accion="dar-vale" data-id="${r.id}">🎟️ Dar vale</button>
          <button class="boton chico neutro" data-accion="editar" data-id="${r.id}">Editar</button>
          <button class="boton chico peligro" data-accion="borrar" data-id="${r.id}">Borrar</button>
        </div>
      </div>`).join("")
    : `<div class="vacio">Aún no has creado ninguna.</div>`;

  // Historial (los movimientos borrados se quedan, tachados y con quién los borró)
  const orden = filtrar(movs, me.uid, nombrePareja).sort((a, b) => b.ms - a.ms);
  $("#lista-hist").innerHTML = orden.length
    ? orden.map((m) => conReaccion(m, (() => {
        if (m.tipo === "dar" || m.tipo === "quitar") {
          const dar = m.tipo === "dar";
          const motivo = m.motivo ? ` · ${esc(m.motivo)}` : "";
          const borrado = !!m.borrado;
          const nota = borrado ? ` · 🗑️ Borrado por ${esc(nombreDe(m.borradoPor))}` : "";
          return `
          <div class="item"${borrado ? ' style="opacity:.55"' : ""}>
            <div class="icono">${dar ? "💗" : "💔"}</div>
            <div class="texto">
              <div class="titulo">${esc(nombreDe(m.de))} → ${esc(nombreDe(m.para))}</div>
              <div class="detalle">${fechaCorta(m.ms)}${motivo}${nota}</div>
            </div>
            <div class="cantidad ${dar ? "mas" : "menos"}"${borrado ? ' style="text-decoration:line-through"' : ""}>${dar ? "+" : "−"}${m.puntos}</div>
            ${borrado ? "" : `<button class="boton chico peligro" data-accion="borrar-mov" data-id="${m.id}">Borrar</button>`}
          </div>`;
        }
        if (m.tipo === "apuesta") {
          return `
          <div class="item">
            <div class="icono">🎲</div>
            <div class="texto">
              <div class="titulo">${m.empate ? "Empate" : `${esc(nombreDe(m.para))} ganó a ${esc(nombreDe(m.de))}`}</div>
              <div class="detalle">${fechaCorta(m.ms)} · Apuesta: ${esc(m.motivo)}</div>
            </div>
            <div class="cantidad mas">${m.empate ? "=" : `+${m.puntos}`}</div>
          </div>`;
        }
        if (m.tipo === "bonus") {
          if (!m.puntos || m.borrado) return ""; // bonus que se quedó en 0 tras corregir un movimiento
          return `
          <div class="item">
            <div class="icono">🔥</div>
            <div class="texto">
              <div class="titulo">Bonus de racha · ${esc(nombreDe(m.para))}</div>
              <div class="detalle">${fechaCorta(m.ms)} · ${esc(m.porcentaje)}% de los puntos del ${esc(m.dia)} (racha de ${esc(m.racha)} días)</div>
            </div>
            <div class="cantidad mas">+${m.puntos}</div>
          </div>`;
        }
        if (m.tipo === "sorpresa") {
          return `
          <div class="item">
            <div class="icono">🎉</div>
            <div class="texto">
              <div class="titulo">${esc(m.motivo)} · ${esc(nombreDe(m.para))}</div>
              <div class="detalle">${fechaCorta(m.ms)} · Vale sorpresa</div>
            </div>
            <div class="cantidad mas">×1</div>
          </div>`;
        }
        if (m.tipo === "vale") {
          return `
          <div class="item">
            <div class="icono">🎟️</div>
            <div class="texto">
              <div class="titulo">${esc(nombreDe(m.de))} → ${esc(nombreDe(m.para))}</div>
              <div class="detalle">${fechaCorta(m.ms)} · Vale de «${esc(m.motivo)}»</div>
            </div>
            <div class="cantidad mas">×${m.cantidad || 1}</div>
          </div>`;
        }
        if (m.tipo === "vale_canje") {
          return `
          <div class="item">
            <div class="icono">🎟️</div>
            <div class="texto">
              <div class="titulo">${esc(nombreDe(m.de))} usó un vale de «${esc(m.motivo)}»</div>
              <div class="detalle">${fechaCorta(m.ms)}</div>
            </div>
            <div class="cantidad">gratis</div>
          </div>`;
        }
        return `
        <div class="item">
          <div class="icono">🎁</div>
          <div class="texto">
            <div class="titulo">${esc(nombreDe(m.de))} canjeó «${esc(m.motivo)}»</div>
            <div class="detalle">${fechaCorta(m.ms)}</div>
          </div>
          <div class="cantidad menos">−${m.puntos}</div>
        </div>`;
      })())).join("")
    : `<div class="vacio">${movs.length ? "Ningún movimiento coincide con los filtros." : "Aquí aparecerá todo lo que hagáis."}</div>`;
}

/* ---------- Service worker (PWA) ---------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}