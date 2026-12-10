# Luz Habana

Web instalable para consultar el estado reportado de los circuitos eléctricos de La Habana. Incluye historial de 24 horas y siete días, favoritos, mapa por municipio y ubicación y pronóstico solar.

## Usar en iPhone

Abre [Luz Habana](https://luzhabana.erne95dev.dpdns.org/) en Safari y elige **Compartir → Añadir a pantalla de inicio**. Si aparece **Abrir como app web**, déjalo activado. Tras la primera carga, puedes abrir la app y consultar los datos descargados sin conexión.

Los favoritos, el historial, el mapa y la configuración solar se guardan en IndexedDB en el navegador. Safari administra ese almacenamiento y puede eliminarlo. La ubicación se usa en el dispositivo para buscar el circuito. Cada navegador o dominio tiene su propio almacenamiento.

## Ejecutar localmente

Con Node.js 22 y npm:

```sh
npm ci
npm start
```

`npm start` exporta la web estática con Expo Router, genera el service worker y abre `http://localhost:4173`. `npm run serve` sirve una compilación ya generada. `npm run typecheck` y `npm test` verifican tipos y lógica de avisos.

El diseño se basa en el `docs/DESIGN.md` de Contalismo, revisión `0fec7f0`. El proyecto implementa sus tokens Clean UI con NativeWind, Lucide y Plus Jakarta Sans.

## Desplegar

`npm run build` genera `dist/`. El `deploy/Dockerfile` empaqueta esa carpeta y el servidor. El archivo Compose conecta el servicio a la red `edge` y `deploy/luz-habana.caddy` define el host HTTPS. Usa una etiqueta de imagen de la revisión que despliegues mediante `LUZ_HABANA_IMAGE`.

El contenedor sirve los archivos estáticos y reenvía el feed y el catálogo del mismo origen a ¿Hay Luz? mediante solicitudes de lectura. El contenedor no tiene base de datos, volúmenes de datos ni caché de avisos. El navegador consulta Open-Meteo directamente con las coordenadas fijas de La Habana.

## Ingeniería inversa de HayLuz v17.5.0

El APK suministrado tiene SHA-256 `02adb88ccfcf7d286a0bbd37411f986d29ad9be269027376729c76be27c3740a`. El análisis estático con REA 6.8.0 y JADX 0.7.1 identificó el paquete `com.tgregexalarm`, versión 17.5.0, con 477 clases y 385 entradas de recursos según el proveedor. El análisis no ejecutó el APK.

| Hallazgo | Evidencia |
| --- | --- |
| El manifiesto anuncia servicios de monitoreo, alarmas, widgets y pantallas de circuitos, paneles, batería y factura. | REA `ev_e9b0c92dd627c0e5cd05ff4af2280025ab2a72ba5b06b4adf07eb798caad89ba` |
| `FeedReply.parse` procesa páginas con `epoch`, `seq`, `more` y `reset`. Cada aviso tiene ID y revisión. La evidencia por circuito distingue `on`, `off` y `dropped`. | REA `ev_de07ddc1def5436b21c8be51d35c955e173a73b1b80810aa74776000834e2851` |
| Los traspasos identifican los circuitos de destino, cuándo se observaron y si son parciales. | REA `ev_9e9baa41df4f188a20d4c5122ebe221110cce4a92ed7ae0be19581c3a863b06c` |
| La lectura HTTP de `/api/v1/feed/hab` devolvió los avisos sin credenciales. Se verificó la paginación con `since` hasta una respuesta con `more: false`. | [Feed público](https://hl.dmcaribe.com/api/v1/feed/hab) |
| El catálogo público anuncia 248 circuitos, entre ellos 223 con polígonos y 18 con puntos. Sus límites son aproximados. | [Catálogo de provincias](https://hl.dmcaribe.com/api/v1/provinces) · [OpenStreetMap](https://www.openstreetmap.org/copyright) |

La web interpreta `dropped` como «Sin confirmación» y muestra el aviso correspondiente. La consulta se identifica como un estado reportado y los tramos posteriores a la cobertura quedan como «Sin datos». La búsqueda por calle o reparto usa las descripciones del catálogo. Los favoritos se guardan en el navegador y la ubicación se compara con los polígonos en el dispositivo.

La implementación web es propia y usa los datos públicos de las fuentes mencionadas. El APK incluye avisos de licencia de dependencias de Bluetooth. No se comprobó una licencia general para redistribuir la aplicación Android. Las alarmas de Android, la integración Bluetooth, la factura y las funciones sociales quedan fuera de esta versión web.
