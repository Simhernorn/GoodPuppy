// Definición de los logros y comprobación de sus condiciones.
// No usa Firebase: recibe los datos ya cargados y devuelve qué logros se cumplen.

const ZONA = "Europe/Madrid";
const MIN = 60 * 1000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

export const LOGROS_POR_VALE = 3;

/* ---------- Logros sin nivel ---------- */
// desc: texto que se enseña como pista. como: condición exacta.
const L = (id, icono, nombre, desc, como, oculto = false) => ({ id, icono, nombre, desc, como, oculto });
const S = (id, icono, nombre, desc, como) => L(id, icono, nombre, desc, como, true);

export const SIMPLES = [
  L("caprichoso", "🤑", "Caprichoso", "Hacer 3 canjes en un solo día.", "Realizar 3 canjes en un solo día (cuentan cuando se cumplen)."),
  L("ahorrador", "🐷", "Ahorrador", "Llegar a 100 puntos de saldo sin haber gastado ninguno.", "Llegar a 100 puntos de saldo sin haber gastado ninguno."),
  L("a_cero", "💸", "A cero", "Gastar mucho saldo de una vez.", "Gastar 10000 puntos de saldo en menos de una hora."),
  L("coleccionista_vales", "🎟️", "Coleccionista", "Tener 5 vales guardados a la vez.", "Tener 5 vales guardados a la vez."),
  L("vale_por_todo", "✨", "Vale por todo", "Usar tu primer vale.", "Usar tu primer vale (cuenta cuando se cumple)."),
  L("mano_abierta", "🎉", "Mano abierta", "Dar 50 puntos en un solo día.", "Dar 50 puntos en un solo día."),
  L("madrugador", "🌅", "Madrugador", "Recibir puntos antes de las 8:00.", "Recibir puntos entre las 5:00 y las 7:59."),
  L("noctambulo", "🌙", "Noctámbulo", "Recibir puntos después de medianoche.", "Recibir puntos entre las 0:00 y las 4:59."),
  S("travieso", "😈", "Travieso", "Que te quiten puntos por primera vez.", "Que te quiten puntos por primera vez."),
  S("perdonado", "🙏", "Perdonado", "Recibir puntos justo después de que te hayan quitado.", "Recibir puntos menos de una hora después de que te hayan quitado."),
  L("aniversario", "🎂", "Aniversario", "Cumplir un mes usando la app.", "Cumplir un mes usando la app."),
  S("premio_gordo", "🎰", "Premio gordo", "La suerte te sonríe.", "Tener exactamente 777 puntos de saldo."),
  S("ultimo_hueso", "🕳️", "Hasta el último hueso", "No ha sobrado ni uno.", "Cumplir un canje que deje tu saldo exactamente en 0."),
  S("boomerang", "🪃", "Boomerang", "Todo lo que va, vuelve.", "Dar la misma cantidad que acabas de recibir, en menos de 10 minutos."),
  S("telepatia", "🔮", "Telepatía", "Habéis pensado lo mismo.", "Daros puntos mutuamente con menos de 5 minutos de diferencia."),
  S("poeta", "📜", "Poeta", "Eso no era un motivo, era una carta.", "Dar puntos con un motivo de más de 100 caracteres."),
  S("expres", "⚡", "Entrega exprés", "Tus deseos son órdenes.", "Cumplir un canje en menos de 10 minutos."),
  S("paciencia", "🐢", "Paciencia perruna", "Sentado... sigue sentado...", "Que un canje tuyo tarde más de 7 días en cumplirse."),
  S("dedo_tonto", "🙈", "Dedo tonto", "Yo no he sido.", "Cancelar un canje menos de un minuto después de pedirlo."),
  S("bien_aprovechado", "💎", "Bien aprovechado", "Si es gratis, que sea la cara.", "Usar un vale sorpresa en la recompensa más cara disponible."),
  S("fenix", "🐦‍🔥", "Ave fénix", "De las cenizas al sofá.", "Llegar a 7 días de racha después de haberla perdido."),
  S("falsa_alarma", "😅", "Falsa alarma", "Aquí no ha pasado nada.", "Que se borre un movimiento que te había quitado puntos."),
  S("regateo", "🤝", "Regateo", "Trato hecho... más o menos.", "Que acepten una sugerencia tuya cambiando el coste."),
  S("ojitos", "🥺", "Ojitos de cachorro", "A la tercera va la vencida.", "Que te acepten una sugerencia después de dos rechazos seguidos."),
  S("mejor_regalo", "🎂", "El mejor regalo", "Hoy mandas tú.", "Recibir puntos el día de tu cumpleaños."),
  S("flechazo", "💘", "Flechazo", "Qué oportuno.", "Dar puntos el 14 de febrero.")
];

/* ---------- Logros con nivel ---------- */
// niveles: [icono, nombre, meta]. El id de cada nivel es "<categoria>_<número de nivel>".
export const CON_NIVEL = [
  { id: "recibidos", titulo: "Puntos recibidos", unidad: "puntos", niveles: [
    ["🐶", "Cachorro", 1], ["🦴", "Correa corta", 1000], ["🏅", "La patita", 10000],
    ["👑", "Ladra para mi", 50000], ["🌟", "Buen perrito", 100000]] },
  { id: "canjes", titulo: "Canjes de puntos", unidad: "canjes", niveles: [
    ["🎁", "Primer premio", 1], ["🛍️", "Cliente habitual", 10], ["🏆", "Coleccionista", 50],
    ["🥇", "Comprador compulsivo", 100]] },
  { id: "racha", titulo: "Rachas", unidad: "días de racha", niveles: [
    ["🔥", "Constante", 3], ["📅", "Semana perfecta", 7], ["🏆", "Mes de oro", 30],
    ["🏅", "Un año!?", 365], ["🥇", "Suficiente... ya vale...", 1826]] },
  { id: "dados", titulo: "Generosidad", unidad: "puntos dados", niveles: [
    ["💗", "Corazón de oro", 100], ["💖", "Mimador", 1000], ["💝", "Generoso", 10000],
    ["💞", "Amor eterno", 100000]] },
  { id: "vales", titulo: "Vales dados", unidad: "vales dados", niveles: [
    ["💝", "Vale-roso", 10], ["💞", "Vale-dor", 100], ["💕", "Vale-riana", 1000],
    ["💌", "Vale-ntín", 10000]] }
];

// Datos (icono, nombre...) de cualquier logro a partir de su id
export function infoLogro(id) {
  const simple = SIMPLES.find((l) => l.id === id);
  if (simple) return simple;
  for (const c of CON_NIVEL) {
    const i = c.niveles.findIndex((_, n) => `${c.id}_${n + 1}` === id);
    if (i >= 0) {
      const [icono, nombre, meta] = c.niveles[i];
      return { id, icono, nombre, desc: `${c.titulo} · nivel ${i + 1} (${meta} ${c.unidad})`, oculto: false };
    }
  }
  return null;
}

/* ---------- Fechas ---------- */
const diaDe = (ms) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: ZONA }); // AAAA-MM-DD
const horaDe = (ms) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONA, hour: "2-digit", hourCycle: "h23" }).format(ms));

// Un mes después. Si el mes siguiente no tiene ese día (31 de enero), se usa su último día.
function unMesDespues(ms) {
  const f = new Date(ms);
  const dia = f.getDate();
  f.setDate(1);
  f.setMonth(f.getMonth() + 1);
  f.setDate(Math.min(dia, new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate()));
  return f.getTime();
}

const sumaPorDia = (lista, valor) => {
  const dias = {};
  for (const x of lista) dias[diaDe(x.ms)] = (dias[diaDe(x.ms)] || 0) + valor(x);
  return Object.values(dias);
};

/* ---------- Racha (misma regla que la sección Rachas de app.js) ---------- */
function recorrerRacha(uid, movs, inicio, desde) {
  let racha = 0, ultimo = null, perdida = false, maxima = 0, fenix = false;
  if (inicio) {
    const eventos = movs
      .filter((m) => !m.borrado && (m.tipo === "dar" || m.tipo === "quitar") && m.para === uid && diaDe(m.ms) >= inicio)
      .sort((a, b) => a.ms - b.ms);
    for (const m of eventos) {
      const dia = diaDe(m.ms);
      if (m.tipo === "quitar") {
        if (racha > 0 && m.ms >= desde) perdida = true;
        racha = 0;
        ultimo = null;
        continue;
      }
      if (ultimo !== dia) { racha += 1; ultimo = dia; }
      if (m.ms >= desde) {
        maxima = Math.max(maxima, racha);
        if (perdida && racha >= 7) fenix = true;
      }
    }
  }
  return { actual: racha, maxima, fenix };
}

/* ---------- Evaluación ---------- */
// datos: { movs, canjes, sugerencias, vales, cumple, rachasInicio, desde, reinicio, ahora }
//  - desde: solo cuenta lo que pasa a partir de este momento (activación o último restablecimiento)
//  - reinicio: momento del último restablecimiento (0 si nunca)
// Devuelve { cumplidos: Set de ids, progreso: { categoria: cantidad } }
export function evaluar(uid, datos) {
  const { movs, canjes, sugerencias, vales, cumple, rachasInicio, desde, reinicio = 0, ahora } = datos;
  const cumplidos = new Set();
  const logra = (id, si) => { if (si) cumplidos.add(id); };

  const validos = movs.filter((m) => !m.borrado).sort((a, b) => a.ms - b.ms);
  const nuevos = validos.filter((m) => m.ms >= desde);
  const recibidos = nuevos.filter((m) => m.tipo === "dar" && m.para === uid);
  const dados = nuevos.filter((m) => m.tipo === "dar" && m.de === uid);
  const quitados = nuevos.filter((m) => m.tipo === "quitar" && m.para === uid);
  const gastos = nuevos.filter((m) => m.tipo === "canje" && m.de === uid);

  // Saldo paso a paso (se usa todo el historial para que el saldo sea correcto)
  let saldo = 0, haGastado = false;
  for (const m of validos) {
    let cambia = false;
    if ((m.tipo === "dar" || m.tipo === "bonus") && m.para === uid) { saldo += m.puntos; cambia = true; }
    if (m.tipo === "quitar" && m.para === uid) { saldo -= m.puntos; cambia = true; }
    if (m.tipo === "canje" && m.de === uid) { saldo -= m.puntos; haGastado = true; cambia = true; }
    if (!cambia || m.ms < desde) continue;
    if (m.tipo === "apuesta" && (m.de === uid || m.para === uid)) {
      saldo += m.para === uid ? m.puntos : -m.puntos;
      cambia = true;
    }
    logra("ahorrador", !haGastado && saldo >= 100);
    logra("premio_gordo", saldo === 777);
    logra("ultimo_hueso", m.tipo === "canje" && saldo === 0);
  }

  // Canjes
  const mios = canjes.filter((c) => c.de === uid);
  const miosCumplidos = mios.filter((c) => c.estado === "cumplido" && c.ms >= desde);
  logra("caprichoso", sumaPorDia(miosCumplidos, () => 1).some((n) => n >= 3));

  const dePuntos = miosCumplidos.filter((c) => c.metodo === "puntos").sort((a, b) => a.ms - b.ms);
  for (let i = 0, j = 0, suma = 0; i < dePuntos.length; i++) {
    suma += dePuntos[i].coste;
    while (dePuntos[i].ms - dePuntos[j].ms >= HORA) suma -= dePuntos[j++].coste;
    logra("a_cero", suma >= 10000);
  }

  logra("paciencia", mios.some((c) => c.estado === "cumplido" && c.resueltaMs >= desde && c.resueltaMs - c.ms > 7 * DIA));
  logra("expres", canjes.some((c) => c.para === uid && c.estado === "cumplido" && c.ms >= desde && c.resueltaMs - c.ms < 10 * MIN));
  logra("dedo_tonto", mios.some((c) => c.estado === "cancelado" && c.ms >= desde && c.resueltaMs - c.ms < MIN));
  logra("bien_aprovechado", miosCumplidos.some((c) => c.laMasCara === true));

  // Vales
  logra("vale_por_todo", nuevos.some((m) => m.tipo === "vale_canje" && m.de === uid));
  logra("coleccionista_vales", vales.filter((v) => v.para === uid && !v.logros && v.ms >= desde).length >= 5);

  // Dar y recibir
  logra("mano_abierta", sumaPorDia(dados, (m) => m.puntos).some((n) => n >= 50));
  logra("madrugador", recibidos.some((m) => horaDe(m.ms) >= 5 && horaDe(m.ms) < 8));
  logra("noctambulo", recibidos.some((m) => horaDe(m.ms) < 5));
  logra("travieso", quitados.length > 0);
  logra("perdonado", recibidos.some((r) => quitados.some((q) => r.ms > q.ms && r.ms - q.ms < HORA)));
  logra("boomerang", dados.some((d) => recibidos.some((r) => r.puntos === d.puntos && d.ms > r.ms && d.ms - r.ms < 10 * MIN)));
  logra("telepatia", dados.some((d) => recibidos.some((r) => r.de === d.para && Math.abs(d.ms - r.ms) < 5 * MIN)));
  logra("poeta", dados.some((m) => (m.motivo || "").length > 100));
  logra("mejor_regalo", !!cumple && recibidos.some((m) => diaDe(m.ms).slice(5) === cumple));
  logra("flechazo", dados.some((m) => diaDe(m.ms).slice(5) === "02-14"));
  logra("falsa_alarma", movs.some((m) => m.borrado && m.tipo === "quitar" && m.para === uid && m.borradoMs >= desde));

  // Aniversario: un mes desde la primera actividad (o desde el último restablecimiento)
  const primera = Math.min(...movs.filter((m) => m.de === uid || m.para === uid).map((m) => m.ms));
  logra("aniversario", Number.isFinite(primera) && ahora >= unMesDespues(Math.max(primera, reinicio)));

  // Sugerencias
  const resueltas = sugerencias
    .filter((s) => s.de === uid && s.estado !== "pendiente" && s.resueltaMs >= desde)
    .sort((a, b) => a.resueltaMs - b.resueltaMs);
  let rechazos = 0;
  for (const s of resueltas) {
    if (s.estado === "rechazada") { rechazos++; continue; }
    logra("ojitos", rechazos >= 2);
    logra("regateo", s.costeFinal !== s.coste);
    rechazos = 0;
  }

  // Con nivel
  const racha = recorrerRacha(uid, movs, rachasInicio, desde);
  logra("fenix", racha.fenix);

  const totales = {
    recibidos: recibidos.reduce((t, m) => t + m.puntos, 0),
    canjes: gastos.length,
    racha: racha.maxima,
    dados: dados.reduce((t, m) => t + m.puntos, 0),
    vales: nuevos.filter((m) => m.tipo === "vale" && m.de === uid).reduce((t, m) => t + (m.cantidad || 1), 0)
  };
  for (const c of CON_NIVEL) {
    c.niveles.forEach(([, , meta], i) => logra(`${c.id}_${i + 1}`, totales[c.id] >= meta));
  }

  // En la barra de progreso de rachas se enseña la racha actual, no la mejor
  return { cumplidos, progreso: { ...totales, racha: racha.actual } };
}