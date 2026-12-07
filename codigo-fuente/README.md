# DanzApp — código fuente

Un servidor Go guarda el evento en SQLite y sirve la página web incluida en el ejecutable. Los audios se exportan en MP3 desde el navegador de la mesa, sin programas externos.

```
codigo-fuente/
├── main.go, store.go      Servidor HTTP y base SQLite (con pruebas en *_test.go)
├── tls.go                 HTTPS local: CA propia en la carpeta del programa y certificado de la red
├── audio.go               Devoluciones de voz: subida por fragmentos, archivos en audios/ y ZIP
├── paginas/               Asistente para instalar el certificado (/instalar) y prueba de micrófono
├── web/                   Página ya compilada (la genera el frontend; no editar a mano)
└── frontend/              Código fuente de la página (React + Vite + Tailwind)
    ├── index.html
    ├── herramientas/verificar-contexto.mjs
    └── src/
        ├── main.jsx               Punto de entrada
        ├── App.jsx                Estado de la app; lo comparte con las pantallas por contexto
        ├── contexto.js            AppContext y useApp()
        ├── constantes.js          Valores iniciales (categorías, criterios, evento)
        ├── puntajes.js            Puntaje, ranking por categoría, jueces retirados y validación de criterios (con pruebas)
        ├── categorias.js          Renombrar categorías (y sus rutinas) y opciones de filtro (con pruebas)
        ├── envioNotas.js          Envío de notas de la tablet, borradores y notas guardadas sin conexión (con pruebas)
        ├── exportar.js            Planillas CSV para Excel: resultados y notas por juez (con pruebas)
        ├── xlsx.js                Leer y escribir .xlsx sin librerías (con pruebas)
        ├── importacion.js         Plantilla e importación de participantes desde Excel (con pruebas)
        ├── subidaAudio.js         Cola de fragmentos de audio en IndexedDB y reintentos (con pruebas)
        ├── sincronizacion.js      Formato del estado y fusión de cambios concurrentes (con pruebas)
        ├── proyeccion.js          HTML de la ventana de proyección pública
        ├── estilosEnLinea.js      Estilos de chips y filtros
        ├── estilos.css            Tailwind, fuentes locales, estilos propios y modo día
        ├── hooks/
        │   ├── useSincronizacion.js   Lectura cada 2 s y guardado con reintentos
        │   ├── useNotasPendientes.js  Reenvío de las notas que la tablet guardó sin conexión
        │   ├── useGrabacion.js        Devolución por voz (micrófono)
        │   └── useArrastreRutinas.js  Reordenar rutinas arrastrando
        ├── pantallas/             Una por pestaña: Admin (2), Rutinas, PlanillaJuez,
        │                          ConfiguracionVivo, ProyeccionVivo, Organizador
        └── componentes/           Encabezado, navegación, diálogos, aviso, banner
```

## Cómo funciona

- **Organizador** (`http://127.0.0.1:3000/`, solo desde la misma computadora): edita todo. Cada cambio se
  guarda con `PUT /api/state`. Si mientras tanto un juez mandó una nota, el servidor responde 409 y la
  página relee y fusiona los cambios (`sincronizacion.js`), sin pisar la nota del juez.
- **Tablet del juez** (`http://<ip>:3000/juez/<código>`): ve solo su planilla (`GET /api/judge/<código>`)
  y envía notas con `POST /api/judge/<código>`. El servidor valida el rango, los decimales y si la
  categoría está cerrada.
- La página lee el servidor cada 2 segundos, así que los cambios aparecen solos en todas las pantallas.

## Requisitos

- Go 1.26 (`go.mod`)
- Node.js 20 o más nuevo, solo para modificar la página

## Modificar la página

```bash
cd frontend
npm install              # una sola vez
npm run verificar        # ESLint + chequeo del contexto + pruebas
npm run build            # genera ../web (lo que se incluye en el ejecutable)
```

Para desarrollar con recarga automática, dejá corriendo el servidor Go en el puerto 3000 y en otra
consola corré `npm run dev`. Vite redirige `/api` al servidor.

Si una pantalla necesita un valor nuevo de `App`, agregalo al objeto `contexto` de `App.jsx`.
`npm run verificar` avisa si una pantalla pide un nombre que no existe.

## Compilar el programa

```bash
cd frontend && npm run build && cd ..
go test .
GOOS=linux GOARCH=amd64 go build -o ../danzapp-linux .
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -o ../DanzApp.exe .
```

Usá `go test .` y no `./...`: este último también entra en `frontend/node_modules`.

## Modo día

El botón ☀️/🌙 del encabezado agrega o quita la clase `dia` en `<html>`, y la elección se guarda en el
navegador. Los colores del modo día están en el bloque `MODO DIA` de `estilos.css`. Los colores de los
estilos en línea usan variables CSS (`--bg-*`, `--fg-*`, `--bd-*`), definidas para los dos temas en ese
mismo bloque.

## Menú de desarrollador

El usuario y la clave no están en el código. Se guardan en `desarrollador.json`, en la carpeta del
programa (no se sube al repositorio), con la clave como hash. Para crearlo o cambiarlo:

```bash
./danzapp-linux -clave-desarrollador usuario:clave
```

Sin ese archivo, el menú de desarrollador queda desactivado.

## Archivos que no van al repositorio

`danzapp.db*` (datos del evento), `audios/`, `danzapp-ca.key` y `danzapp-ca.crt` (certificado
HTTPS propio de cada computadora), `desarrollador.json`, los ejecutables y `node_modules/`.
Ver `.gitignore`.

## Exportación de audios MP3

La conversión a MP3 la hace el navegador de la mesa (ver «Audios en MP3» más abajo); los originales se conservan en la carpeta `audios`.

## Audios en MP3

El botón «Audios MP3 (ZIP)» del Organizador convierte las devoluciones a MP3 (mono, 96 kbit/s) en el
navegador de la mesa, con la librería `@breezystack/lamejs` (LGPL-3.0) incluida en la página, así que
no hace falta FFmpeg ni en Windows ni en Linux. Si un audio no se puede convertir, va en su formato
original y el ZIP trae un `LEEME` que lo explica. La ruta del servidor `/api/export/audios.zip` sigue
disponible: usa FFmpeg si está junto al ejecutable y, si no, entrega los originales.

## Mesa desde otro dispositivo

Desde otro dispositivo de la red, la mesa solo se usa por HTTPS (`https://<IP>:3443`): si se entra por
HTTP, el servidor redirige solo, y el PIN no se acepta por HTTP. Ese dispositivo tiene que tener instalado
el certificado de DanzApp (asistente en `/instalar`). Las planillas de los jueces funcionan por HTTP o HTTPS.
