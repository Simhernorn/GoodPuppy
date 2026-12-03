# Ideas – Good Puppy

Ideas elegidas para añadir a la app. Entre paréntesis, una estimación del trabajo que llevan.

## 1. Apuestas (media)
Los dos apuestan puntos a algo (quién gana una partida, quién tiene razón en una discusión tonta…) y el ganador se lleva el bote.
- Uno propone la apuesta con un título y una cantidad de puntos.
- El otro la acepta o la rechaza.
- Al terminar se marca quién ha ganado y se transfieren los puntos.
- Convendría comprobar que los dos tienen saldo suficiente antes de aceptar, y que quede registrada en el historial.

## 2. Confeti y vibración (fácil)
Al recibir puntos, canjear una recompensa o usar un vale, la app lanza una animación de confeti y una vibración corta en el móvil.
- La vibración usa `navigator.vibrate`, que funciona en Android. En iPhone no está disponible, así que ahí solo se vería el confeti.
- Se podría poder desactivar desde los ajustes.

## 3. Reacciones y mensajes (fácil)
Poder responder con un emoji o con una frase corta a cada movimiento del historial (por ejemplo "gracias 💗").
- Cada movimiento podría guardar una reacción de la otra persona.
- Se podría avisar por Discord cuando alguien reacciona.

## 5. Cuenta atrás (fácil)
Días que faltan hasta una fecha importante (aniversario, cumpleaños, un viaje) mostrados en el Inicio.
- Se podrían tener varias fechas, cada una con su nombre.
- Idea extra: dar puntos extra automáticos el día señalado.

## 6. Lista de planes (media)
Una lista compartida de cosas que queréis hacer juntos (películas, restaurantes, escapadas…).
- Cada uno puede añadir planes y marcarlos como hechos.
- Podría incluir una nota o un enlace por plan.

## 7. Color de acento y avatar (media)
Personalizar cada perfil.
- **Color de acento:** cada persona elige el color principal de su parte de la app (saldo, botones). Debe funcionar bien en modo claro y oscuro.
- **Avatar con imagen desde la carpeta `img/`:** las imágenes se guardan en una carpeta `img/` del repositorio y la app las muestra junto al nombre y en los saldos.
  - Se define en `app.js` una lista de las imágenes disponibles (por ejemplo `img/avatar1.png`, `img/avatar2.png`…).
  - Cada persona elige la suya desde la app, y la elección se guarda en su documento de `users` (campo `avatar`).
  - Conviene que las imágenes sean pequeñas (unos 256×256 píxeles) para que carguen rápido.
  - Para añadir o cambiar una imagen hay que subir el archivo al repositorio y esperar a que GitHub Pages lo publique, como con cualquier otro cambio. No se suben desde la app.
  - Las imágenes del repositorio son públicas: cualquiera que conozca la URL puede abrirlas sin iniciar sesión. Por eso conviene usar dibujos o imágenes que no importe que se vean, y no fotos personales.
  - Opcional: añadir las imágenes a la lista `SHELL` de `sw.js` para que se vean también sin conexión.

## 9. Filtros y búsqueda en el historial (media)
Poder filtrar el historial para encontrar movimientos concretos.
- **Por persona:** movimientos hechos por ti, por tu pareja o por los dos.
- **Por tipo de movimiento:**
  - canje de puntos
  - canje de vales
  - dada de puntos
  - quitada de puntos
- Los filtros se pueden combinar (por ejemplo, "puntos quitados por mi pareja").
- Nota: la entrega de vales (cuando alguien da un vale) no está en esta lista de tipos. Se podría añadir un filtro "vale dado" si se quiere.

## 10. Pantalla de ayuda (fácil)
Una pequeña guía de "cómo funciona" dentro de la app.
- Explica cómo dar y quitar puntos, cómo funcionan las recompensas y los vales, y cómo configurar los avisos de Discord.
- Se podría abrir desde un enlace en los ajustes del Inicio.

## 11. Recompensa objetivo (fácil)
Marcar una recompensa como tu meta.
- En el Inicio se ve cuántos puntos te faltan para canjearla, con una barra de progreso.
- Cuando tienes puntos suficientes, la barra se completa y se indica que ya se puede canjear.
- Se podría limitar a una recompensa objetivo a la vez.

## 12. Recompensa favorita (fácil)
Marcar recompensas como favoritas con una estrella (⭐).
- Las favoritas aparecen arriba del todo en la lista de recompensas.
- Detalle por decidir: quién la marca (lo natural sería quien puede canjearla) y cómo se combina con el orden elegido (las favoritas irían siempre primero).

## 13. Filtro de recompensas según su canjeabilidad (media)
Filtrar la lista de recompensas según lo que puedas hacer con cada una ahora mismo:
- **No canjeable:** no tienes puntos suficientes ni ningún vale para ella.
- **Canjeable mediante puntos:** tu saldo alcanza para su coste.
- **Canjeable mediante vale específico:** tienes al menos un vale de esa recompensa.
- Una misma recompensa puede cumplir a la vez las dos últimas condiciones (puntos y vale), así que aparecería en ambos filtros.

## 14. Orden de recompensas (fácil)
Elegir cómo se ordena la lista de recompensas:
- Coste de mayor a menor.
- Coste de menor a mayor.
- Se puede combinar con los filtros y con las favoritas (que irían siempre arriba).

## 15. Diario de recuerdos (media)
Una línea de tiempo con los momentos que queréis guardar.
- Cada recuerdo tiene un título, una fecha y una nota, y cualquiera de los dos puede añadirlos.
- Se muestran ordenados por fecha, con los más recientes arriba.
- Fotos: no están incluidas. Guardarlas tendría las mismas limitaciones que los avatares (carpeta `img/` pública o imágenes reducidas en Firestore).
- 
## 16. Pagina de ajustes
Para no tener todo en el Inicio, añadimos una pagina de ajustes donde se puedan configurar las opciones de la app.















































## DONE

## 4. Mensaje del día (fácil)
Una nota que uno deja y el otro ve en el Inicio al abrir la app.
- Un mensaje por persona, que se sobrescribe cuando se escribe otro.
- Podría mostrar la fecha en que se escribió y avisar por Discord al publicarlo.

## 8. Estado de ánimo (fácil)
Un emoji de "cómo estoy hoy" que cada uno elige y el otro ve en el Inicio.
- Un estado por persona, que se sobrescribe al cambiarlo (se podría mostrar la hora del último cambio).
- Se podría poder responder con un mimo o una reacción rápida.
- Podría avisar por Discord cuando el otro cambia su estado, con la opción de desactivarlo.