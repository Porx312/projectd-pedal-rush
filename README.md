# Project.D · Pedal Rush
Actividad individual con modo Infinito y dos retos de 30 segundos. Se abre desde el lanzador de aplicaciones del chat de Discord. No hace falta un canal de voz. Usa el chat existente. Al terminar, pulsa **Compartir en Discord**, elige el canal y confirma el envío. El mensaje incluye puntos, precisión, combo y la cuadrícula de la ronda. También puedes copiarlo. La invitación inicial sigue siendo independiente.

Para desplegar en Vercel consulta [VERCEL.md](VERCEL.md).

## Infinito · modo inicial
Tres vidas y sin límite de tiempo. TOCA pide pulsar y soltar. DOBLE son dos pulsaciones. En CARGA, el bloque se detiene en el recuadro. Sigue la línea blanca al llenar, mantener y vaciar. Los pedales y gatillos usan su señal calibrada. Con el teclado, ratón o pantalla táctil mantén para llenar y suelta para vaciar. Rojo es freno y azul es acelerador.

Cada nota fallida cuesta una vida, incluidos los bloques de carga con menos del 55 % o sin soltar al final. Las pulsaciones adicionales fuera de tiempo solo cortan el combo. Al tercer choque se muestra el resultado. El récord de Infinito es local. Se comparten los totales y hasta las últimas 44 notas.

## Presión
Sigue la marca blanca con el nivel real de freno (rojo) o acelerador (azul). Cada serie dura 3 segundos. La primera pide acelerar de 0 a 60 %, mantener y volver a 0. Diez series alternan entre los dos pedales. Cada subida y bajada vale un 30 % y mantener el nivel vale el 40 %. La tolerancia es de 7,5 puntos porcentuales y pisar el pedal contrario penaliza. El máximo con combo es de 1110 puntos y el récord se guarda localmente, separado de Ritmo.

Usa los ejes calibrados, arrastra verticalmente con el dedo o el ratón, o mantén A/D para subir y suelta para bajar. En el teclado usa pulsaciones breves para mantener el nivel.

## Ritmo · cómo puntúa cada nota
La partida dura 30 segundos. Pisa cuando la nota alcance el recuadro. El amarillo marca la salida.
- TOCA. Pulsa y suelta rápido. La entrada vale el 60 % y la salida el 40 %.
- MANTÉN. Mantén hasta el aviso amarillo y suelta. Entrada 30 %, tiempo de control 40 %, salida 30 %. Una salida fuera de margen conserva puntos parciales y rompe el combo.
- CAMBIA. Suelta el pedal anterior y pisa el opuesto con un máximo de 180 ms de separación. Suelta el segundo al terminar su barra.
- DOBLE. Completa dos pulsaciones separadas en el mismo carril. Mantener pulsado no genera otra entrada.

El umbral calibrado determina cuándo pisas. Al bajar del 65 % de ese umbral se detecta la salida, para evitar rebotes. Teclado, ratón y pantalla usan pulsación y liberación. La precisión de control se calcula solo en notas largas. El máximo con bonus de combo es 6170 puntos.

## Probar
Con Node.js 24, ejecuta `node server.js` en la carpeta y abre http://localhost:3000. El paquete incluye el cliente compilado. Fuera de Discord se guarda el récord en el navegador. Si cambias activity.js, ejecuta `npm ci` y `npm run build` y publica juntos `public/app.js` y `public/index.html`.

## Instalar como Activity
1. En https://discord.com/developers/applications abre Pedal-Rush (`1586153920315658283`). En Activities > URL Mappings mapea `/` a `projectd-pedal-rush.vercel.app`, sin `https://`. Sin ese mapping Discord no deja activar Activities.
2. En Activities > Settings activa Activities y deja el Entry Point predeterminado Launch. El comando Launch tiene que estar disponible en instalación de servidor y de cuenta, en canales de servidor, MD del bot y canales privados.
3. En Installation marca Guild Install y User Install, y usa Discord Provided Link. Guild Install necesita `applications.commands` y `bot`, con Ver canal, Enviar mensajes, Insertar enlaces y Leer el historial de mensajes. En hilos hace falta Enviar mensajes en hilos. User Install se queda en `applications.commands`.
4. En OAuth2 añade `https://127.0.0.1` y `https://projectd-pedal-rush.vercel.app/admin/callback`. Si usas el launch personalizado, pon Interactions Endpoint URL en `https://projectd-pedal-rush.vercel.app/interactions`.
5. El despliegue de producción está en Vercel. Configura CLIENT_ID, CLIENT_SECRET y DISCORD_BOT_TOKEN. El servidor Docker sigue sirviendo para pruebas locales con SQLite: CLIENT_ID y CLIENT_SECRET, HTTPS en el puerto 3000 y volumen en `/data`.
6. Instala o reinstala la app en un servidor y también en tu cuenta: https://discord.com/oauth2/authorize?client_id=1586153920315658283. Tras cambiar scopes o permisos hay que volver a instalar; la instalación anterior no añade el bot sola.
7. Activa el modo desarrollador de Discord y entra con la cuenta dueña o un App Tester. En el canal del servidor donde quieras los resultados escribe `/pedalrush`. El comando publica la tarjeta con **Play now!** solo ahí. Pulsa **Play now!** para abrir la Activity. Al terminar una partida el bot actualiza el resultado en esa tarjeta. En otros canales no publica. El bot tiene que estar en el servidor con permiso para ver el canal, enviar mensajes, insertar enlaces y leer el historial. `/admin` muestra si Activities, Launch o el bot de instalación siguen incompletos.
8. Si no aparece en el lanzador, revisa Activities, el mapping, Developer Mode y que Launch cubra ambos contextos de instalación. Si aparece «Práctica local» o «Sin conexión», comprueba las variables, OAuth y `/config`, `/login` y `/score`. Guía oficial https://docs.discord.com/developers/activities/building-an-activity

## Jugar
Activa el volante con un botón. Calibra soltando ambos pedales al principio y pisando cada uno por separado. Mantén el gas un segundo para jugar o repetir y suéltalo durante la cuenta atrás. También puedes pulsar Jugar. Pisa cuando la nota alcance su recuadro y mantén las largas. Teclas A/D o táctil como alternativa. Si Discord restringe Gamepad API, prueba un mapeador local que traduzca freno y gas a A/D. No todos los dispositivos o clientes exponen los ejes. No hay puente USB dentro de Discord.
## Datos
SQLite guarda ID de Discord, última puntuación y récord. Sesión en memoria de una hora. El cliente calcula la puntuación y el servidor comprueba cuenta y rango. Pensado para juego casual de confianza, sin protección contra manipulación de puntos. Para eliminar datos borra la fila de scores por id y los datos del sitio en el dispositivo.
