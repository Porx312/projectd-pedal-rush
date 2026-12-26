# Pedal Rush en Vercel

La raíz de Vercel debe ser la raíz del repositorio. La configuración sirve los archivos compilados de public y envía /config, /login y /score a discord-api.js. El servidor de Docker con SQLite sigue siendo independiente. Si modificas activity.js, ejecuta npm ci y npm run build y sube también public/app.js y public/index.html (la versión del script se actualiza al compilar).

- Abre la URL directamente para practicar sin configurar variables. El récord se guarda en el navegador.
- Para Discord añade CLIENT_ID y CLIENT_SECRET en las variables privadas de Vercel, configura el dominio en URL Mappings y vuelve a desplegar. La cuenta se usa al abrir el juego desde Discord.
- En Activities > URL Mappings mapea `/` a `projectd-pedal-rush.vercel.app`. Activa Activities y deja Launch. En Installation activa Guild Install y User Install. `/config` incluye `setup` con el estado público de Activities e instalación.
- Para sincronizar resultados entre dispositivos añade UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN de una base Redis de Upstash con permisos de escritura. También se admiten KV_REST_API_URL y KV_REST_API_TOKEN. Sin estas variables los resultados se guardan en el dispositivo. Las sesiones de Redis caducan en una hora.
- /config indica la configuración detectada. No devuelve secretos. La marca persistent indica presencia de las variables de almacenamiento, no una prueba de conectividad.

## Publicación automática en el canal de la partida

En el Developer Portal de la misma app activa Guild Install con los scopes bot y applications.commands, y User Install con applications.commands. Autoriza Ver canal, Enviar mensajes, Insertar enlaces y Leer el historial de mensajes. Si el bot ya estaba instalado sin esos permisos, revisa su rol y los permisos del canal, y vuelve a instalar la app. En hilos también necesita Enviar mensajes en hilos. No se requiere Administrador. El dueño puede aplicar esa instalación desde https://projectd-pedal-rush.vercel.app/admin. La publicación automática sigue limitada a canales de servidor: en una instalación solo de cuenta la Activity puede abrirse, pero el bot no publica el marcador.

Guarda el token de Bot de esa app como DISCORD_BOT_TOKEN en Vercel (Production, Sensitive) y vuelve a desplegar. No es el Client Secret. No lo incluyas en Git ni en el cliente. No se configura ningún ID de canal. Comprueba que /config devuelva autoResults en true y vuelve a abrir la actividad desde un canal del servidor. Prueba primero en un servidor privado.

El jugador puede desactivar la casilla de publicación antes de terminar. La práctica web y los mensajes privados no publican. El servidor comprueba identidad OAuth, app, participación e instancia activa y utiliza el canal devuelto por Discord. La tarjeta del modo y día UTC se actualiza al terminar una ronda. Indica el último jugador, su cuadrícula y las cinco mejores puntuaciones. Si la tarjeta ya no está entre los 100 mensajes recientes, se inicia otra. No hay envío programado a medianoche. Sin base compartida, dos llegadas simultáneas pueden sobrescribirse. Es un marcador casual, no verificado contra trampas.
