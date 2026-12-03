# Good Puppy (app de pareja)

PWA con HTML/CSS/JS puro + Firebase (Auth + Firestore). Se publica en GitHub Pages.

## 1. Configurar Firebase
1. Consola de Firebase → Configuración del proyecto (⚙) → "Tus apps" → app web → copia la configuración.
2. Pégala en `firebase-config.js`.
3. Authentication → Configuración → Dominios autorizados → añade `TU-USUARIO.github.io`.
4. Crea vuestras dos cuentas en Authentication → Usuarios, y pon sus UID en las reglas de Firestore.

## 2. Publicar en GitHub Pages
1. Crea un repositorio nuevo en GitHub y sube todos estos archivos a la raíz.
2. Settings → Pages → Source: "Deploy from a branch" → rama `main`, carpeta `/ (root)`.
3. En un par de minutos tendrás la web en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.

## 3. Instalar en el móvil
- iPhone (Safari): Compartir → "Añadir a pantalla de inicio".
- Android (Chrome): menú ⋮ → "Instalar aplicación".

## Cómo funciona
- Los puntos no se guardan como un número: cada "dar", "quitar", "canje" o "bonus" es un movimiento en la colección `movimientos`, y el saldo se calcula sumando. Así no hay errores si los dos usáis la app a la vez.
- Colecciones: `users`, `movimientos`, `recompensas`, `vales`, `canjes`, `sugerencias`, `sorpresas`, `config` (se crean solas al usarlas; las reglas con comodín ya las cubren).
- Barra inferior: Inicio, menú ☰ (Sugerencias, Rachas e Historial) y Recompensas.
- Cada uno crea las recompensas que ofrece al otro; el otro las canjea con sus puntos.
- **Sugerencias:** con "Sugerir recompensa" propones algo que quieres poder canjear (nombre y coste). Tu pareja la acepta (puede cambiar el coste; pasa a las recompensas que ofrece) o la rechaza (con motivo opcional). Se avisa por Discord al sugerir, aceptar y rechazar.
- **Vales sorpresa:** en cumpleaños (solo quien cumple) y festividades (los dos) se entrega un "Vale por X" que canjea gratis cualquier recompensa una vez. Cada uno debe guardar su fecha en Inicio → Mi cumpleaños.
- Al canjear, la recompensa queda **pendiente** (colección `canjes`) hasta que quien la ofrece la marca como **cumplida**; solo entonces se descuentan los puntos o se gasta el vale. Quien canjea puede **cancelarla** mientras esté pendiente. Mientras hay un canje pendiente de una recompensa no se puede volver a canjear esa misma (ni con puntos ni con vale).
- Se pueden dar y quitar puntos a la pareja (el saldo no baja de 0).
- **Rachas:** cada día que recibes puntos suma 1 a tu racha; solo se rompe si tu pareja te quita puntos (canjear o usar un vale no la rompe). Bonus de +10% por cada 10 días de racha (máx. 50%) sobre los puntos que recibes ese día, que se suma a tu saldo al acabar el día (`config/rachas` guarda el día de inicio; la racha se calcula desde `movimientos`).
- **Borrar movimientos:** en el Historial, cada movimiento de puntos dado o quitado tiene un botón "Borrar". No se elimina de la base de datos: se marca como borrado (queda tachado) y deja de contar, así que los puntos y la racha vuelven a como estarían sin él. Se avisa por Discord.
- Las recompensas que ofreces se pueden editar (nombre y coste) y puedes darle a tu pareja "vales" de una recompensa concreta: cada vale permite canjear esa recompensa una vez, gratis (sección "Mis vales" en Recompensas).
- Avisos: cada uno guarda en la app (Inicio → Avisos de Discord) la URL del webhook de su canal; al dar o quitar puntos, canjear, cumplir o cancelar un canje, sugerir, aceptar o rechazar una recompensa, romper una racha o borrar un movimiento, el móvil de quien actúa envía el aviso al canal del otro (al cancelar, al romper una racha y al borrar, a los dos).