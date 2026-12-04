const DIA = 24 * 60 * 60 * 1000;

const select = (id, nombre, opciones) => `
  <select id="${id}" aria-label="${nombre}">
    ${opciones.map(([valor, texto]) => `<option value="${valor}">${texto}</option>`).join("")}
  </select>`;

document.querySelector("#lista-hist").insertAdjacentHTML("beforebegin", `
  <div id="filtros" class="tarjeta filtros">
    ${select("filtro-persona", "Persona", [
      ["", "Los dos"], ["yo", "Hechos por mí"], ["pareja", "Hechos por mi pareja"]
    ])}
    ${select("filtro-tipo", "Tipo de movimiento", [
      ["", "Todos los tipos"], ["canje", "Canje de puntos"], ["vale_canje", "Canje de vales"],
      ["dar", "Puntos dados"], ["quitar", "Puntos quitados"], ["vale", "Vales dados"]
    ])}
    ${select("filtro-fecha", "Fecha", [
      ["", "Cualquier fecha"], ["3", "Últimos 3 días"], ["7", "Última semana"], ["30", "Último mes"],
      ["90", "Últimos 3 meses"], ["180", "Últimos 6 meses"], ["365", "Último año"]
    ])}
    <button type="button" class="enlace" id="filtro-limpiar">Quitar filtros</button>
  </div>`);

const valor = (id) => document.getElementById(id).value;

export function iniciarFiltros(redibujar) {
  document.getElementById("filtros").addEventListener("change", redibujar);
  document.getElementById("filtro-limpiar").addEventListener("click", () => {
    document.querySelectorAll("#filtros select").forEach((s) => (s.value = ""));
    redibujar();
  });
}

export function filtrar(movs, miUid, nombrePareja) {
  document.querySelector('#filtro-persona option[value="pareja"]').textContent = `Hechos por ${nombrePareja}`;

  const persona = valor("filtro-persona");
  const tipo = valor("filtro-tipo");
  const dias = Number(valor("filtro-fecha"));
  const desde = dias ? Date.now() - dias * DIA : 0;

  return movs.filter((m) => {
    // Los bonus a 0 (o borrados) no se muestran en el historial
    if (m.tipo === "bonus" && (!m.puntos || m.borrado)) return false;
    if (tipo && m.tipo !== tipo) return false;
    if (m.ms < desde) return false;
    if (!persona || m.tipo === "apuesta") return true; // en las apuestas participáis los dos
    // Bonus y sorpresas no tienen "de": cuentan para quien los recibe
    const esMio = (m.de || m.para) === miUid;
    return persona === "yo" ? esMio : !esMio;
  });
}