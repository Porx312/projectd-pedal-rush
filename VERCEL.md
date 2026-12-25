# Pedal Rush en Vercel

La raíz de Vercel debe ser la raíz del repositorio. La configuración sirve los archivos compilados de public y envía /config, /login y /score a discord-api.js. El servidor de Docker con SQLite sigue siendo independiente. Si modificas activity.js, ejecuta npm ci y npm run build y sube también public/app.js y public/index.html (la versión del script se actualiza al compilar).

- Abre la URL directamente para practicar sin configurar variables. El récord se guarda en el navegador.
- Para Discord añade CLIENT_ID y CLIENT_SECRET en las variables privadas de Vercel, configura el dominio en URL Mappings y vuelve a desplegar. La cuenta se usa al abrir el juego desde Discord.
- Para sincronizar resultados entre dispositivos añade UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN de una base Redis de Upstash con permisos de escritura. También se admiten KV_REST_API_URL y KV_REST_API_TOKEN. Sin estas variables los resultados se guardan en el dispositivo. Las sesiones de Redis caducan en una hora.
- /config indica la configuración detectada. No devuelve secretos. La marca persistent indica presencia de las variables de almacenamiento, no una prueba de conectividad.
