// >>> MÁXIMO DE RECOMPENSAS OBJETIVO: para cambiarlo, edita este número <<<
export const MAX_METAS = 3;
// export const MAX_METAS = 1;        // solo una (comenta la línea de arriba)
// export const MAX_METAS = 5;        // cinco (comenta la línea de arriba)
// export const MAX_METAS = Infinity; // sin límite (comenta la línea de arriba)

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

document.querySelector("#form-dar").insertAdjacentHTML("beforebegin", `<div id="zona-metas"></div>`);

// Quita las metas de recompensas que ya no existen
export const metasValidas = (metas, recs, uid) =>
  (metas || []).filter((id) => recs.some((r) => r.id === id && r.paraUid === uid));

export const botonMeta = (id, metas) =>
  `<button type="button" class="enlace btn-meta" data-accion="meta" data-id="${id}">${
    metas.includes(id) ? "🎯 Quitar objetivo" : "🎯 Marcar como objetivo"
  }</button>`;

// Devuelve la lista nueva, o null si ya se ha llegado al máximo
export function alternarMeta(metas, id) {
  if (metas.includes(id)) return metas.filter((x) => x !== id);
  return metas.length < MAX_METAS ? [...metas, id] : null;
}

// puntos = saldo disponible (sin los reservados)
export function renderMetas({ metas, recs, puntos, pendienteDe }) {
  const filas = metas.slice(0, MAX_METAS).map((id) => {
    const r = recs.find((x) => x.id === id);
    const pendiente = !!pendienteDe(id);
    const lista = !pendiente && puntos >= r.coste;
    const llevas = pendiente || lista ? r.coste : Math.max(0, puntos);
    const texto = pendiente
      ? "Canje pendiente ⏳"
      : lista
        ? "¡Ya la puedes canjear! 🎉"
        : `Llevas ${llevas} de ${r.coste} · te faltan ${r.coste - llevas}`;

    return `
      <div class="meta">
        <div class="titulo">${esc(r.nombre)}</div>
        <div class="progreso"><div style="width:${(llevas / r.coste) * 100}%"></div></div>
        <div class="detalle">${texto}</div>
        ${lista ? `<button type="button" class="boton chico" data-accion="canjear" data-id="${id}">Canjear</button>` : ""}
      </div>`;
  });

  document.querySelector("#zona-metas").innerHTML = filas.length
    ? `<div class="tarjeta"><h2>Mis objetivos 🎯</h2>${filas.join("")}</div>`
    : "";
}