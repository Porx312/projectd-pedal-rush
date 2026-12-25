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
1. En https://discord.com/developers/applications crea una aplicación. Activa Activities en Settings para escritorio/web y usa el Entry Point predeterminado Launch. En OAuth2 añade una URI de redirección como https://127.0.0.1. Usa el flujo de autorización del SDK con identify.
2. Despliega este directorio con el Dockerfile, por ejemplo en Dokploy. Configura CLIENT_ID y CLIENT_SECRET de la aplicación como variables del servidor. Nunca publiques el secreto en el cliente. Asigna un dominio HTTPS al puerto 3000 y monta un volumen persistente con permisos de escritura para el usuario node en /data. Usa una instancia.
3. En Activities > URL Mappings mapea / al dominio del servicio, sin https://. Configura la instalación en servidor con applications.commands e instala la app desde su enlace en tu servidor de pruebas. Usa la cuenta de desarrollador o un usuario autorizado de prueba y activa el modo desarrollador de Discord. Abre el lanzador en el chat de texto y selecciona la actividad. Antes de distribuirla al resto del servidor revisa las condiciones de publicación de Discord.
4. Si aparece «Práctica local» o «Sin conexión», la cuenta no está sincronizada. Comprueba las variables, OAuth y las rutas /config, /login y /score. Guía oficial https://docs.discord.com/developers/activities/building-an-activity

## Jugar
Activa el volante con un botón. Calibra soltando ambos pedales al principio y pisando cada uno por separado. Mantén el gas un segundo para jugar o repetir y suéltalo durante la cuenta atrás. También puedes pulsar Jugar. Pisa cuando la nota alcance su recuadro y mantén las largas. Teclas A/D o táctil como alternativa. Si Discord restringe Gamepad API, prueba un mapeador local que traduzca freno y gas a A/D. No todos los dispositivos o clientes exponen los ejes. No hay puente USB dentro de Discord.
## Datos
SQLite guarda ID de Discord, última puntuación y récord. Sesión en memoria de una hora. El cliente calcula la puntuación y el servidor comprueba cuenta y rango. Pensado para juego casual de confianza, sin protección contra manipulación de puntos. Para eliminar datos borra la fila de scores por id y los datos del sitio en el dispositivo.
