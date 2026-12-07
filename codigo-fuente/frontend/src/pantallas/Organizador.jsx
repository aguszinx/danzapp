// Organizador: tabla en vivo, filtros, podio y cierre de categorías.
import Dialogo from "../componentes/Dialogo.jsx";
import { Download, Eye, Trophy, Megaphone, X } from "lucide-react";
import { Fragment, useState } from "react";
import { estiloChip, estiloFiltro } from "../estilosEnLinea.js";
import { useApp } from "../contexto.js";
import ConflictosNotas from "../componentes/ConflictosNotas.jsx";
import { claveCategoria, juecesDeRutina, nombreCategoria, pesoPorcentual } from "../puntajes.js";
import { opcionesDeGrupo } from "../categorias.js";
import { aCsv, descargarArchivo, filasNotasPorJuez, filasResultados } from "../exportar.js";
import { zipAudiosMp3 } from "../audioMp3.js";
import { formatearDuracion } from "../hooks/useGrabacion.js";
export default function Organizador() {
  const {
    audios,
    busquedaOrganizador,
    categorias,
    categoriasRanking,
    criterios,
    descartarExtremos,
    errorEdicion,
    estaCompleta,
    evento,
    setEvento,
    filtroOrgEdad,
    filtroOrgEstado,
    filtroOrgEstilo,
    filtroOrgModalidad,
    formEdicion,
    guardarEdicion,
    jueces,
    mostrarAviso,
    ordenOrganizador,
    puntajes,
    ranking,
    rutinaDetalleId,
    rutinaEditando,
    rutinas,
    rutinasOrdenadas,
    setBusquedaOrganizador,
    setFiltroOrgEdad,
    setFiltroOrgEstado,
    setFiltroOrgEstilo,
    setFiltroOrgModalidad,
    setFormEdicion,
    setOrdenOrganizador,
    setPantalla,
    setRutinaDetalleId,
    setRutinaEditando,
    setRutinas,
    setConfirmacionEliminar,
    setVivoCategoria,
    setVivoModo,
    setVivoQueMostrar,
    setVivoRutinaId,
    setVivoVistaPrevia,
  } = useApp();
  const tieneAlgunPuntaje = (rutina) => jueces.some((juez) => Boolean(puntajes[juez.id]?.[rutina.id]));
  const busquedaOrgNormalizada = busquedaOrganizador.trim().toLowerCase();
  // Al abrir una rutina ya calificada, mostrar las notas guardadas (no las de la rutina anterior).
  const rutinasSaltadas = rutinasOrdenadas.filter(
    (rutina) =>
      !tieneAlgunPuntaje(rutina) &&
      rutinasOrdenadas.some((posterior) => posterior.order > rutina.order && tieneAlgunPuntaje(posterior)),
  );
  const rutinasOrg = rutinasOrdenadas.filter(
    (rutina) =>
      (filtroOrgEdad === "Todas" || rutina.edad === filtroOrgEdad) &&
      (filtroOrgEstilo === "Todos" || rutina.estilo === filtroOrgEstilo) &&
      (filtroOrgModalidad === "Todas" || rutina.modalidad === filtroOrgModalidad) &&
      (!busquedaOrgNormalizada ||
        [rutina.competitor, rutina.choreo, rutina.academy, rutina.name].some((item) =>
          item.toLowerCase().includes(busquedaOrgNormalizada),
        )),
  );
  // Al abrir una rutina ya calificada, mostrar las notas guardadas (no las de la rutina anterior).
  const primeraSaltada = rutinasSaltadas[0];
  const rutinasOrgVisibles = rutinasOrg.filter(
    (rutina) =>
      filtroOrgEstado === "Todas" ||
      (filtroOrgEstado === "Completas" ? estaCompleta(rutina) : !estaCompleta(rutina)),
  );
  const hayFiltrosOrg =
    Boolean(busquedaOrgNormalizada) ||
    filtroOrgEstado !== "Todas" ||
    filtroOrgEdad !== "Todas" ||
    filtroOrgEstilo !== "Todos" ||
    filtroOrgModalidad !== "Todas";
  const indiceEnGrupo = (indiceGrupo, nombre) => {
    let posicion = (categorias[indiceGrupo]?.items || []).findIndex((item) => item.name === nombre);
    return posicion < 0 ? categorias[indiceGrupo]?.items.length || 0 : posicion;
  };
  // Al abrir una rutina ya calificada, mostrar las notas guardadas (no las de la rutina anterior).
  // --- Rutina en escena: la mesa la envía a las tablets de los jueces ---
  const enEscenaId = evento.enEscena?.id || null;
  const rutinaEnEscena = rutinas.find((r) => r.id === enEscenaId);
  const enviarAEscena = (rutina) => {
    setEvento({ ...evento, enEscena: rutina ? { id: rutina.id, desde: new Date().toISOString() } : null });
    mostrarAviso(
      rutina ? `N.º ${rutina.order} ${rutina.competitor} en escena: enviada a los jueces` : "Escena liberada",
    );
  };
  /** La siguiente en el orden de salida que no esté cerrada ni completa. */
  const siguienteParaEscena = rutinasOrdenadas.find(
    (r) => (!rutinaEnEscena || r.order > rutinaEnEscena.order) && !r.closed && !estaCompleta(r),
  );
  const publicarRutina = (rutinaId) => {
    setVivoRutinaId(rutinaId);
    setVivoModo("Manual");
    setVivoQueMostrar("Última rutina");
    setVivoVistaPrevia("Resultados");
    setPantalla("vivo");
    mostrarAviso("Rutina lista en previsualización");
  };
  /** Lleva el podio de una categoría a la previsualización del vivo. */
  const mostrarGanadores = (categoria) => {
    if (categoria) setVivoCategoria(categoria);
    setVivoModo("Ganadores");
    setVivoQueMostrar("Podio");
    setVivoVistaPrevia("Resultados");
    setPantalla("vivo");
    mostrarAviso("Ganadores listos en previsualización");
  };
  /** Estado de la devolución de voz de un juez en una rutina (null si no hay). */
  const audioDe = (rutinaId, juezId) =>
    audios.find((audio) => audio.routine_id === rutinaId && audio.judge_id === juezId) || null;
  /** Jueces que ya calificaron la rutina pero no mandaron audio. */
  const juecesSinAudio = (rutina) =>
    jueces.filter((juez) => puntajes[juez.id]?.[rutina.id] && !audioDe(rutina.id, juez.id));
  const juecesFaltantes = (rutina) =>
    juecesDeRutina(rutina.id, jueces, puntajes).filter((juez) => !puntajes[juez.id]?.[rutina.id]);
  const idsSaltadas = new Set(rutinasSaltadas.map((rutina) => rutina.id));
  const siguienteCalificada = primeraSaltada
    ? rutinasOrdenadas.find((rutina) => rutina.order > primeraSaltada.order && tieneAlgunPuntaje(rutina))
    : undefined;
  const completasOrg = rutinasOrg.filter(estaCompleta).length;
  const descripcionFiltrosOrg = hayFiltrosOrg
    ? [
        filtroOrgEdad !== "Todas" ? filtroOrgEdad : null,
        filtroOrgEstilo !== "Todos" ? filtroOrgEstilo : null,
        filtroOrgModalidad !== "Todas" ? filtroOrgModalidad : null,
        filtroOrgEstado !== "Todas" ? filtroOrgEstado.toLowerCase() : null,
        busquedaOrgNormalizada ? `“${busquedaOrganizador.trim()}”` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "Todas las rutinas";
  const filasOrganizador = [...rutinasOrgVisibles]
    .sort((a, b) => {
      if (ordenOrganizador === "Faltantes") {
        let completaA = estaCompleta(a) ? 1 : 0;
        let completaB = estaCompleta(b) ? 1 : 0;
        if (completaA !== completaB) {
          return completaA - completaB;
        }
        return a.order - b.order;
      }
      if (ordenOrganizador === "Categoría") {
        let edadA = indiceEnGrupo(0, a.edad);
        let edadB = indiceEnGrupo(0, b.edad);
        if (edadA !== edadB) {
          return edadA - edadB;
        }
        let estiloA = indiceEnGrupo(1, a.estilo);
        let estiloB = indiceEnGrupo(1, b.estilo);
        if (estiloA !== estiloB) {
          return estiloA - estiloB;
        }
        let modalidadA = indiceEnGrupo(2, a.modalidad);
        let modalidadB = indiceEnGrupo(2, b.modalidad);
        if (modalidadA !== modalidadB) {
          return modalidadA - modalidadB;
        }
        return a.order - b.order;
      }
      return a.order - b.order;
    })
    .map((rutina) => ranking.find((fila) => fila.routine.id === rutina.id))
    .filter((rutina) => Boolean(rutina));
  /** Pide confirmación antes de cerrar (reabrir no la necesita). Avisa si quedan rutinas incompletas. */
  const confirmarCierre = (lista, titulo, cerrar) => {
    const incompletas = lista.filter((rutina) => !estaCompleta(rutina)).length;
    setConfirmacionEliminar({
      name: titulo,
      titulo: `¿Cerrar ${titulo}?`,
      detalle:
        (incompletas
          ? `Atención: ${incompletas} de ${lista.length} ${lista.length === 1 ? "rutina está incompleta" : "rutinas están incompletas"}. `
          : "") + "Los jueces no van a poder calificar ni corregir hasta que la reabras.",
      accion: "Cerrar",
      onConfirm: cerrar,
    });
  };
  /** Cierra o reabre un conjunto de rutinas (por id). */
  const cambiarCierre = (ids, cerrar, aviso) => {
    setRutinas((anterior) => anterior.map((item) => (ids.has(item.id) ? { ...item, closed: cerrar } : item)));
    mostrarAviso(aviso);
  };
  const alternarCategoriaCerrada = (rutinaElegida) => {
    const clave = claveCategoria(rutinaElegida);
    const mismaCategoria = rutinas.filter((rutina) => claveCategoria(rutina) === clave);
    const ids = new Set(mismaCategoria.map((rutina) => rutina.id));
    const nombre = nombreCategoria(rutinaElegida);
    if (mismaCategoria.every((item) => item.closed)) {
      cambiarCierre(ids, false, `Categoría ${nombre} reabierta`);
      return;
    }
    const cantidad = `${mismaCategoria.length} ${mismaCategoria.length === 1 ? "rutina" : "rutinas"}`;
    confirmarCierre(mismaCategoria, `la categoría ${nombre}`, () =>
      cambiarCierre(ids, true, `Categoría ${nombre} cerrada (${cantidad})`),
    );
  };
  // Al abrir una rutina ya calificada, mostrar las notas guardadas (no las de la rutina anterior).
  const descargarCopia = () => {
    let json = JSON.stringify(
      {
        competencia: evento,
        categorias: categorias,
        criterios: criterios,
        jueces: jueces,
        rutinas: rutinas,
        puntajes: puntajes,
      },
      null,
      2,
    );
    let archivo = new Blob([json], {
      type: "application/json",
    });
    let url = URL.createObjectURL(archivo);
    let enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = "competencia.db.json";
    enlace.click();
    URL.revokeObjectURL(url);
    mostrarAviso("Copia descargada");
  };
  /** Nombre de archivo con el nombre del evento y la fecha. */
  const nombreArchivo = (tipo) =>
    `${(evento.name || "competencia").replace(/[\\/:*?"<>|]+/g, "").trim()} - ${tipo} - ${evento.date || "sin fecha"}.csv`;
  const descargarResultados = () => {
    descargarArchivo(
      nombreArchivo("resultados"),
      aCsv(filasResultados({ ranking, categoriasRanking, criterios })),
    );
    mostrarAviso("Resultados descargados: se abren con Excel");
  };
  const descargarNotasPorJuez = () => {
    descargarArchivo(
      nombreArchivo("notas por juez"),
      aCsv(filasNotasPorJuez({ rutinasOrdenadas, criterios, jueces, puntajes })),
    );
    mostrarAviso("Notas por juez descargadas: se abren con Excel");
  };
  // Audios a MP3: se convierten en este navegador (sin FFmpeg) y se descargan en un ZIP.
  const [progresoAudios, setProgresoAudios] = useState(null); // { hechos, total } mientras convierte
  const descargarAudiosMp3 = async () => {
    setProgresoAudios({ hechos: 0, total: audios.length });
    try {
      const { zip, originales } = await zipAudiosMp3({
        audios,
        rutinas,
        jueces,
        alAvanzar: (hechos, total) => setProgresoAudios({ hechos, total }),
      });
      descargarArchivo(
        `${(evento.name || "DanzApp").replace(/[\\/:*?"<>|]+/g, "")} - audios.zip`,
        zip,
        "application/zip",
      );
      mostrarAviso(
        originales.length
          ? `Audios descargados; ${originales.length} quedaron en formato original (ver LEEME del ZIP)`
          : "Audios descargados en MP3",
      );
    } catch {
      mostrarAviso("No se pudieron convertir los audios: descargando los originales");
      location.href = "/api/export/audios.zip";
    } finally {
      setProgresoAudios(null);
    }
  };
  const avisoFueraDeOrden =
    primeraSaltada && siguienteCalificada
      ? `⚠ Calificación fuera de orden: la rutina ${primeraSaltada.order} sigue sin calificar y ya se calificó la ${siguienteCalificada.order}. Revisar orden.`
      : null;
  const incompletasOrg = rutinasOrg.length - completasOrg;
  const gruposOrganizador = (() => {
    if (ordenOrganizador !== "Categoría") {
      return [];
    }
    let secciones = [];
    filasOrganizador.forEach((fila) => {
      let etiqueta = `${fila.routine.edad} · ${fila.routine.estilo} · ${fila.routine.modalidad}`;
      let seccion = secciones.find((item) => item.label === etiqueta);
      if (seccion) {
        seccion.items.push(fila);
      } else {
        secciones.push({
          label: etiqueta,
          items: [fila],
        });
      }
    });
    return secciones;
  })();
  /** Los tres primeros de cada categoría de la selección (provisional si falta alguna nota). */
  const lideresPorCategoria = [];
  for (const rutina of rutinasOrg) {
    const clave = claveCategoria(rutina);
    if (lideresPorCategoria.some((grupo) => grupo.key === clave)) continue;
    lideresPorCategoria.push({
      key: clave,
      label: nombreCategoria(rutina),
      filas: ranking.filter((fila) => fila.category === clave && fila.rank).slice(0, 3),
    });
  }
  const limpiarFiltrosOrg = () => {
    setBusquedaOrganizador("");
    setFiltroOrgEstado("Todas");
    setFiltroOrgEdad("Todas");
    setFiltroOrgEstilo("Todos");
    setFiltroOrgModalidad("Todas");
    setOrdenOrganizador("Orden");
  };
  const alternarSeleccionCerrada = () => {
    if (!rutinasOrg.length) return;
    const ids = new Set(rutinasOrg.map((rutina) => rutina.id));
    const cantidad = rutinasOrg.length;
    if (rutinasOrg.every((rutina) => rutina.closed)) {
      cambiarCierre(ids, false, `Selección reabierta (${cantidad} rutinas)`);
      return;
    }
    confirmarCierre(rutinasOrg, `las ${cantidad} rutinas de la selección`, () =>
      cambiarCierre(ids, true, `Selección cerrada (${cantidad} rutinas)`),
    );
  };
  const ganadoresDeSeleccion = () => {
    // El podio es siempre de una categoría: la primera de la selección con resultados completos.
    const conCompletas = rutinasOrg.find((rutina) => estaCompleta(rutina));
    mostrarGanadores(
      conCompletas ? claveCategoria(conCompletas) : rutinasOrg[0] && claveCategoria(rutinasOrg[0]),
    );
  };
  const renderFilaOrganizador = (fila) => {
    let rutina = fila.routine;
    let completa = estaCompleta(rutina);
    let faltantes = juecesFaltantes(rutina);
    let asignados = juecesDeRutina(rutina.id, jueces, puntajes).length;
    let calificaron = asignados - faltantes.length;
    let progreso = asignados ? Math.round((calificaron / asignados) * 100) : 0;
    let saltada = idsSaltadas.has(rutina.id);
    return (
      <tr
        onClick={() => setRutinaDetalleId(rutina.id)}
        className={`cursor-pointer transition ${rutinaDetalleId === rutina.id ? "bg-campo" : "hover:bg-panel"} ${saltada ? "border-oro" : "border-[var(--line)]/50"} border-b`}
        style={
          saltada
            ? {
                boxShadow: "inset 0 0 0 2px rgb(var(--bd-oro))",
                background: "rgb(var(--bg-realce))",
              }
            : undefined
        }
        key={rutina.id}
      >
        <td className="py-4 font-display font-black text-[16px]">{rutina.order}</td>
        <td className="py-4">
          {/* La fila entera responde al clic; este botón da el mismo acceso con teclado. */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRutinaDetalleId(rutina.id);
            }}
            aria-pressed={rutinaDetalleId === rutina.id}
            aria-label={`Ver detalle de ${rutina.competitor}`}
            className="block text-left font-bold underline decoration-dotted underline-offset-4"
          >
            {rutina.competitor}
          </button>
          {saltada && (
            <span className="mt-1 inline-block rounded-full border border-oro bg-realce px-2 py-0.5 text-[12px] font-extrabold tracking-wider text-oro">
              SALTEADA
            </span>
          )}
          {jueces.some((juez) => puntajes[juez.id]?.[rutina.id]?.outOfOrder) && (
            <span
              title={`Calificada fuera de orden por ${jueces
                .filter((juez) => puntajes[juez.id]?.[rutina.id]?.outOfOrder)
                .map((juez) => juez.name)
                .join(", ")}`}
              className="mt-1 inline-block rounded-full border border-tenue bg-panel px-2 py-0.5 text-[12px] font-extrabold tracking-wider text-tinta-2"
            >
              FUERA DE ORDEN
            </span>
          )}
          {rutina.closed && (
            <span className="chip bg-realce text-oro border-suave mt-1 inline-block">Categoría cerrada</span>
          )}
        </td>
        <td className="py-4 text-[var(--muted)]">{rutina.choreo || "—"}</td>
        <td className="py-4 text-[var(--muted)]">{rutina.academy || "—"}</td>
        <td className="py-4">
          <div className="flex flex-wrap gap-1">
            <span className="chip" style={estiloChip("edad")}>
              {rutina.edad}
            </span>
            <span className="chip" style={estiloChip("estilo")}>
              {rutina.estilo}
            </span>
            <span className="chip" style={estiloChip("modalidad")}>
              {rutina.modalidad}
            </span>
          </div>
        </td>
        <td className="py-4">
          <p className="font-bold text-[12px]">
            {calificaron}/{asignados}
            {" jueces"}
          </p>
          <div className="mt-1.5 h-1.5 w-[110px] overflow-hidden rounded-full bg-realce">
            <div
              className="h-full rounded-full bg-oro"
              style={{
                width: `${progreso}%`,
              }}
            />
          </div>
          {completa ? (
            <p
              className="mt-1.5 text-[12px] font-extrabold"
              style={{
                color: "rgb(var(--fg-exito))",
              }}
            >
              Completa
            </p>
          ) : (
            <p className="mt-1.5 text-[12px] font-bold text-oro">
              {"Falta: "}
              {faltantes.map((item) => item.name).join(", ") || "—"}
            </p>
          )}
          {juecesSinAudio(rutina).length > 0 && (
            <p className="mt-1 text-[12px] font-bold text-tenue">
              {"Sin audio: "}
              {juecesSinAudio(rutina)
                .map((item) => item.name)
                .join(", ")}
            </p>
          )}
        </td>
        <td className="py-4 font-display font-black text-[18px]">{fila.total.toFixed(2) + "%"}</td>
        <td className="py-4 font-display font-black text-[16px]">
          {fila.rank ? `${fila.rank}º` : "—"}
          {fila.rank && !completa && (
            <span className="block font-body text-[12px] font-bold text-oro">provisional</span>
          )}
          {fila.rank && fila.tied && (
            <span className="block font-body text-[12px] font-bold text-tenue">empate</span>
          )}
        </td>
        <td onClick={(e) => e.stopPropagation()} className="py-4">
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => enviarAEscena(enEscenaId === rutina.id ? null : rutina)}
              aria-pressed={enEscenaId === rutina.id}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold border ${enEscenaId === rutina.id ? "btn-gold" : "btn-secondary border-[var(--line)]"}`}
            >
              {enEscenaId === rutina.id ? "● En escena" : "A escena"}
            </button>
            <button
              onClick={() => publicarRutina(rutina.id)}
              className="rounded-full btn-gold px-3.5 py-1.5 text-[12px] font-bold flex items-center gap-1"
            >
              <Megaphone size={12} />
              {" Publicar"}
            </button>
            <button
              onClick={() => alternarCategoriaCerrada(rutina)}
              className="rounded-full border border-[var(--line)] btn-secondary px-3.5 py-1.5 text-[12px] font-bold"
            >
              {rutina.closed ? "Reabrir categoría" : "Cerrar categoría"}
            </button>
          </div>
        </td>
      </tr>
    );
  }; // Al abrir una rutina ya calificada, mostrar las notas guardadas (no las de la rutina anterior).
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between gap-4 items-end">
        <div>
          <p className="text-[12px] font-extrabold tracking-[0.16em] uppercase text-oro">
            Control en vivo · mesa organizadora
          </p>
          <h1 className="font-display text-[38px] sm:text-[48px] leading-[0.9] tracking-tight font-black mt-1">
            ¿Quién lidera ahora?
          </h1>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={ganadoresDeSeleccion}
            className="rounded-full btn-secondary px-5 py-3 font-bold text-[13px] flex items-center gap-2"
          >
            <Trophy size={16} /> {" Mostrar ganadores en vivo"}
          </button>
          <button
            onClick={descargarResultados}
            className="rounded-full btn-gold px-5 py-3 font-bold text-[13px] flex items-center gap-2"
          >
            <Download size={16} />
            {" Resultados (Excel)"}
          </button>
          <button
            onClick={descargarNotasPorJuez}
            className="rounded-full btn-secondary px-5 py-3 font-bold text-[13px] flex items-center gap-2"
          >
            <Download size={16} />
            {" Notas por juez (Excel)"}
          </button>
          <button
            onClick={descargarAudiosMp3}
            disabled={!audios.length || progresoAudios !== null}
            title="Convierte las devoluciones a MP3 (para WhatsApp) y las descarga en un ZIP"
            className="rounded-full btn-secondary px-5 py-3 font-bold text-[13px] flex items-center gap-2 disabled:opacity-60"
          >
            <Download size={16} />
            {progresoAudios
              ? ` Convirtiendo ${progresoAudios.hechos} de ${progresoAudios.total}…`
              : ` Audios MP3 (ZIP${audios.length ? `, ${audios.length}` : ""})`}
          </button>
          <button
            onClick={descargarCopia}
            title="Copia completa de los datos en formato JSON"
            className="rounded-full btn-secondary px-5 py-3 font-bold text-[13px] flex items-center gap-2"
          >
            <Download size={16} />
            {" Copia de datos"}
          </button>
        </div>
      </div>
      <ConflictosNotas />
      <div className="rounded-[20px] border border-[var(--line)] bg-[var(--card)] p-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px]">
          <span className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro mr-2">
            En escena
          </span>
          {rutinaEnEscena ? (
            <b>{`N.º ${rutinaEnEscena.order} · ${rutinaEnEscena.competitor}${rutinaEnEscena.choreo ? ` «${rutinaEnEscena.choreo}»` : ""}`}</b>
          ) : (
            <span className="text-tenue">ninguna: los jueces siguen su orden</span>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {siguienteParaEscena && (
            <button
              onClick={() => enviarAEscena(siguienteParaEscena)}
              className="rounded-full btn-gold px-4 py-2 text-[12px] font-bold"
            >
              {`Pasar a N.º ${siguienteParaEscena.order} ${siguienteParaEscena.competitor}`}
            </button>
          )}
          {rutinaEnEscena && (
            <button
              onClick={() => enviarAEscena(null)}
              className="rounded-full btn-secondary px-4 py-2 text-[12px] font-bold"
            >
              Liberar escena
            </button>
          )}
        </div>
      </div>
      {avisoFueraDeOrden && (
        <div
          role="alert"
          className="rounded-[16px] border border-oro bg-realce px-4 py-3 text-[13px] font-bold text-oro"
        >
          {avisoFueraDeOrden}
          {rutinasSaltadas.length > 1 && (
            <span>
              {" · "}
              {rutinasSaltadas.length}
              {" rutinas salteadas en total."}
            </span>
          )}
        </div>
      )}
      <div>
        <p className="mb-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
          {hayFiltrosOrg ? "Líderes por categoría · " + descripcionFiltrosOrg : "Líderes por categoría"}
        </p>
        <div className="space-y-3">
          {lideresPorCategoria.map((grupo) => (
            <div key={grupo.key}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] font-extrabold text-oro">{grupo.label}</p>
                <button
                  onClick={() => mostrarGanadores(grupo.key)}
                  className="rounded-full btn-secondary px-3 py-1.5 text-[12px] font-bold flex items-center gap-1"
                >
                  <Trophy size={12} />
                  {" Podio al vivo"}
                </button>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 mt-2">
                {grupo.filas.map((fila, indice) => (
                  <div
                    className="rounded-[20px] bg-[var(--card)] border border-[var(--line)] p-4 flex gap-3 items-center shadow-[var(--shadow-soft)]"
                    key={fila.routine.id}
                  >
                    <span className="text-[28px]">
                      {["\uD83E\uDD47", "\uD83E\uDD48", "\uD83E\uDD49"][indice]}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display font-bold leading-tight truncate text-[15px]">
                        {fila.routine.name}
                      </p>
                      <p className="text-[12px] text-[var(--muted)]">
                        {fila.routine.academy}
                        {" · "}
                        {fila.total.toFixed(2)}%{!fila.complete && " · provisional"}
                      </p>
                    </div>
                  </div>
                ))}
                {grupo.filas.length === 0 && (
                  <p className="text-[13px] font-bold text-tenue">Todavía sin notas.</p>
                )}
              </div>
            </div>
          ))}
          {lideresPorCategoria.length === 0 && (
            <p className="text-[13px] font-bold text-tenue">Sin rutinas en esta selección.</p>
          )}
        </div>
      </div>
      <section className="rounded-[24px] bg-[var(--card)] border border-[var(--line)] p-5 sm:p-7 shadow-[var(--shadow-soft)] overflow-hidden">
        <div className="flex justify-between flex-wrap gap-2">
          <h2 className="font-display text-[18px] font-bold">
            Tabla en vivo · clic en una rutina para ver el detalle
          </h2>
          <span className="pill bg-realce border-suave text-oro">Actualización instantánea</span>
        </div>
        <div className="mt-5 rounded-[20px] border border-[var(--line)] bg-panel p-4 sm:p-5">
          <label className="sr-only" htmlFor="org-search">
            Buscar en Organizador
          </label>
          <input
            id="org-search"
            type="search"
            placeholder="Buscar por competidor, coreo o academia…"
            value={busquedaOrganizador}
            onChange={(e) => setBusquedaOrganizador(e.target.value)}
            className="input-warm w-full px-4 py-3 text-[14px]"
          />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {["Todas", "Completas", "Incompletas"].map((item) => (
                <button
                  onClick={() => setFiltroOrgEstado(item)}
                  className="rounded-full px-4 py-2 text-[12px] font-extrabold border"
                  style={estiloFiltro(filtroOrgEstado === item)}
                  key={item}
                >
                  {item}
                </button>
              ))}
            </div>
            <p className="text-[12px] font-bold">
              <span
                style={{
                  color: "rgb(var(--fg-exito))",
                }}
              >
                {completasOrg}
                {" completas"}
              </span>{" "}
              <span className="text-[var(--muted)]">·</span>{" "}
              <span
                style={{
                  color: "rgb(var(--fg-oro))",
                }}
              >
                {incompletasOrg}
                {" incompletas"}
              </span>
            </p>
          </div>
          <p className="mt-5 text-[12px] font-extrabold uppercase tracking-[0.16em] text-oro">
            Filtros por categoría · se combinan entre sí
          </p>
          <div className="grid gap-4 mt-3 sm:grid-cols-3">
            <div>
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                Edad
              </p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {["Todas", ...opcionesDeGrupo(categorias, rutinas, "edad")].map((item) => (
                  <button
                    onClick={() => setFiltroOrgEdad(item)}
                    className="rounded-full px-3 py-2 text-[12px] font-bold border"
                    style={estiloFiltro(filtroOrgEdad === item)}
                    key={item}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                Estilo
              </p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {["Todos", ...opcionesDeGrupo(categorias, rutinas, "estilo")].map((item) => (
                  <button
                    onClick={() => setFiltroOrgEstilo(item)}
                    className="rounded-full px-3 py-2 text-[12px] font-bold border"
                    style={estiloFiltro(filtroOrgEstilo === item)}
                    key={item}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                Modalidad
              </p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {["Todas", ...opcionesDeGrupo(categorias, rutinas, "modalidad")].map((item) => (
                  <button
                    onClick={() => setFiltroOrgModalidad(item)}
                    className="rounded-full px-3 py-2 text-[12px] font-bold border"
                    style={estiloFiltro(filtroOrgModalidad === item)}
                    key={item}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
              Ordenar vista por:
            </p>
            <div
              role="group"
              aria-label="Ordenar vista del organizador por"
              className="flex flex-wrap gap-1.5"
            >
              {["Orden", "Categoría", "Faltantes"].map((item) => (
                <button
                  onClick={() => setOrdenOrganizador(item)}
                  aria-pressed={ordenOrganizador === item}
                  className="rounded-full px-4 py-2 text-[12px] font-extrabold border"
                  style={estiloFiltro(ordenOrganizador === item)}
                  key={item}
                >
                  {item}
                </button>
              ))}
            </div>
            <button
              onClick={alternarSeleccionCerrada}
              disabled={!rutinasOrg.length}
              className="rounded-full btn-secondary px-4 py-2 text-[12px] font-bold disabled:opacity-40"
            >
              {rutinasOrg.every((rutina) => rutina.closed) ? "Reabrir selección" : "Cerrar selección"}
            </button>
            <button
              onClick={limpiarFiltrosOrg}
              className="rounded-full px-4 py-2 text-[12px] font-bold text-oro hover:bg-realce"
            >
              Limpiar filtros
            </button>
          </div>
          {hayFiltrosOrg && (
            <p role="status" className="mt-3 text-[12px] font-bold text-oro">
              {"Selección activa: "}
              {descripcionFiltrosOrg}
              {" · "}
              {rutinasOrgVisibles.length} {rutinasOrgVisibles.length === 1 ? "rutina" : "rutinas"}
              {" visibles"}
            </p>
          )}
          {ordenOrganizador === "Categoría" && (
            <p role="status" className="mt-3 text-[12px] font-bold text-tenue">
              {"Agrupado por Edad > Estilo > Modalidad. El número de orden de cada rutina no cambia."}
            </p>
          )}
        </div>
        {filasOrganizador.length === 0 ? (
          <div className="mt-6 rounded-[18px] border border-[var(--line)] bg-panel p-6 text-center">
            <p className="font-bold text-[14px]">Sin resultados para estos filtros</p>
            <button
              onClick={limpiarFiltrosOrg}
              className="mt-3 rounded-full btn-gold px-5 py-2.5 text-[12px] font-bold"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto mt-5">
            <table className="w-full min-w-[920px] text-[13px]">
              <thead>
                <tr className="text-left border-b border-[var(--line)]">
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Orden
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Competidor
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Coreo
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Academia
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Categorías
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Progreso
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Total
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Puesto
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordenOrganizador === "Categoría"
                  ? gruposOrganizador.map((seccion) => (
                      <Fragment key={seccion.label}>
                        <tr className="bg-realce">
                          <td
                            colSpan={9}
                            className="py-3 px-3 text-center text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                          >
                            {"— "}
                            {seccion.label}
                            {" —"}
                          </td>
                        </tr>
                        {seccion.items.map((item) => renderFilaOrganizador(item))}
                      </Fragment>
                    ))
                  : filasOrganizador.map((fila) => renderFilaOrganizador(fila))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[12px] text-[var(--muted)] mt-4">
          Fórmula: por criterio, (promedio − mínimo) / (máximo − mínimo) × peso %; el total es la suma, sobre
          100, redondeada a dos decimales
          {descartarExtremos ? " · con 4 notas o más se descarta una mínima y una máxima por criterio" : ""}
          {evento.tiebreak === "tecnico"
            ? " · empates: se desempata por criterio, de mayor a menor peso"
            : " · los totales iguales comparten puesto"}
          .
        </p>
      </section>
      <div>
        <section className="rounded-[24px] bg-tarjeta text-tinta p-6 sm:p-7 shadow-[var(--shadow-soft)] border border-[var(--line)]">
          <h2 className="font-display text-[20px] font-bold tracking-tight">
            {"Detalle · "}
            {ranking.find((fila) => fila.routine.id === rutinaDetalleId)?.routine.name}
          </h2>
          <p className="text-tenue text-[12px] mt-1">
            Desglose por juez × criterio. La puntuación ciega solo se revela acá, en mesa.
          </p>
          <div className="overflow-x-auto mt-5">
            <table className="w-full min-w-[520px] text-[13px]">
              <thead>
                <tr className="text-left border-b border-[var(--line)]">
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-tenue">
                    Juez
                  </th>
                  {criterios.map((criterio) => (
                    <th
                      className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-tenue"
                      key={criterio.id}
                    >
                      {criterio.name}
                      <span className="block text-[12px] font-normal text-apagado normal-case tracking-normal">
                        {Math.round(pesoPorcentual(criterio, criterios))} %
                      </span>
                    </th>
                  ))}
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-tenue">
                    Devolución de voz
                  </th>
                </tr>
              </thead>
              <tbody>
                {juecesDeRutina(rutinaDetalleId, jueces, puntajes).map((juez) => {
                  let nota = puntajes[juez.id]?.[rutinaDetalleId];
                  return (
                    <tr className="border-b border-[var(--line)]/50" key={juez.id}>
                      <td className="py-3 font-bold">
                        {juez.name}
                        {juez.retired && (
                          <span className="block text-[12px] font-normal text-tenue">retirado</span>
                        )}
                      </td>
                      {criterios.map((criterio) => (
                        <td className="py-3" key={criterio.id}>
                          {nota ? (
                            <b className="font-display text-[14px]">
                              {Number(nota.values[criterio.id] ?? 0).toFixed(criterio.decimals ? 1 : 0)}
                            </b>
                          ) : (
                            <span className="text-apagado">—</span>
                          )}
                        </td>
                      ))}
                      <td className="py-2 text-[12px] text-tenue min-w-[220px]">
                        {(() => {
                          const audio = audioDe(rutinaDetalleId, juez.id);
                          if (!audio) return nota ? <b className="text-oro">Sin audio</b> : "—";
                          if (!audio.complete)
                            return `Llegando… ${audio.chunks} ${audio.chunks === 1 ? "parte" : "partes"} (${formatearDuracion(audio.seconds)})`;
                          return (
                            <span className="flex items-center gap-2">
                              <audio
                                controls
                                preload="none"
                                src={`/api/audio/file?routine=${encodeURIComponent(rutinaDetalleId)}&judge=${encodeURIComponent(juez.id)}&v=${encodeURIComponent(audio.updated_at)}`}
                                className="h-8 w-[170px]"
                              >
                                <track kind="captions" />
                              </audio>
                              {formatearDuracion(audio.seconds)}
                            </span>
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-5 flex gap-2 flex-wrap">
            <button
              onClick={() => publicarRutina(rutinaDetalleId)}
              className="rounded-full btn-gold px-6 py-3 font-bold text-[13px]"
            >
              Publicar en vivo
            </button>
            <button
              onClick={() => setPantalla("vivo")}
              className="rounded-full btn-secondary px-6 py-3 font-bold text-[13px] flex items-center gap-2"
            >
              <Eye size={16} />
              {" Ver pantalla"}
            </button>
          </div>
        </section>
        {rutinaEditando && (
          <Dialogo
            onCerrar={() => setRutinaEditando(null)}
            aria-label="Editar participante"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-[24px] bg-tarjeta p-6 sm:p-7 shadow-2xl border border-[var(--line)]">
              <div className="flex justify-between items-start gap-3">
                <h3 className="font-display text-[22px] font-black">Editar participante</h3>
                <button
                  aria-label="Cancelar edición"
                  onClick={() => setRutinaEditando(null)}
                  className="p-2 rounded-full btn-secondary"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 mt-5">
                <div>
                  <label
                    htmlFor="org-editar-nombre-del-competidor"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Nombre del competidor *
                  </label>
                  <input
                    id="org-editar-nombre-del-competidor"
                    value={formEdicion.competitor}
                    onChange={(e) =>
                      setFormEdicion({
                        ...formEdicion,
                        competitor: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1 text-[14px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="org-editar-nombre-de-la-coreo"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Nombre de la coreo (opcional)
                  </label>
                  <input
                    id="org-editar-nombre-de-la-coreo"
                    value={formEdicion.choreo}
                    onChange={(e) =>
                      setFormEdicion({
                        ...formEdicion,
                        choreo: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1 text-[14px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="org-editar-academia"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Academia
                  </label>
                  <input
                    id="org-editar-academia"
                    value={formEdicion.academy}
                    onChange={(e) =>
                      setFormEdicion({
                        ...formEdicion,
                        academy: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1 text-[14px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="org-editar-orden"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Orden
                  </label>
                  <input
                    id="org-editar-orden"
                    type="number"
                    min={1}
                    max={rutinas.length}
                    value={formEdicion.order}
                    onChange={(e) =>
                      setFormEdicion({
                        ...formEdicion,
                        order: Number(e.target.value),
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1 text-[14px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="org-editar-edad"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Edad
                  </label>
                  <select
                    id="org-editar-edad"
                    value={formEdicion.edad}
                    onChange={(e) =>
                      setFormEdicion({
                        ...formEdicion,
                        edad: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1 text-[14px]"
                  >
                    {categorias[0].items.map((item) => (
                      <option key={item.id}>{item.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="org-editar-estilo"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Estilo
                  </label>
                  <select
                    id="org-editar-estilo"
                    value={formEdicion.estilo}
                    onChange={(e) =>
                      setFormEdicion({
                        ...formEdicion,
                        estilo: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1 text-[14px]"
                  >
                    {categorias[1].items.map((item) => (
                      <option key={item.id}>{item.name}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="org-editar-modalidad"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Modalidad
                  </label>
                  <select
                    id="org-editar-modalidad"
                    value={formEdicion.modalidad}
                    onChange={(e) =>
                      setFormEdicion({
                        ...formEdicion,
                        modalidad: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1 text-[14px]"
                  >
                    {categorias[2].items.map((item) => (
                      <option key={item.id}>{item.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              {errorEdicion && (
                <p role="alert" className="mt-3 text-[13px] font-bold text-oro">
                  {errorEdicion}
                </p>
              )}
              <div className="flex gap-2 mt-6">
                <button
                  onClick={() => setRutinaEditando(null)}
                  className="flex-1 rounded-full btn-secondary py-3 font-bold text-[13px]"
                >
                  Cancelar
                </button>
                <button
                  onClick={guardarEdicion}
                  className="flex-1 rounded-full btn-gold py-3 font-bold text-[13px]"
                >
                  Guardar
                </button>
              </div>
            </div>
          </Dialogo>
        )}
      </div>
    </div>
  );
}
