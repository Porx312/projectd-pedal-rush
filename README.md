# Project.D · Pedal Rush

Actividad individual de Discord y práctica local. Cada día UTC se genera la misma secuencia para todos. El récord diario se guarda en el navegador. Consulta [VERCEL.md](VERCEL.md) para desplegar.

## Jugar

Pulsa **Play** o mantén el acelerador físico por encima del 80 % durante un segundo. Suelta ambos pedales durante la cuenta atrás. El carril rojo corresponde al freno y el azul al acelerador.

- **Pedales**. Activa el volante con un botón, pulsa **Calibrate pedals** y sigue los pasos con el volante quieto.
- **Mando**. Utiliza los gatillos LT y RT.
- **Pantalla táctil**. Arrastra hacia arriba desde el pedal. Baja para reducir la presión y suelta para volver a cero.

Sigue la marca blanca y permanece dentro de la franja. HIT mide reacción, precisión inicial y exceso de presión. HOLD mide la estabilidad durante 1,5–4 s. TRAIL baja el freno desde el 50–100 % hasta cero. BUILD parte de cero y sube el acelerador hasta el 40–100 %. SWITCH une la frenada, la descarga y la aceleración en un nivel sin pausas. Empieza con ambos pedales sueltos y suéltalos al recibir el aviso.

Cada ejercicio empieza con 100 de precisión. Se restan errores ponderados según el tipo de ejercicio. El motor interpola las muestras a 120 Hz. Tras 0,3 s seguidos fuera de margen durante el seguimiento pierdes una vida. También cuentan como fallo la adquisición o la suelta fuera de plazo y una precisión inferior al 80 %.

Perfect (98 %) suma 100 puntos, Great (95 %) 75, Good (90 %) 50 y OK (80 %) 25. Cada cinco aciertos consecutivos aumenta el multiplicador hasta ×5. Un fallo reinicia el combo y tres fallos terminan la partida.

## Desarrollo

Con Node.js 24 ejecuta `npm ci`, `npm run build` y `npm start`. Abre http://localhost:3000. Usa `npm test` para las simulaciones y `npm run lint` para comprobar la sintaxis con Node.

- `src/main.js` coordina la partida, el marcador, la calibración y la sesión.
- `src/challenge.js` genera los retos y calcula la presión objetivo.
- `src/balance.js` centraliza los ajustes y la versión de la secuencia diaria. Cambia la versión al introducir reglas incompatibles.
- `src/exercise.js` y `src/scoring.js` procesan las muestras y calculan el resultado.
- `src/records.js`, `src/report.js` y `daily-store.js` gestionan los récords locales, la comprobación de partidas y el almacenamiento del servidor.
- `src/controls.js` gestiona los pedales táctiles.
- `src/stage.js` dibuja la pista y las notas. `src/scenery.js` genera el fondo.
- `src/style.css` y `public/index.html` definen la interfaz.
- `src/launch-admin.js` gestiona los ajustes de lanzamiento de Discord.

Tras cambiar el cliente, recompila y reinicia el servidor. Publica juntos los archivos de `public/`, incluida la carpeta de fuentes. La compilación genera el JavaScript y CSS y actualiza sus versiones en el HTML.

## Discord

1. En https://discord.com/developers/applications abre Pedal-Rush (`1586153920315658283`). En Activities > URL Mappings mapea `/` a `projectd-pedal-rush.vercel.app`, sin `https://`. Sin ese mapping Discord no deja activar Activities.
2. En Activities > Settings activa Activities y deja el Entry Point predeterminado Launch. El comando Launch tiene que estar disponible en instalación de servidor y de cuenta, en canales de servidor, MD del bot y canales privados.
3. En Installation marca Guild Install y User Install, y usa Discord Provided Link. Guild Install necesita `applications.commands` y `bot`, con Ver canal, Enviar mensajes, Insertar enlaces y Leer el historial de mensajes. En hilos hace falta Enviar mensajes en hilos. User Install se queda en `applications.commands`.
4. En OAuth2 añade `https://127.0.0.1` y `https://projectd-pedal-rush.vercel.app/admin/callback`. Si usas el launch personalizado, pon Interactions Endpoint URL en `https://projectd-pedal-rush.vercel.app/interactions`.
5. El despliegue de producción está en Vercel. Configura CLIENT_ID, CLIENT_SECRET y DISCORD_BOT_TOKEN. El servidor Docker sigue sirviendo para pruebas locales con SQLite: CLIENT_ID y CLIENT_SECRET, HTTPS en el puerto 3000 y volumen en `/data`.
6. Instala o reinstala la app en un servidor y también en tu cuenta: https://discord.com/oauth2/authorize?client_id=1586153920315658283. Tras cambiar scopes o permisos hay que volver a instalar; la instalación anterior no añade el bot sola.
7. Activa el modo desarrollador de Discord y entra con la cuenta dueña o un App Tester. En el canal del servidor donde quieras los resultados escribe `/pedalrush`. El comando publica la tarjeta con **Play now!** solo ahí. Pulsa **Play now!** para abrir la Activity. Al salir de la Activity el bot publica solo los nuevos récords personales del día UTC en el canal. En otros canales no publica. El bot tiene que estar en el servidor con permiso para ver el canal, enviar mensajes, insertar enlaces y leer el historial. `/admin` muestra si Activities, Launch o el bot de instalación siguen incompletos.
8. Si no aparece en el lanzador, revisa Activities, el mapping, Developer Mode y que Launch cubra ambos contextos de instalación. Si aparece «Práctica local» o «Sin conexión», comprueba las variables, OAuth y `/config`, `/login` y `/score`. Guía oficial https://docs.discord.com/developers/activities/building-an-activity

## Datos
El servidor local usa SQLite para las mejores puntuaciones diarias de cuentas autenticadas. En Vercel, configura Redis para persistencia entre dispositivos y recuperación automática. Se validan la secuencia, las notas declaradas, el combo y los puntos. El servidor no puede verificar físicamente el origen de la señal.
