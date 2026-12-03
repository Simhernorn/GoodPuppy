const COLORES = ["#e8476a", "#ffc93c", "#2e9e6b", "#4d96ff", "#b86bff"];

const leer = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const activo = () => leer("festejo") !== "no";

export function festejar() {
  if (!activo()) return;
  // iPhone no tiene vibrate; Android puede ignorarlo si aún no has tocado la pantalla
  navigator.vibrate?.([80, 40, 80]);

  for (let i = 0; i < 90; i++) {
    const p = document.createElement("span");
    p.className = "confeti";
    p.style.left = `${Math.random() * 100}vw`;
    p.style.background = COLORES[i % COLORES.length];
    document.body.appendChild(p);
    p.animate([
      { transform: "translate(0, 0) rotate(0deg)", opacity: 1 },
      { transform: `translate(${Math.random() * 160 - 80}px, 105vh) rotate(${Math.random() * 900}deg)`, opacity: .8 }
    ], {
      duration: 1400 + Math.random() * 1200,
      delay: Math.random() * 300,
      easing: "cubic-bezier(.25, .46, .45, .94)",
      fill: "backwards"
    }).onfinish = () => p.remove();
  }
}

// Celebra los puntos nuevos que has recibido, aunque llegaran con la app cerrada
let ultimos = null;
export function revisarRecibidos(movs, uid) {
  ultimos = { movs, uid };
  if (document.hidden) return;

  const max = movs
    .filter((m) => !m.borrado && m.para === uid && (m.tipo === "dar" || m.tipo === "bonus" || (m.tipo === "apuesta" && !m.empate)))
    .reduce((t, m) => Math.max(t, m.ms), 0);
  const clave = `festejo_visto_${uid}`;
  const previo = leer(clave);

  if (previo !== null && max > Number(previo)) festejar();
  if (previo === null || max > Number(previo)) guardar(clave, String(max));
}

document.addEventListener("visibilitychange", () => {
  if (ultimos) revisarRecibidos(ultimos.movs, ultimos.uid);
});

/* ---------- Ajuste ---------- */
const boton = document.createElement("button");
boton.type = "button";
boton.className = "enlace";
const pintar = () => (boton.textContent = `Confeti y vibración: ${activo() ? "sí" : "no"}`);
pintar();
boton.addEventListener("click", () => {
  guardar("festejo", activo() ? "no" : "si");
  pintar();
  festejar(); // muestra de prueba al activarlo
});
document.querySelector(".ajustes").prepend(boton);