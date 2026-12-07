// Planilla del juez: en la computadora del organizador ("Vista Juez") y en la tablet (/juez/<código>).
// El juez recorre las rutinas en orden, pone una nota por criterio y la envía.
import Dialogo from "../componentes/Dialogo.jsx";
import { ChevronLeft, ChevronRight, Lock, Mic, Pause, Play, Search, Square, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { escucharSubidas } from "../subidaAudio.js";
import { formatearDuracion, motivoSinGrabacion } from "../hooks/useGrabacion.js";
import { iniciarDiagnostico, marcarConexion } from "../diagnostico.js";
import { useApp } from "../contexto.js";
import { enviarNotaJuez, guardarBorrador, superponerPendientes, leerPendientes } from "../envioNotas.js";
import { pesoPorcentual, totalSobre100 } from "../puntajes.js";
export default function PlanillaJuez() {
  const [errorEnvio, setErrorEnvio] = useState(""); // motivo por el que la mesa no aceptó la nota
  const [confirmando, setConfirmando] = useState(false); // tarjeta "Confirmá tus notas"
  const [busqueda, setBusqueda] = useState("");
  const [avisoEscena, setAvisoEscena] = useState(null); // rutina que la mesa mandó a escena mientras el juez calificaba otra
  const ultimaEscenaRef = useRef(null);
  const {
    codigoJuez,
    evento,
    categorias,
    criterios,
    descartarExtremos,
    jueces,
    rutinas,
    puntajes,
    setPuntajes,
    rutinasOrdenadas,
    rutinaActual,
    juezActual,
    puntajeGuardado,
    juezSeleccionadoId,
    setJuezSeleccionadoId,
    indiceRutina,
    setIndiceRutina,
    notasEnCurso,
    setNotasEnCurso,
    revisarTodo,
    setRevisarTodo,
    mostrarAviso,
    sincronizacion,
    grabacion,
    notasPendientes,
  } = useApp();
  const {
    estadoGrabacion,
    grabando,
    duracion,
    audioUrl,
    errorGrabacion,
    nivelMicrofono,
    textoEstadoGrabacion,
    empezarGrabacion,
    tomaActual,
    pausarGrabacion,
    reanudarGrabacion,
    detenerGrabacion,
    borrarGrabacion,
    reiniciarTrasEnvio,
  } = grabacion;
  /** Criterios que el juez todavía no tocó en esta rutina. */
  const criteriosSinNota = criterios.filter((criterio) => typeof notasEnCurso[criterio.id] !== "number");
  // Estado de la subida de audios (partes guardadas en este dispositivo que faltan llegar a la mesa).
  const [subidas, setSubidas] = useState({ pendientes: {}, errores: [] });
  useEffect(() => escucharSubidas(setSubidas), []);
  const partesPendientes = Object.values(subidas.pendientes).reduce((total, n) => total + n, 0);
  const erroresAudio = subidas.errores;
  const duracionMaxima = formatearDuracion(evento.audioMaxSeconds || 150);
  // Avisar antes de cerrar la página si queda audio sin llegar a la mesa o se está grabando.
  useEffect(() => {
    if (!partesPendientes && !grabando) return undefined;
    const avisarAlCerrar = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", avisarAlCerrar);
    return () => window.removeEventListener("beforeunload", avisarAlCerrar);
  }, [partesPendientes, grabando]);
  // Si el juez cambia de rutina mientras graba, la grabación se cierra (queda para la rutina anterior).
  useEffect(() => {
    if (grabando && tomaActual && rutinaActual && tomaActual.routineId !== rutinaActual.id)
      detenerGrabacion();
  }, [rutinaActual?.id]);
  // Diagnóstico (solo tablet): estado y errores para el informe de la mesa.
  const estadoDiagnosticoRef = useRef({});
  const trabadoDesdeRef = useRef(null);
  estadoDiagnosticoRef.current = {
    notasPendientes: notasPendientes.pendientes.length,
    audiosPendientes: partesPendientes,
    puedeGrabar: !motivoSinGrabacion(),
    motivoSinGrabar: motivoSinGrabacion(),
    trabadoSeg: trabadoDesdeRef.current ? Math.round((Date.now() - trabadoDesdeRef.current) / 1000) : 0,
  };
  useEffect(() => iniciarDiagnostico(codigoJuez, () => estadoDiagnosticoRef.current), []);
  // Notas trabadas: la tablet tiene conexión con la mesa pero sus notas pendientes no llegan.
  useEffect(() => {
    if (!codigoJuez) return;
    marcarConexion(!sincronizacion.errorCarga);
    const trabada = notasPendientes.pendientes.length > 0 && !sincronizacion.errorCarga;
    if (!trabada) trabadoDesdeRef.current = null;
    else if (!trabadoDesdeRef.current) trabadoDesdeRef.current = Date.now();
  });
  // Rutina en escena: si el juez no está en medio de una calificación, la planilla va sola a esa
  // rutina; si está calificando otra, se le avisa sin interrumpir.
  const enEscenaId = evento.enEscena?.id || null;
  useEffect(() => {
    if (!enEscenaId || enEscenaId === ultimaEscenaRef.current || !juezActual) return;
    ultimaEscenaRef.current = enEscenaId;
    const indice = rutinasOrdenadas.findIndex((r) => r.id === enEscenaId);
    if (indice < 0 || rutinasOrdenadas[indice].id === rutinaActual?.id) return;
    if (puntajes[juezActual.id]?.[enEscenaId]) return; // ya la calificó
    const ocupado = grabando || confirmando || (Object.keys(notasEnCurso).length > 0 && !puntajeGuardado);
    if (ocupado) setAvisoEscena(rutinasOrdenadas[indice]);
    else {
      setIndiceRutina(indice);
      setAvisoEscena(null);
      mostrarAviso(`La mesa envió a escena N.º ${rutinasOrdenadas[indice].order}`);
    }
  }, [enEscenaId, juezActual?.id]);
  // La mesa está cargando la nota de este juez para esta rutina (vence a los 10 minutos).
  const cargaMesa = evento.cargaMesa;
  const bloqueadaPorMesa = Boolean(
    codigoJuez &&
    cargaMesa &&
    cargaMesa.judgeId === juezActual?.id &&
    cargaMesa.routineId === rutinaActual?.id &&
    Date.now() - new Date(cargaMesa.desde).getTime() < 10 * 60 * 1000,
  );
  /** La próxima rutina que le toca a este juez según el orden de salida. */
  const rutinaEsperada = juezActual
    ? rutinasOrdenadas.find((rutina) => !rutina.closed && !puntajes[juezActual.id]?.[rutina.id])
    : undefined;
  /** Calificar esta rutina saltea otras que siguen pendientes antes que ella. */
  const fueraDeOrden = Boolean(
    rutinaActual && rutinaEsperada && !puntajeGuardado && rutinaActual.order > rutinaEsperada.order,
  );
  /** Total de este juez solo (sin descarte), para la tarjeta de confirmación. */
  const totalPropio = totalSobre100(notasEnCurso, criterios);
  const textoBusqueda = busqueda.trim().toLowerCase();
  const resultadosBusqueda = textoBusqueda
    ? rutinasOrdenadas
        .filter((rutina) =>
          [String(rutina.order), rutina.competitor, rutina.choreo, rutina.academy].some((campo) =>
            String(campo || "")
              .toLowerCase()
              .includes(textoBusqueda),
          ),
        )
        .slice(0, 8)
    : [];
  const irARutina = (rutina) => {
    setIndiceRutina(rutinasOrdenadas.findIndex((item) => item.id === rutina.id));
    setBusqueda("");
    setConfirmando(false);
  };
  const problemasPendientes = notasPendientes.problemas.map(({ rutinaId, motivo }) => {
    const rutina = rutinas.find((r) => r.id === rutinaId);
    return `N.º ${rutina?.order ?? "?"} ${rutina?.competitor ?? ""}: ${motivo}`;
  });
  const rutinasCalificadasPorJuez = juezActual
    ? rutinasOrdenadas.filter((rutina) => puntajes[juezActual.id]?.[rutina.id]).length
    : 0;
  /** Envía las notas de la rutina actual y pasa a la siguiente. */
  const enviarPuntaje = async () => {
    const { enviandoRef } = sincronizacion;
    if (!juezActual || !rutinaActual || rutinaActual.closed || !sincronizacion.datosListos) return;
    if (criteriosSinNota.length || enviandoRef.current || sincronizacion.guardadoBloqueado()) return;
    enviandoRef.current = true;
    setConfirmando(false);
    const notas = {};
    for (const criterio of criterios) notas[criterio.id] = Number(notasEnCurso[criterio.id]);
    const conAudio = Boolean(audioUrl);
    const orden = {
      out_of_order: fueraDeOrden,
      scheduled_order: rutinaEsperada?.order ?? rutinaActual.order,
      actual_order: rutinaActual.order,
    };
    let aviso = conAudio ? "Puntaje enviado; el audio se sigue subiendo a la mesa" : "Puntaje enviado";
    try {
      if (codigoJuez) {
        // Tablet: el servidor valida y guarda solo la nota de este juez.
        const cuerpo = { routine_id: rutinaActual.id, values: notas, ...orden };
        const resultado = await enviarNotaJuez(codigoJuez, cuerpo);
        if (resultado.estado === "rechazada") {
          throw Error(
            resultado.status === 423
              ? "La mesa está cargando tu nota para esta rutina. Esperá a que termine."
              : resultado.motivo.includes("cerrada")
                ? "La categoría de esta rutina está cerrada. Pedile al organizador que la reabra."
                : `La mesa no aceptó la nota: ${resultado.motivo}. Avisale al organizador.`,
          );
        }
        if (resultado.estado === "sin-red") {
          // Sin conexión: la nota queda en la tablet y se envía sola al volver la red.
          const guardada = notasPendientes.encolar(juezActual.id, {
            ...cuerpo,
            queued: true,
            expected_values: puntajeGuardado && !puntajeGuardado.pending ? puntajeGuardado.values : null,
          });
          if (!guardada)
            throw Error(
              "Sin conexión, y la tablet no pudo guardar la nota. No cierres esta página y volvé a intentarlo.",
            );
          setPuntajes(superponerPendientes(puntajes, leerPendientes(codigoJuez)));
          aviso = "Sin conexión: la nota quedó guardada en la tablet y se enviará sola";
        } else {
          setPuntajes(puntajesConNota(notas));
        }
        guardarBorrador(codigoJuez, rutinaActual.id, null);
      } else {
        // Organizador: se guarda el estado completo con la nota nueva.
        const nuevosPuntajes = puntajesConNota(notas);
        const estado = {
          event: evento,
          categories: categorias,
          criteria: criterios,
          discard: descartarExtremos,
          judges: jueces,
          routines: rutinas,
          scores: nuevosPuntajes,
        };
        const seMostroFusion = await sincronizacion.encolarGuardado(JSON.stringify(estado));
        if (!seMostroFusion) setPuntajes(nuevosPuntajes);
      }
    } catch (error) {
      if (codigoJuez) setErrorEnvio(error.message);
      enviandoRef.current = false;
      return;
    }
    setErrorEnvio("");
    mostrarAviso(aviso);
    enviandoRef.current = false;
    reiniciarTrasEnvio();
    // Seguir con la próxima rutina pendiente (o la siguiente en la lista si no queda ninguna).
    const siguiente = rutinasOrdenadas.findIndex(
      (rutina) => rutina.id !== rutinaActual.id && !rutina.closed && !puntajes[juezActual.id]?.[rutina.id],
    );
    if (siguiente >= 0) setIndiceRutina(siguiente);
    else if (indiceRutina < rutinasOrdenadas.length - 1) setIndiceRutina(indiceRutina + 1);
  };

  /** Puntajes con la nota de este juez para la rutina actual. */
  const puntajesConNota = (notas) => ({
    ...puntajes,
    [juezActual.id]: {
      ...(puntajes[juezActual.id] || {}),
      [rutinaActual.id]: {
        values: notas,
        comment: "",
        outOfOrder: fueraDeOrden,
        scheduledOrder: rutinaEsperada?.order ?? rutinaActual.order,
        actualOrder: rutinaActual.order,
      },
    },
  });

  /** Botón "Enviar y pasar a la siguiente". */
  const alEnviar = () => {
    if (!juezActual || !rutinaActual) return;
    if (rutinaActual.closed) {
      mostrarAviso("La categoría de esta rutina está cerrada");
      return;
    }
    if (criteriosSinNota.length) {
      mostrarAviso(`Falta poner la nota de ${criteriosSinNota.map((c) => c.name).join(", ")}`);
      return;
    }
    if (!codigoJuez && grabando) {
      detenerGrabacion();
      mostrarAviso("Detené la grabación para enviarla junto al puntaje");
      return;
    }
    setConfirmando(true); // tarjeta de confirmación con el resumen de las notas
  };
  return (
    <div className="w-full">
      <div className="w-full flex flex-wrap items-center justify-between gap-3">
        <span className="text-[12px] font-extrabold tracking-[0.14em] uppercase text-oro">
          Planilla del juez
        </span>
      </div>
      <div className="mt-4 w-full">
        <div className="w-full">
          <label
            htmlFor="planilla-soy-el-juez"
            className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]"
          >
            Soy el Juez:
          </label>
          <select
            id="planilla-soy-el-juez"
            disabled={Boolean(codigoJuez)}
            value={juezSeleccionadoId}
            onChange={(e) => {
              setJuezSeleccionadoId(e.target.value);
              setIndiceRutina(0);
              borrarGrabacion();
              setConfirmando(false);
            }}
            className="input-warm mt-2 w-full px-4 py-3.5 font-display font-bold text-[16px]"
          >
            {jueces
              .filter((juez) => !juez.retired || juez.id === juezActual?.id)
              .map((juez) => (
                <option value={juez.id} key={juez.id}>
                  {codigoJuez ? juez.name : [juez.name, " · /juez/", juez.code]}
                </option>
              ))}
          </select>
          {notasPendientes.pendientes.length > 0 && (
            <p
              role="status"
              className="mt-3 rounded-[14px] border border-oro bg-realce px-4 py-3 text-[13px] font-bold text-oro"
            >
              {notasPendientes.pendientes.length === 1
                ? "1 nota guardada en la tablet, esperando conexión para enviarse."
                : `${notasPendientes.pendientes.length} notas guardadas en la tablet, esperando conexión para enviarse.`}
            </p>
          )}
          {problemasPendientes.length > 0 && (
            <div
              role="alert"
              className="mt-3 rounded-[14px] border border-peligro bg-realce px-4 py-3 text-[13px] font-bold text-oro"
            >
              <div className="flex items-start justify-between gap-2">
                <p>La mesa no aceptó estas notas guardadas sin conexión. Avisale al organizador:</p>
                <button
                  aria-label="Cerrar aviso"
                  onClick={notasPendientes.descartarProblemas}
                  className="p-1 rounded-full hover:bg-panel shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
              <ul className="mt-2 list-disc pl-5 font-medium">
                {problemasPendientes.map((texto) => (
                  <li key={texto}>{texto}</li>
                ))}
              </ul>
            </div>
          )}
          {rutinasOrdenadas.length > 0 && (
            <div className="relative mt-4">
              <label htmlFor="buscar-rutina" className="sr-only">
                Buscar rutina
              </label>
              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-tenue" />
              <input
                id="buscar-rutina"
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar rutina por número, nombre o academia"
                className="input-warm w-full pl-11 pr-4 py-3 text-[14px]"
              />
              {textoBusqueda && (
                <div className="absolute z-30 left-0 right-0 mt-1 rounded-[16px] border border-[var(--line)] bg-hondo shadow-2xl overflow-hidden">
                  {resultadosBusqueda.map((rutina) => (
                    <button
                      onClick={() => irARutina(rutina)}
                      className="w-full text-left px-4 py-3 border-b border-[var(--line)] hover:bg-realce flex justify-between gap-3"
                      key={rutina.id}
                    >
                      <span className="min-w-0">
                        <b>{`N.º ${rutina.order} · ${rutina.competitor}`}</b>
                        <span className="block text-[12px] text-tenue truncate">
                          {[rutina.choreo && `«${rutina.choreo}»`, rutina.academy]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="text-[12px] font-extrabold shrink-0 text-oro">
                        {rutina.closed
                          ? "Cerrada"
                          : juezActual && puntajes[juezActual.id]?.[rutina.id]
                            ? "✓ Calificada"
                            : "● Por calificar"}
                      </span>
                    </button>
                  ))}
                  {resultadosBusqueda.length === 0 && (
                    <p className="px-4 py-3 text-[13px] text-tenue">No hay rutinas con ese texto.</p>
                  )}
                </div>
              )}
            </div>
          )}
          {rutinasCalificadasPorJuez >= rutinasOrdenadas.length &&
          rutinasOrdenadas.length > 0 &&
          !revisarTodo ? (
            <div className="mt-6 rounded-[20px] bg-panel border border-[var(--line)] p-6 text-center">
              <div className="text-[48px]">🏆</div>
              <h2 className="font-display text-[22px] font-black mt-2">¡Completaste todas las rutinas!</h2>
              <p className="text-[13px] text-oro mt-1">
                {"Gracias, "}
                {juezActual?.name}. Tu puntaje quedó guardado.
              </p>
              <button
                onClick={() => {
                  setRevisarTodo(true);
                  setIndiceRutina(0);
                }}
                className="mt-4 rounded-full btn-secondary px-6 py-3 font-bold text-[13px]"
              >
                Revisar desde el inicio
              </button>
            </div>
          ) : rutinasOrdenadas.length === 0 ? (
            <div className="mt-6 rounded-[20px] bg-realce border border-suave p-6 text-center font-bold text-oro">
              Aún no hay rutinas. Agregalas en Configuración.
            </div>
          ) : (
            rutinaActual && (
              <>
                <div className="mt-5 rounded-[22px] bg-panel text-tinta p-5 border border-[var(--line)]">
                  <div className="flex justify-between text-[12px] font-extrabold tracking-[0.12em] uppercase">
                    <span className="text-oro">
                      {"Rutina "}
                      {indiceRutina + 1}
                      {" de "}
                      {rutinasOrdenadas.length}
                    </span>
                    <span className={puntajeGuardado ? "text-oro" : "text-tenue"}>
                      {rutinaActual.id === enEscenaId && (
                        <span className="text-oro-claro mr-2">● En escena</span>
                      )}
                      {puntajeGuardado ? "✓ Ya calificada" : "● Por calificar"}
                    </span>
                  </div>
                  <p className="mt-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-tenue">
                    {"N.º "}
                    {rutinaActual.order}
                  </p>
                  <h2 className="font-display text-[30px] mt-1 leading-[0.95] font-black tracking-tight">
                    {rutinaActual.competitor}
                  </h2>
                  <p className="text-tenue text-[13px] mt-1">
                    {[rutinaActual.choreo && `«${rutinaActual.choreo}»`, rutinaActual.academy]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    <span className="chip bg-realce text-tinta-2 border-suave">{rutinaActual.edad}</span>
                    <span className="chip btn-gold border-transparent">{rutinaActual.estilo}</span>
                    <span className="chip bg-realce text-tinta-2 border-suave">{rutinaActual.modalidad}</span>
                  </div>
                  <div className="h-1.5 bg-realce rounded-full mt-5 overflow-hidden">
                    <div
                      className="h-full bg-oro transition-all"
                      style={{
                        width: `${((indiceRutina + 1) / rutinasOrdenadas.length) * 100}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="flex gap-2 mt-4">
                  <button
                    onClick={() => setIndiceRutina(Math.max(0, indiceRutina - 1))}
                    disabled={indiceRutina === 0}
                    className="flex-1 rounded-full border border-[var(--line)] py-3 font-bold text-[13px] disabled:opacity-40 flex items-center justify-center gap-1 btn-secondary"
                  >
                    <ChevronLeft size={16} />
                    {" Anterior"}
                  </button>
                  <button
                    onClick={() => setIndiceRutina(Math.min(rutinasOrdenadas.length - 1, indiceRutina + 1))}
                    disabled={indiceRutina === rutinasOrdenadas.length - 1}
                    className="flex-1 rounded-full border border-[var(--line)] py-3 font-bold text-[13px] disabled:opacity-40 flex items-center justify-center gap-1 btn-secondary"
                  >
                    {"Siguiente "}
                    <ChevronRight size={16} />
                  </button>
                </div>
                {avisoEscena && avisoEscena.id !== rutinaActual.id && (
                  <div
                    role="alert"
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-oro-claro bg-realce px-4 py-3 text-[13px] font-bold text-oro-claro"
                  >
                    <span>{`La mesa envió a escena N.º ${avisoEscena.order} ${avisoEscena.competitor}. Terminá esta cuando quieras.`}</span>
                    <span className="flex gap-2">
                      <button
                        onClick={() => {
                          irARutina(avisoEscena);
                          setAvisoEscena(null);
                        }}
                        className="rounded-full btn-gold px-3 py-1.5 text-[12px] font-bold"
                      >
                        Ir ahora
                      </button>
                      <button
                        onClick={() => setAvisoEscena(null)}
                        aria-label="Cerrar aviso"
                        className="rounded-full btn-secondary px-2 py-1.5"
                      >
                        <X size={14} />
                      </button>
                    </span>
                  </div>
                )}
                {fueraDeOrden && (
                  <div
                    role="status"
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-oro bg-realce px-4 py-3 text-[13px] font-bold text-oro"
                  >
                    <span>
                      {`Fuera de orden: tu próxima en la lista es N.º ${rutinaEsperada.order} (${rutinaEsperada.competitor}). Podés calificar esta igual.`}
                    </span>
                    <button
                      onClick={() => irARutina(rutinaEsperada)}
                      className="rounded-full btn-secondary px-3 py-1.5 text-[12px] font-bold"
                    >
                      {`Ir a N.º ${rutinaEsperada.order}`}
                    </button>
                  </div>
                )}
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
                  <div className="space-y-6 mt-6 min-w-0">
                    {criterios.map((criterio) => {
                      let sinNota = typeof notasEnCurso[criterio.id] !== "number";
                      let valor = sinNota ? (criterio.min + criterio.max) / 2 : notasEnCurso[criterio.id];
                      let paso = criterio.decimals ? 0.1 : 1;
                      const poner = (numero) =>
                        setNotasEnCurso((anteriores) => ({ ...anteriores, [criterio.id]: numero }));
                      return (
                        <div key={criterio.id}>
                          <div className="flex justify-between items-baseline">
                            <span className="font-display font-bold text-[16px]">{criterio.name}</span>
                            <span className="text-[12px] font-extrabold uppercase tracking-wider text-[var(--muted)]">
                              Peso {Math.round(pesoPorcentual(criterio, criterios))} %{" · "}
                              {criterio.min}–{criterio.max}
                            </span>
                          </div>
                          {sinNota && (
                            <p className="mt-1 text-[12px] font-bold text-oro">
                              Sin nota: tocá o deslizá la barra
                            </p>
                          )}
                          <div className="flex gap-3 items-center mt-3">
                            <input
                              type="range"
                              min={criterio.min}
                              max={criterio.max}
                              step={paso}
                              value={valor}
                              aria-label={`Nota de ${criterio.name}`}
                              onChange={(e) => poner(Number(e.target.value))}
                              // Un toque sin mover la barra también pone la nota (onChange no se dispara).
                              onPointerUp={(e) => sinNota && poner(Number(e.currentTarget.value))}
                              className="flex-1 slider-warm"
                              style={sinNota ? { opacity: 0.45 } : undefined}
                            />
                            <input
                              type="number"
                              min={criterio.min}
                              max={criterio.max}
                              step={paso}
                              value={sinNota ? "" : valor}
                              placeholder="—"
                              aria-label={`Nota de ${criterio.name} (número)`}
                              onChange={(e) => {
                                if (e.target.value === "") return;
                                let ingresado = Number(e.target.value);
                                if (!criterio.decimals) {
                                  ingresado = Math.round(ingresado);
                                }
                                ingresado = Math.max(criterio.min, Math.min(criterio.max, ingresado));
                                poner(ingresado);
                              }}
                              className="input-warm w-[72px] px-2 py-2.5 text-center font-display font-black text-[20px]"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {
                    <section
                      aria-label="Devolución por voz"
                      className="mt-7 lg:mt-6 min-w-0 rounded-[20px] border border-[var(--line)] bg-panel p-4 sm:p-5 lg:p-6"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 font-display text-[17px] font-bold">
                          <Volume2 size={18} className="text-oro" />
                          {" Devolución por voz"}
                        </h3>
                        <span
                          aria-live="polite"
                          className={`rounded-full px-3 py-1 text-[12px] font-extrabold ${estadoGrabacion === "recording" ? "bg-oro text-sobre-oro" : estadoGrabacion === "ready" ? "bg-exito-fondo text-exito" : "bg-realce text-oro"}`}
                        >
                          {textoEstadoGrabacion}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] text-tenue">
                        {"Grabá tu devolución para "}
                        {rutinaActual.competitor}. Cortar pausa el mismo archivo; reanudar sigue grabando en
                        ese mismo archivo.
                      </p>
                      <div className="mt-4 flex items-end justify-between gap-3">
                        <div className="flex h-10 items-end gap-1" aria-hidden="true">
                          {[14, 22, 10, 28, 18, 32, 12, 24, 16, 30, 20, 26].map((item, indice) => (
                            <span
                              className={`w-1.5 rounded-full ${estadoGrabacion === "recording" ? "bg-oro animate-pulse" : "bg-realce"}`}
                              style={{
                                height:
                                  estadoGrabacion === "recording"
                                    ? `${Math.max(8, Math.min(36, item * (0.4 + nivelMicrofono / 100)))}px`
                                    : `${item}px`,
                              }}
                              key={indice}
                            />
                          ))}
                        </div>
                        <p
                          className="font-display text-[28px] font-black tabular-nums text-oro"
                          aria-label={`Duración ${duracion}`}
                        >
                          {duracion}
                        </p>
                      </div>
                      {errorGrabacion && (
                        <p
                          role="alert"
                          className="mt-3 rounded-[12px] border border-suave bg-realce px-3 py-2 text-[12px] font-bold text-oro"
                        >
                          {errorGrabacion}
                        </p>
                      )}
                      {estadoGrabacion === "idle" || estadoGrabacion === "error" ? (
                        <button
                          onClick={() => empezarGrabacion(rutinaActual.id, juezActual.id)}
                          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full btn-gold py-4 text-[15px] font-extrabold"
                        >
                          <Mic size={18} />
                          {" Grabar voz"}
                        </button>
                      ) : estadoGrabacion === "recording" ? (
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          <button
                            onClick={pausarGrabacion}
                            className="flex items-center justify-center gap-2 rounded-full btn-secondary py-3.5 text-[13px] font-bold"
                          >
                            <Pause size={16} />
                            {" Pausar / Cortar"}
                          </button>
                          <button
                            onClick={detenerGrabacion}
                            className="flex items-center justify-center gap-2 rounded-full bg-oro py-3.5 text-[13px] font-extrabold text-sobre-oro"
                          >
                            <Square size={15} />
                            {" Detener"}
                          </button>
                        </div>
                      ) : estadoGrabacion === "paused" ? (
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          <button
                            onClick={reanudarGrabacion}
                            className="flex items-center justify-center gap-2 rounded-full btn-gold py-3.5 text-[13px] font-extrabold"
                          >
                            <Play size={16} />
                            {" Reanudar"}
                          </button>
                          <button
                            onClick={detenerGrabacion}
                            className="flex items-center justify-center gap-2 rounded-full btn-secondary py-3.5 text-[13px] font-bold"
                          >
                            <Square size={15} />
                            {" Detener"}
                          </button>
                        </div>
                      ) : (
                        <div className="mt-4 space-y-3">
                          {audioUrl && (
                            <audio controls={true} src={audioUrl} className="w-full accent-oro">
                              <track kind="captions" />
                            </audio>
                          )}
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={borrarGrabacion}
                              className="rounded-full btn-secondary py-3 text-[13px] font-bold"
                            >
                              Borrar grabación
                            </button>
                            <button
                              onClick={() => empezarGrabacion(rutinaActual.id, juezActual.id)}
                              className="rounded-full btn-gold py-3 text-[13px] font-extrabold"
                            >
                              Volver a grabar
                            </button>
                          </div>
                        </div>
                      )}
                      <p className="mt-3 text-[12px] text-[var(--muted)]">
                        {`La grabación se envía a la mesa mientras grabás, en partes de 5 segundos; si se corta el Wi-Fi, se reenvía sola. Máximo ${duracionMaxima}.`}
                      </p>
                      {partesPendientes > 0 && (
                        <p role="status" className="mt-2 text-[12px] font-bold text-oro">
                          {`Enviando audio a la mesa: ${partesPendientes} ${partesPendientes === 1 ? "parte pendiente" : "partes pendientes"}.`}
                        </p>
                      )}
                      {erroresAudio.length > 0 && (
                        <p role="alert" className="mt-2 text-[12px] font-bold text-peligro">
                          {erroresAudio.at(-1).texto}
                        </p>
                      )}
                    </section>
                  }
                </div>
                {bloqueadaPorMesa && (
                  <Dialogo
                    rol="alertdialog"
                    aria-label="La mesa está cargando tu nota"
                    className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
                  >
                    <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[24px] bg-tarjeta p-7 border border-oro-claro text-center shadow-2xl">
                      <Lock size={36} className="mx-auto text-oro-claro" />
                      <h2 className="font-display text-[24px] font-black mt-4 text-tinta">
                        La mesa está cargando tu nota
                      </h2>
                      <p className="text-[15px] text-tinta-2 mt-3 leading-relaxed">
                        {`El organizador está cargando la calificación de N.º ${rutinaActual.order} ${rutinaActual.competitor} en tu nombre. Mientras tanto esta rutina queda bloqueada en tu tablet para que no haya dos notas distintas.`}
                      </p>
                      <p className="text-[13px] text-tenue mt-3">
                        Se desbloquea sola cuando la mesa termine. Si creés que es un error, avisale al
                        organizador.
                      </p>
                      {rutinaEsperada && rutinaEsperada.id !== rutinaActual.id && (
                        <button
                          onClick={() => irARutina(rutinaEsperada)}
                          className="mt-5 w-full rounded-full btn-gold py-3.5 text-[14px] font-extrabold"
                        >
                          {`Ir a N.º ${rutinaEsperada.order} ${rutinaEsperada.competitor}`}
                        </button>
                      )}
                    </div>
                  </Dialogo>
                )}
                {confirmando && (
                  <Dialogo
                    onCerrar={() => setConfirmando(false)}
                    aria-label="Confirmá tus notas"
                    className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
                  >
                    <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[24px] bg-tarjeta p-6 sm:p-7 shadow-2xl border border-oro">
                      <p className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-oro">
                        Confirmá tus notas
                      </p>
                      <h2 className="font-display text-[26px] font-black leading-tight mt-2 text-tinta">
                        {`N.º ${rutinaActual.order} · ${rutinaActual.competitor}`}
                      </h2>
                      {rutinaActual.choreo && (
                        <p className="text-[14px] text-tinta-2 mt-1">«{rutinaActual.choreo}»</p>
                      )}
                      <table className="w-full mt-5 text-[18px]">
                        <tbody>
                          {criterios.map((criterio) => (
                            <tr className="border-b border-realce" key={criterio.id}>
                              <td className="py-2.5 font-bold text-tinta">{criterio.name}</td>
                              <td className="py-2.5 text-right font-display font-black text-[24px] text-oro-claro">
                                {notasEnCurso[criterio.id]}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="mt-4 flex justify-between text-[15px] font-bold text-tinta">
                        <span>Tu total</span>
                        <span className="font-display text-[22px] font-black">{totalPropio.toFixed(2)}%</span>
                      </p>
                      {fueraDeOrden && (
                        <p className="mt-3 rounded-[12px] bg-realce px-3 py-2 text-[13px] font-bold text-oro">
                          {`Fuera de orden: todavía te falta N.º ${rutinaEsperada.order} (${rutinaEsperada.competitor}).`}
                        </p>
                      )}
                      {!audioUrl && (
                        <p className="mt-3 rounded-[12px] bg-realce px-3 py-2 text-[13px] font-bold text-oro">
                          Sin devolución de voz.
                        </p>
                      )}
                      <div className="sticky -bottom-6 sm:-bottom-7 mt-4 grid grid-cols-2 gap-2 bg-tarjeta py-2">
                        <button
                          onClick={() => setConfirmando(false)}
                          className="rounded-full btn-secondary py-4 text-[15px] font-bold"
                        >
                          Corregir
                        </button>
                        <button
                          onClick={() => enviarPuntaje()}
                          className="rounded-full btn-gold py-4 text-[15px] font-extrabold"
                        >
                          Confirmar y enviar
                        </button>
                      </div>
                      {!audioUrl && (
                        <button
                          onClick={() => {
                            setConfirmando(false);
                            empezarGrabacion(rutinaActual.id, juezActual.id);
                          }}
                          className="mt-2 w-full rounded-full py-2 text-[13px] font-bold text-oro"
                        >
                          Grabar devolución antes de enviar
                        </button>
                      )}
                    </div>
                  </Dialogo>
                )}
                <button
                  onClick={alEnviar}
                  disabled={Boolean(rutinaActual.closed) || bloqueadaPorMesa || criteriosSinNota.length > 0}
                  className="mt-5 w-full rounded-full btn-gold py-4 text-[15px] font-extrabold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {rutinaActual.closed
                    ? "Categoría cerrada: no se puede calificar"
                    : criteriosSinNota.length
                      ? `Falta: ${criteriosSinNota.map((c) => c.name).join(", ")}`
                      : "Enviar y pasar a la siguiente →"}
                </button>
                {errorEnvio && (
                  <p
                    role="alert"
                    className="mt-3 rounded-[14px] border border-peligro bg-realce px-4 py-3 text-[13px] font-bold text-oro"
                  >
                    {errorEnvio}
                  </p>
                )}
                <p className="mt-3 flex gap-2 text-[12px] text-[var(--muted)] items-center">
                  <Lock size={12} />
                  {" Puntuación ciega: no ves puntajes de otros jueces. Solo tu planilla."}
                </p>
                <div className="mt-3 flex items-center justify-between rounded-full bg-realce border border-suave px-4 py-3 text-[12px] font-bold">
                  <span>
                    {juezActual?.name}
                    {": "}
                    {rutinasCalificadasPorJuez}/{rutinasOrdenadas.length}
                    {" rutinas"}
                  </span>
                  <span className={puntajeGuardado ? "text-oro" : "text-[var(--muted)]"}>
                    {puntajeGuardado ? "Guardado ✓" : "Sin enviar"}
                  </span>
                </div>
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
}
