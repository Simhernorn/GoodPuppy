import {
  collection, doc, addDoc, runTransaction, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (sel) => document.querySelector(sel);
let apuestas = [];
let ctx = null;

// Puntos bloqueados en apuestas aceptadas
export const enApuestas = (uid) => apuestas
  .filter((a) => a.estado === "aceptada" && (a.de === uid || a.para === uid))
  .reduce((t, a) => t + a.puntos, 0);

const libre = (uid) => ctx.saldo(uid) - ctx.reservados(uid);

function haySaldo(puntos, a, b) {
  const falta = [a, b].find((uid) => libre(uid) < puntos);
  if (falta) ctx.toast(`${ctx.nombreDe(falta)} no tiene ${puntos} puntos disponibles.`);
  return !falta;
}

export function escucharApuestas(contexto) {
  ctx = contexto;
  apuestas = [];
  return onSnapshot(collection(ctx.db, "apuestas"), (s) => {
    apuestas = s.docs.map((d) => {
      const data = d.data({ serverTimestamps: "estimate" });
      return { id: d.id, ...data, ms: data.fecha?.toMillis?.() ?? Date.now() };
    });
    ctx.render();
  }, ctx.fallo);
}

// Cambia una apuesta en una transacción, solo si sigue en el estado esperado
function cambiar(id, estado, calcular) {
  const ref = doc(ctx.db, "apuestas", id);
  return runTransaction(ctx.db, async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists() || s.data().estado !== estado) return null;
    const a = s.data();
    const cambios = calcular(a);
    if (!cambios) return null;
    tx.update(ref, cambios);

    // Al terminar se transfieren los puntos y se apunta en el historial
    if (cambios.estado === "terminada") {
      const empate = cambios.ganador === "nadie";
      const ganador = empate ? a.para : cambios.ganador;
      tx.set(doc(ctx.db, "movimientos", `apuesta_${id}`), {
        tipo: "apuesta", empate, de: ganador === a.de ? a.para : a.de, para: ganador,
        puntos: empate ? 0 : a.puntos, motivo: a.titulo, fecha: serverTimestamp()
      });
    }
    return a;
  });
}

const resultado = (ganador) => (ganador === "nadie" ? "empate (nadie paga)" : `gana ${ctx.nombreDe(ganador)}`);

function terminar(a, ganador) {
  const perdedor = ganador === a.de ? a.para : a.de;
  if (ganador !== "nadie" && ctx.saldo(perdedor) < a.puntos) {
    return ctx.toast(`${ctx.nombreDe(perdedor)} no tiene puntos suficientes.`);
  }
  cambiar(a.id, "aceptada", () => ({ estado: "terminada", ganador, propuesta: null, resuelta: serverTimestamp() }))
    .then((res) => {
      if (!res) return ctx.toast("Esta apuesta ya estaba cerrada.");
      ctx.toast("Apuesta cerrada 🎲");
      ctx.avisar(ctx.pid(), `🎲 Apuesta **${a.titulo}** cerrada: ${resultado(ganador)}`);
    }).catch(ctx.fallo);
}

function proponerResultado(a, ganador) {
  cambiar(a.id, "aceptada", () => ({ propuesta: { ganador, por: ctx.me() } }))
    .then((res) => {
      if (!res) return;
      ctx.toast("Falta que lo confirme 🕐");
      ctx.avisar(ctx.pid(), `🎲 ${ctx.nombreDe(ctx.me())} dice que en **${a.titulo}** ${resultado(ganador)}. Confírmalo en Apuestas`);
    }).catch(ctx.fallo);
}

$("#form-apuesta").addEventListener("submit", (e) => {
  e.preventDefault();
  const pid = ctx.pid();
  if (!pid) return ctx.toast("Tu pareja todavía no ha entrado en la app.");
  const titulo = $("#apuesta-titulo").value.trim().slice(0, 80);
  const puntos = Number($("#apuesta-puntos").value);
  if (!titulo || !Number.isInteger(puntos) || puntos < 1 || puntos > 10000) return ctx.toast("Revisa el título y los puntos.");
  if (!haySaldo(puntos, ctx.me(), pid)) return;

  addDoc(collection(ctx.db, "apuestas"), {
    titulo, puntos, de: ctx.me(), para: pid, estado: "pendiente", fecha: serverTimestamp()
  }).catch(ctx.fallo);
  e.target.reset();
  ctx.toast("Apuesta propuesta 🎲");
  ctx.avisar(pid, `🎲 ${ctx.nombreDe(ctx.me())} te propone apostar **${puntos}** puntos: **${titulo}**`);
});

$("#lista-apuestas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-apuesta]");
  const a = b && apuestas.find((x) => x.id === b.dataset.id);
  if (!a) return;
  const yo = ctx.me();
  const otro = a.de === yo ? a.para : a.de;
  const accion = b.dataset.apuesta;

  if (accion === "aceptar" || accion === "rechazar") {
    if (accion === "aceptar" && !haySaldo(a.puntos, a.de, a.para)) return;
    if (!confirm(`¿${accion === "aceptar" ? "Aceptar" : "Rechazar"} "${a.titulo}" (${a.puntos} puntos)?`)) return;
    const estado = accion === "aceptar" ? "aceptada" : "rechazada";
    cambiar(a.id, "pendiente", () => ({ estado, resuelta: serverTimestamp() })).then((res) => {
      if (!res) return ctx.toast("Ya no estaba pendiente.");
      ctx.avisar(a.de, `🎲 ${ctx.nombreDe(yo)} ha ${accion === "aceptar" ? "aceptado" : "rechazado"} la apuesta **${a.titulo}**`);
    }).catch(ctx.fallo);
  }
  if (accion === "cancelar" && confirm(`¿Retirar la apuesta "${a.titulo}"?`)) {
    cambiar(a.id, "pendiente", () => ({ estado: "cancelada" })).catch(ctx.fallo);
  }
  // Admitir que has perdido se aplica al momento; ganar o empatar necesita confirmación
  if (accion === "perdi" && confirm(`¿Confirmas que ha ganado ${ctx.nombreDe(otro)}? Perderás ${a.puntos} puntos.`)) terminar(a, otro);
  if (accion === "gane") proponerResultado(a, yo);
  if (accion === "empate") proponerResultado(a, "nadie");
  if (accion === "confirmar" && a.propuesta && confirm(`¿Confirmar que ${resultado(a.propuesta.ganador)}?`)) terminar(a, a.propuesta.ganador);
  if (accion === "disputar") cambiar(a.id, "aceptada", () => ({ propuesta: null })).catch(ctx.fallo);
});

export function renderApuestas() {
  if (!ctx || !ctx.me()) return;
  const yo = ctx.me();
  const boton = (a, accion, texto, clase = "") =>
    `<button class="boton chico ${clase}" data-apuesta="${accion}" data-id="${a.id}">${texto}</button>`;

  const fila = (a) => {
    let detalle = "";
    let botones = "";
    if (a.estado === "pendiente") {
      detalle = a.de === yo ? "Esperando respuesta" : `Te la propone ${ctx.esc(ctx.nombreDe(a.de))}`;
      botones = a.de === yo
        ? boton(a, "cancelar", "Retirar", "peligro")
        : boton(a, "aceptar", "Aceptar") + boton(a, "rechazar", "Rechazar", "peligro");
    } else if (a.estado === "aceptada" && a.propuesta) {
      detalle = `Propuesta: ${ctx.esc(resultado(a.propuesta.ganador))}`;
      botones = a.propuesta.por === yo
        ? boton(a, "disputar", "Retirar propuesta", "neutro")
        : boton(a, "confirmar", "Confirmar") + boton(a, "disputar", "No estoy de acuerdo", "peligro");
    } else if (a.estado === "aceptada") {
      detalle = "En juego";
      botones = boton(a, "gane", "He ganado") + boton(a, "perdi", "He perdido", "neutro") + boton(a, "empate", "Empate", "neutro");
    } else {
      detalle = a.estado === "terminada" ? ctx.esc(resultado(a.ganador)) : a.estado === "rechazada" ? "Rechazada" : "Retirada";
    }
    return `
      <div class="item col">
        <div class="fila">
          <div class="icono">🎲</div>
          <div class="texto">
            <div class="titulo">${ctx.esc(a.titulo)}</div>
            <div class="detalle">${detalle} · ${ctx.fechaCorta(a.ms)}</div>
          </div>
          <div class="coste">${ctx.esc(a.puntos)}</div>
        </div>
        ${botones ? `<div class="botones">${botones}</div>` : ""}
      </div>`;
  };

  const ordenadas = [...apuestas].sort((a, b) => b.ms - a.ms);
  const abiertas = ordenadas.filter((a) => a.estado === "pendiente" || a.estado === "aceptada");
  const cerradas = ordenadas.filter((a) => !abiertas.includes(a)).slice(0, 10);

  $("#lista-apuestas").innerHTML =
    (abiertas.length ? abiertas.map(fila).join("") : `<div class="vacio">No hay apuestas abiertas.</div>`) +
    (cerradas.length ? `<h2 class="subtitulo">Cerradas</h2>${cerradas.map(fila).join("")}` : "");
}