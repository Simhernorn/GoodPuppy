# Resumen del proyecto – Good Puppy

App móvil para dos personas (pareja): cada uno puede darle puntos al otro por distintas cosas y el otro puede canjearlos por recompensas.

## 1. Decisiones de partida
- **Web en lugar de app nativa.** Una web instalable (PWA) es gratis, funciona en iPhone y Android y se actualiza sin pasar por ninguna tienda (Google Play cuesta 25 $ una vez y la App Store 99 $ al año).
- **Hosting:** GitHub Pages (gratis; con cuenta gratuita el repositorio tiene que ser público).
- **Backend:** Firebase, plan Spark (gratuito, sin tarjeta). Hace falta backend porque, si los datos solo estuvieran en el móvil, cada uno vería sus propios puntos.
- **Tecnología:** HTML + CSS + JavaScript puro, sin frameworks ni compilación. Firebase se carga desde el CDN de Google (SDK modular 10.14.1).
- **Nombre:** Good Puppy.

## 2. Configuración de Firebase
1. **Cuenta:** basta una cuenta de Google. Se crea un proyecto en la consola de Firebase y dentro una **app web**, que da el bloque de configuración (`apiKey`, `projectId`, etc.) que va en `firebase-config.js`.
2. **Firestore Database:** creada en **modo producción** (no en modo de prueba) y con ubicación en Europa. La ubicación no se puede cambiar después. La base de datos se crea vacía: las colecciones se crean solas cuando la app escribe en ellas.
3. **Authentication:** método **email/contraseña**. Las dos cuentas se crean a mano desde Authentication → Usuarios, de modo que nadie más tiene acceso.
4. **Dominios autorizados:** en Authentication → Configuración se añade `tu-usuario.github.io`.
5. **Reglas de seguridad de Firestore:** solo pueden leer y escribir los dos UID de las cuentas. Cualquier otro usuario queda bloqueado.
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       function esUsuarioPermitido() {
         return request.auth != null
           && request.auth.uid in ['UID_DE_UNA_CUENTA', 'UID_DE_LA_OTRA'];
       }
       match /{document=**} {
         allow read, write: if esUsuarioPermitido();
       }
     }
   }
   ```
   Los UID se copian de la tabla de Authentication → Usuarios. La regla comodín cubre todas las colecciones, incluidas las que se añadan en el futuro (como `canjes`, `config` y `sugerencias`), así que no hay que tocar las reglas.
6. **Sobre `firebase-config.js` público:** la `apiKey` de Firebase para web no es un secreto (solo identifica el proyecto), así que puede estar en el repositorio. Lo que protege los datos son las reglas y la autenticación. Lo que **nunca** debe subirse son archivos de cuenta de servicio (`.json` con `private_key`), `.env` con claves o tokens.
7. **Mejoras opcionales de seguridad:** restringir la API key al dominio de GitHub Pages en Google Cloud Console (restricciones de aplicación → referentes HTTP) y, si la consola lo permite, desactivar el registro de cuentas nuevas.

## 3. Modelo de datos (Firestore)
Los puntos **no se guardan como un número**: cada acción es un documento y el saldo se calcula sumando. Así no hay errores si los dos usáis la app a la vez.

| Colección | Contenido |
|---|---|
| `users` | Un documento por persona: `nombre`, `email`, `webhook` (URL de Discord donde recibe los avisos) y `cumple` (MM-DD). |
| `movimientos` | Historial. Campo `tipo`: `dar` (suma al otro), `quitar` (resta al otro), `canje` (resta a quien canjea), `vale` (se entrega un vale), `vale_canje` (se usa un vale) y `bonus` (suma a quien tiene racha). `vale` y `vale_canje` no afectan al saldo. Los `canje` y `vale_canje` **solo se crean cuando el canje se marca como cumplido**. Los `bonus` tienen un id fijo `bonus_<uid>_<día>` (guardan `porcentaje`, `racha` y `dia`) para que nunca se creen dos veces. Un movimiento borrado **no se elimina**: se marca con `borrado: true`, `borradoPor` y `borradoEn`, y deja de contar para saldo, racha y bonus. |
| `recompensas` | `nombre`, `coste`, `creadaPor` y `paraUid`. Cada uno crea las recompensas que ofrece al otro (a mano o aceptando una sugerencia). |
| `vales` | Un documento por vale: `recompensaId`, `nombre`, `de`, `para`. Al marcar como cumplido un canje con vale se borra su documento. |
| `canjes` | Un documento por canje: `recompensaId`, `nombre`, `coste`, `metodo` (`puntos` o `vale`), `valeId` (solo si es con vale), `de` (quien canjea), `para` (quien ofrece), `estado` (`pendiente`, `cumplido` o `cancelado`), `fecha` y `resuelta`. Se guardan en la base de datos, así que no se pierden si cambias de móvil. |
| `sugerencias` | Un documento por sugerencia: `nombre`, `coste` (el propuesto), `de` (quien sugiere), `para` (quien responde), `estado` (`pendiente`, `aceptada` o `rechazada`), `fecha` y `resuelta`. Si se acepta: `recompensaId` y `costeFinal`. Si se rechaza: `motivoRechazo` (puede estar vacío). |
| `sorpresas` | Un documento por vale sorpresa ya entregado (id `<año>_<evento>_<uid>`), para que no se repita. El vale está en `vales` con `comodin: true`. |
| `config` | Documento `sorpresas` con `desde` (día desde el que se entregan). Documento `rachas` con `inicio` (día AAAA-MM-DD desde el que cuentan las rachas). Lo crea la app sola la primera vez. |

## 4. Funcionalidades implementadas
- **Login** con email y contraseña (solo vuestras dos cuentas).
- **Barra inferior:** Inicio (izquierda), menú ☰ (centro) y Recompensas (derecha). El menú ☰ contiene el resto de secciones: **Sugerencias**, **Rachas** e **Historial**. Para añadir una sección nueva: botón `.tab` con su `data-tab` en `#menu` de `index.html`, su `<section id="vista-…">` y su título en `titulos` de `app.js`.
- **Inicio:** saldo de cada uno y formulario para **dar o quitar puntos** (selector Dar/Quitar, botones rápidos +1/+5/+10/+20, cantidad libre y motivo). Quitar no deja el saldo por debajo de 0.
- **Recompensas:**
  - Cada uno crea las que ofrece al otro y el otro las **canjea con sus puntos**.
  - **Editar** nombre y coste de las recompensas propias.
  - **Vales:** quien ofrece una recompensa puede dar vales de ella (de 1 a 10). El otro los ve en "Mis vales", agrupados por recompensa, y cada vale permite canjearla **gratis** una vez.
  - Si se borra una recompensa, los vales ya entregados siguen siendo válidos.
- **Sugerencias de recompensas** (sección "Sugerencias" del menú ☰):
  - El botón **"Sugerir recompensa"**, arriba de la sección, abre un formulario con el nombre y el coste que se propone. La sugerencia es de algo que quien la envía **quiere poder canjear**.
  - La sección muestra dos listas: las que **te han sugerido** y las que **has sugerido**, con su estado (pendiente, aceptada o rechazada). Las pendientes salen primero.
  - Solo quien la recibe puede **aceptarla o rechazarla**.
  - **Aceptar:** pide confirmar el coste (viene relleno con el propuesto y se puede cambiar). La recompensa se añade a "Las que ofreces" de quien acepta, así que quien la sugirió la ve en "Para canjear".
  - **Rechazar:** se puede escribir un motivo (opcional, máx. 200 caracteres), que se envía por Discord y se ve en la lista.
  - Aceptar y rechazar usan una transacción, así que una sugerencia no se puede resolver dos veces ni crear la recompensa duplicada.
  - **Avisos por Discord:** al sugerir (a quien la recibe) y al aceptar o rechazar (a quien la sugirió).
- **Vales sorpresa:**
  - En días especiales se entrega un vale "Vale por X" que canjea **gratis una vez cualquier recompensa** que te ofrezca tu pareja. Se ve en "Mis vales" y sigue el mismo ciclo pendiente / cumplido / cancelado.
  - Cumpleaños: solo a quien cumple años. Cada uno guarda el suyo en Inicio → "Mi cumpleaños".
  - A los dos: Aniversario (17/04), Navidad (25/12), San Valentín (14/02), Nou d'Octubre (9/10), Año Nuevo (1/1), Crema de Fallas (19/03) y San Juan (24/06). La lista está en `FESTIVOS` de `app.js`.
  - Sin servidor: se crean al abrir la app ese día o después. Solo cuentan los días desde que se activó la función. No caducan.
  - Aviso por Discord a quien lo recibe y apunte en el Historial.
- **Estado del canje (pendiente / cumplido / cancelado):**
  - Al canjear una recompensa (con puntos o con vale) queda **pendiente** hasta que quien la ofrece la marque como **cumplida**. Los pendientes se ven en la sección "Pendientes ⏳" de la pestaña Recompensas.
  - **No se quitan ni los puntos ni el vale hasta que se marca como cumplida.** Mientras tanto los puntos de un canje pendiente quedan *reservados*: no se pueden gastar en otra recompensa, aunque el saldo que se ve no cambia.
  - Mientras una recompensa está pendiente **no se puede canjear otra vez esa misma recompensa**, ni por puntos ni por vale (el botón pasa a "Pendiente").
  - Quien ofrece ve el botón **"Cumplida ✅"**. Quien canjea ve el botón **"Cancelar"** (solo él, por si se canjeó por error). Al cancelar no cambia ningún punto ni vale y se puede volver a canjear.
  - Cumplir y cancelar usan una transacción de Firestore, así que si los dos pulsan a la vez solo vale el primero y nunca se descuenta dos veces.
  - Si al cumplir un canje de puntos quien canjeó ya no tiene suficientes (porque se los han quitado), la app avisa y no deja cumplirlo; puede cancelarse.
- **Rachas** (sección "Rachas" del menú ☰; cada uno ve la suya y la del otro):
  - Cada **día que recibes puntos** (`dar`) suma 1 a la racha. Los días sin puntos no suman, pero **no la rompen**.
  - **Solo se rompe si el otro te quita puntos**: la racha pasa a 0, y a 1 si ese mismo día te da puntos después. **Canjear puntos o usar un vale no la rompe.**
  - **Bonus:** +10% por cada 10 días de racha, máximo 50% (a los 50 días). Es un porcentaje de los puntos que **recibes ese día** (no cuentan los que te quitan), según la racha que tengas al terminar el día. Se redondea al entero más cercano y se suma al saldo como un movimiento `bonus` (aparece en el Historial).
  - La sección muestra, por persona: días de racha, bonus actual, si hoy ya cuenta, cuántos días faltan para el siguiente nivel y el bonus previsto de hoy.
  - **Dónde se guarda:** la racha no es un número suelto, se calcula siempre a partir de los movimientos guardados en Firestore (desde el día `config/rachas.inicio`), así que es igual en cualquier móvil y no se puede desincronizar. Los días se cuentan en hora de España (`Europe/Madrid`).
  - **Aviso por Discord** cuando se rompe una racha (a los dos), solo si la persona tenía racha.
- **Borrar / deshacer movimientos** (Historial → botón "Borrar" en cada movimiento de puntos dado o quitado):
  - Cualquiera de los dos puede borrar un `dar` o un `quitar`. Pide confirmación y, si cambia la racha, avisa de cómo quedará.
  - **No se elimina de la base de datos:** queda en el Historial tachado, con "Borrado por …". Saldo, racha y bonus se recalculan sin ese movimiento, así que **la racha se restaura sola** a como estaría sin él.
  - **Aviso por Discord** a los dos: quién lo borró y qué movimiento era (y el cambio de racha, si lo hay).
  - No se puede borrar un `dar` si la persona ya ha gastado o reservado esos puntos (canje cumplido o pendiente).
  - Si el movimiento borrado afectaba a un bonus de un día ya cerrado, ese bonus se corrige solo.
  - De momento solo se pueden borrar `dar` y `quitar` (no canjes, vales ni bonus).
- **Historial** de todo lo que ha pasado: puntos dados, quitados (y los borrados, tachados), canjes cumplidos, vales y bonus de racha.
- **Avisos por Discord:** cada uno tiene un canal con su propio webhook, pegado en Inicio → "Avisos de Discord" (se guarda en `users`). Se envía aviso cuando alguien da o quita puntos, da un vale, canjea una recompensa (queda pendiente), la marca como cumplida, cancela el canje (a los dos), sugiere una recompensa, acepta o rechaza una sugerencia, rompe una racha (a los dos) o borra un movimiento (a los dos). Se usa `mode: "no-cors"` porque Discord no devuelve cabeceras CORS: el mensaje llega, pero la app no recibe confirmación. Si el móvil de quien actúa no tiene internet, los datos se sincronizan después pero el aviso se pierde.
- **Tema claro / oscuro / automático** (sigue al sistema por defecto), guardado por dispositivo.
- **PWA instalable:** `manifest.json`, iconos y un service worker "primero red" (siempre intenta cargar la versión nueva y usa la copia guardada si no hay conexión).

## 5. Archivos del proyecto
| Archivo | Para qué sirve |
|---|---|
| `index.html` | Estructura de las pantallas y menú ☰. |
| `style.css` | Estilos y colores de los dos temas. |
| `app.js` | Toda la lógica (login, Firestore, vales, canjes pendientes, sugerencias, rachas y bonus, borrado de movimientos, avisos, tema). |
| `firebase-config.js` | Configuración de tu proyecto de Firebase. |
| `manifest.json` | Nombre e iconos de la PWA. |
| `sw.js` | Service worker. |
| `icons/` | Iconos de la app. |
| `LEEME.md` | Instrucciones breves de configuración. |
| `TODO.md` | Ideas pendientes. |
| `RESUMEN.md` | Este archivo, un resumen de la app. |

## 6. Publicar y actualizar
- **Primera vez:** repositorio en GitHub con todos los archivos en la raíz → Settings → Pages → rama `main`, carpeta `/ (root)`. La web queda en `https://tu-usuario.github.io/nombre-del-repo/`.
- **Instalar en el móvil:** iPhone (Safari) Compartir → "Añadir a pantalla de inicio"; Android (Chrome) menú ⋮ → "Instalar aplicación".
- **Actualizar:** se suben los archivos cambiados a GitHub. GitHub Pages tarda unos minutos en publicar y guarda caché hasta unos 10 minutos. Después basta con **cerrar la app del todo y abrirla de nuevo** (a veces dos veces). Solo hay que **borrar y reinstalar la PWA** cuando cambia el nombre o el icono (`manifest.json`).
- **Si la web no refleja un cambio:** comprobar que el despliegue terminó (pestaña Actions), probar en ventana de incógnito y, si hace falta, limpiar los datos del sitio.

## 7. Empezar de cero (borrar datos de prueba)
En la consola de Firebase → Firestore Database → Datos, eliminar la colección `movimientos` pone los saldos y las rachas a 0 y vacía el historial. Si también se quieren quitar los vales, las recompensas, los canjes y las sugerencias, hay que eliminar `vales`, `recompensas`, `canjes` y `sugerencias`. Eliminar `sorpresas` y `config/sorpresas` reinicia los vales sorpresa. Para que las rachas empiecen otra vez desde hoy, eliminar también el documento `config/rachas` (se vuelve a crear solo). **No** hay que borrar `users`, porque contiene los nombres y los webhooks de Discord.

## 8. Limitaciones conocidas
- Entre vosotros hay confianza total: las reglas dejan que cualquiera de los dos edite cualquier dato (incluido borrar movimientos del otro).
- Las notificaciones push reales y los recordatorios programados necesitarían un servidor (plan Blaze de Firebase, que pide tarjeta), por eso se optó por Discord.
- **El bonus de racha no se suma exactamente a medianoche:** sin servidor, se apunta la primera vez que alguno de los dos abre la app (o la tiene abierta) después de que termine el día. El saldo queda igual, pero puede aparecer unas horas más tarde.
- Sin conexión, la app abre pero no sincroniza hasta que vuelva internet. Marcar como cumplido o cancelar un canje, aceptar o rechazar una sugerencia y apuntar un bonus necesitan conexión (usan una transacción).
- Los canjes cancelados se guardan en `canjes` con estado `cancelado`, pero de momento no aparecen en el Historial.
- Las sugerencias no aparecen en el Historial y, de momento, no se pueden editar, retirar ni borrar desde la app.
- Las rachas solo cuentan desde el día en que se creó `config/rachas`; lo anterior no genera racha ni bonus.
- Un movimiento borrado no se puede restaurar desde la app (sigue en la base de datos con `borrado: true`).

## 9. Siguientes pasos
Ver `TODO.md`. Las ideas con más prioridad son los motivos rápidos (el canje pendiente / cumplido, las rachas, el borrado de movimientos y las sugerencias de recompensas ya están hechos).