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
- Los puntos no se guardan como un número: cada "dar", "quitar" o "canje" es un movimiento en la colección `movimientos`, y el saldo se calcula sumando. Así no hay errores si los dos usáis la app a la vez.
- Colecciones: `users`, `movimientos`, `recompensas`, `vales`, `canjes` (se crean solas al usarlas; las reglas con comodín ya las cubren).
- Cada uno crea las recompensas que ofrece al otro; el otro las canjea con sus puntos.
- Al canjear, la recompensa queda **pendiente** (colección `canjes`) hasta que quien la ofrece la marca como **cumplida**; solo entonces se descuentan los puntos o se gasta el vale. Quien canjea puede **cancelarla** mientras esté pendiente. Mientras hay un canje pendiente de una recompensa no se puede volver a canjear esa misma (ni con puntos ni con vale).
- Se pueden dar y quitar puntos a la pareja (el saldo no baja de 0).
- Las recompensas que ofreces se pueden editar (nombre y coste) y puedes darle a tu pareja "vales" de una recompensa concreta: cada vale permite canjear esa recompensa una vez, gratis (sección "Mis vales" en Recompensas).
- Avisos: cada uno guarda en la app (Inicio → Avisos de Discord) la URL del webhook de su canal; al dar o quitar puntos, canjear, cumplir o cancelar un canje, el móvil de quien actúa envía el aviso al canal del otro (al cancelar, a los dos).