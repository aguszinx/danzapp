# DanzApp

Sistema de puntuación en vivo para competencias de danza. Una computadora (la **mesa organizadora**) corre un servidor; cada **juez** califica desde su tablet por Wi-Fi local; el público ve el ranking en una **proyección**. No depende de Internet ni de servicios externos: un solo ejecutable, una base SQLite y una carpeta.

[![CI](https://github.com/aguszinx/danzapp/actions/workflows/ci.yml/badge.svg)](https://github.com/aguszinx/danzapp/actions/workflows/ci.yml)

| Mesa organizadora | Planilla del juez (tablet) | Ranking en vivo |
|---|---|---|
| ![Configuración](docs/capturas/01-configuracion.jpg) | ![Planilla del juez](docs/capturas/03-planilla-juez-tablet.jpg) | ![Organizador](docs/capturas/05-organizador-ranking.jpg) |

## El problema

En una competencia los jueces anotan en papel, alguien transcribe a una planilla y recién después se conocen los resultados. Eso es lento, propenso a errores y no deja auditar quién puso qué nota. Además, en los teatros el Wi-Fi es malo o no hay Internet, así que una solución en la nube no sirve.

## La solución

- **Todo en red local.** La mesa es el servidor; las tablets abren un enlace (o un QR) por juez. Sin cuentas, sin nube.
- **Puntuación ciega.** Cada juez ve solo su planilla. El servidor valida rango, decimales y si la categoría está cerrada.
- **Tolerante a fallas de red.** Si se corta el Wi-Fi, la tablet guarda las notas en el dispositivo y las reenvía sola al volver.
- **Ranking al instante.** Total ponderado por criterio, descarte de nota máxima/mínima, empates y desempate técnico, por categoría.
- **Devoluciones por voz.** El juez graba un audio por rutina; se sube en fragmentos de 5 s y la mesa los exporta en MP3 (ZIP por academia).
- **Operación real de evento.** Rutina «en escena» enviada a las tablets, carga de notas desde la mesa si una tablet falla, resolución de notas en conflicto, importación de participantes desde Excel, exportación de resultados y diagnóstico («Verificar todo»).

## Cómo funciona

```
 Tablet juez 1 ─┐      HTTP :3000 / HTTPS :3443        ┌─ Proyección pública
 Tablet juez 2 ─┼──────────►  Servidor Go  ◄────────────┤
 Tablet juez N ─┘          (un solo binario)            └─ Mesa organizadora
                                  │
                         SQLite (danzapp.db) + audios/
```

- **Backend: Go** (`net/http` de la librería estándar) + **SQLite** vía `modernc.org/sqlite`, que es Go puro: compila para Windows y Linux sin CGO y sin instalar nada. La página web va **embebida en el ejecutable** (`go:embed`).
- **Frontend: React 18 + Vite + Tailwind.** Lee el estado cada 2 s; cada cambio de la mesa se guarda con `PUT /api/state`.
- **Concurrencia sin pisar notas.** El estado tiene versión. Si un juez envió una nota mientras la mesa editaba, el servidor responde `409` y el cliente fusiona los cambios (`sincronizacion.js`) en vez de sobrescribir.
- **Seguridad pensada para una LAN.** La mesa solo se administra desde `127.0.0.1`; desde otro equipo exige PIN y **solo por HTTPS**, con freno contra fuerza bruta. Cada juez accede con un código aleatorio propio. La app genera su propia CA y firma certificados **solo para IPs privadas** (necesario para que el navegador permita el micrófono). El menú de desarrollador usa un archivo local con la clave hasheada; nada sensible está en el código.

## Estructura del repositorio

```
.
├── README.md              Este archivo
├── LEEME.txt              Guía para quien opera el evento (va junto al ejecutable)
├── docs/capturas/         Capturas de la app funcionando
└── codigo-fuente/
    ├── *.go               Servidor, base, HTTPS, audio, acceso, conflictos, diagnóstico (+ *_test.go)
    ├── paginas/           Asistente de certificado (/instalar) y prueba de micrófono
    ├── web/               Frontend compilado que se embebe en el binario
    ├── frontend/          Código React (src/, pruebas *.test.js)
    └── README.md          Guía técnica detallada para desarrollar
```

Datos de cada evento (`*.db`, `audios/`), certificados, `desarrollador.json` y ejecutables **no se versionan** (ver `.gitignore`).

## Correr el proyecto

Requisitos: Go 1.26+ y, solo para modificar la interfaz, Node.js 20+.

```bash
cd codigo-fuente
go run .                         # abre http://127.0.0.1:3000/ (mesa) y HTTPS en :3443
```

Compilar los ejecutables de distribución:

```bash
cd codigo-fuente/frontend && npm ci && npm run build && cd ..
GOOS=linux   GOARCH=amd64               go build -o ../danzapp-linux .
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -o ../DanzApp.exe .
```

Uso en el evento: conectar la mesa y las tablets a la misma red, en *Configuración / Admin* crear los jueces y abrir en cada tablet su enlace o QR. Detalle completo en [`LEEME.txt`](LEEME.txt); guía técnica en [`codigo-fuente/README.md`](codigo-fuente/README.md).

## Pruebas

```bash
cd codigo-fuente && go test .                 # backend
cd codigo-fuente/frontend && npm run verificar # ESLint + chequeo de contexto + pruebas
```

Resultado actual: **26/26 pruebas de Go y 36/36 de frontend pasan**, lint sin errores. Lo que cubren:

| Área | Qué se verifica |
|---|---|
| Notas y persistencia | Validación de rango y decimales, categoría cerrada, la nota sobrevive al reinicio, una nota inválida no se guarda, escrituras con versión vieja se rechazan |
| Concurrencia | Conflicto tablet/mesa se conserva para elegir, la tablet se bloquea mientras la mesa carga su nota, fusión de cambios sin perder notas |
| Seguridad | Mesa remota exige PIN y HTTPS, cambio de PIN cierra sesiones, fuerza bruta frenada, host ajeno rechazado, la tablet no accede a la administración, el juez no ve notas ajenas, CA firma solo IPs privadas |
| Cálculo | Total ponderado, descarte máx/mín, empates (1, 1, 3), desempate técnico, jueces retirados, ranking por categoría |
| Audio | Fragmentos en orden, nueva toma reemplaza, cola con reintentos, ZIP sin FFmpeg |
| Excel | Lectura/escritura `.xlsx` sin librerías, plantilla de importación, CSV compatible con Excel |
| Diagnóstico | Solo registra fallas reales, recupera *panics*, «Verificar todo» |

Además se hizo una **prueba de punta a punta** con el binario compilado: se crearon dos jueces y dos rutinas, un juez calificó desde la vista de tablet (768×1024), confirmó la nota y el ranking de la mesa se actualizó con el total ponderado (77,78 %). Las capturas de arriba y de [`docs/capturas`](docs/capturas) son de esa corrida. GitHub Actions vuelve a correr todas las pruebas en cada push.

![Confirmación de notas](docs/capturas/04-confirmacion-nota.jpg)

## Estado y límites conocidos

- Versión de prueba, usada en red local. **Todavía no se probó en una tablet física ni en Windows real** (el binario de Windows se compila de forma cruzada).
- El estado se sincroniza por *polling* cada 2 s: simple y robusto en Wi-Fi malo; con cientos de clientes convendría pasar a SSE/WebSocket.
- El bundle del frontend supera 500 kB (incluye el codificador MP3); se podría dividir con `import()` dinámico.

## Dependencias de terceros

La conversión a MP3 usa `@breezystack/lamejs` (LGPL-3.0), incluida en la página compilada.
