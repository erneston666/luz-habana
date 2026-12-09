# Luz Habana

Web instalable para consultar el último estado reportado de los circuitos de La Habana. Incluye historial de 24 horas y siete días, favoritos locales, mapa por municipio y ubicación, avisos con enlaces a la fuente y pronóstico solar.

## Abrir en iPhone

Abre la dirección HTTPS en Safari y elige **Compartir → Añadir a pantalla de inicio**. Si aparece **Abrir como app web**, déjalo activado. Los favoritos y el último historial recibido se guardan en el dispositivo. La app consulta avisos nuevos mientras está abierta.

## Ejecutar desde el código fuente

Con Node.js 22 o posterior:

```sh
npm start
```

La app se abre en `http://localhost:4173`. Para probarla desde otro equipo en la misma red, ejecuta `LUZ_HABANA_HOST=0.0.0.0 npm start` y usa la dirección de red impresa. Para instalarla en iPhone y activar la geolocalización, usa el sitio HTTPS publicado.

`npm run build` genera el módulo Worker en `dist/server/index.js`. El proceso local y el despliegue usan el mismo Worker. Los únicos servicios externos que consulta son los orígenes públicos de ¿Hay Luz? y Open-Meteo.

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
