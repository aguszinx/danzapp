// Componente principal: guarda todo el estado de la app y lo comparte con las pantallas
// mediante AppContext (ver contexto.js). El estado vive acá, y no en cada pantalla, para que
// no se pierda al cambiar de pestaña.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CATEGORIAS_INICIALES,
  CRITERIOS_INICIALES,
  EVENTO_INICIAL,
  FORM_RUTINA_VACIO,
  JUECES_INICIALES,
  MOSTRAR_TODO,
  RUTINAS_INICIALES,
  claveDuplicado,
  puntajesIniciales,
} from "./constantes.js";
import {
  calcularPuntaje,
  calcularRanking,
  categoriasConRutinas,
  claveCategoria,
  rankingPublico,
  rutinaCompleta,
} from "./puntajes.js";
import { CANAL_PROYECCION, contenidoProyeccion, ESTILOS_PROYECCION } from "./proyeccion.js";
import { useSincronizacion } from "./hooks/useSincronizacion.js";
import { useGrabacion } from "./hooks/useGrabacion.js";
import { useArrastreRutinas } from "./hooks/useArrastreRutinas.js";
import { useNotasPendientes } from "./hooks/useNotasPendientes.js";
import { guardarBorrador, leerBorradores, leerPendientes, superponerPendientes } from "./envioNotas.js";
import { AppContext } from "./contexto.js";
import Encabezado from "./componentes/Encabezado.jsx";
import Navegacion from "./componentes/Navegacion.jsx";
import DialogoNuevaCompetencia from "./componentes/DialogoNuevaCompetencia.jsx";
import DialogoEliminar from "./componentes/DialogoEliminar.jsx";
import FantasmaArrastre from "./componentes/FantasmaArrastre.jsx";
import Aviso from "./componentes/Aviso.jsx";
import AdminEventoYCategorias from "./pantallas/AdminEventoYCategorias.jsx";
import EstadoSistema from "./componentes/EstadoSistema.jsx";
import AdminCriteriosYJueces from "./pantallas/AdminCriteriosYJueces.jsx";
import Rutinas from "./pantallas/Rutinas.jsx";
import PlanillaJuez from "./pantallas/PlanillaJuez.jsx";
import ConfiguracionVivo from "./pantallas/ConfiguracionVivo.jsx";
import ProyeccionVivo from "./pantallas/ProyeccionVivo.jsx";
import Organizador from "./pantallas/Organizador.jsx";

/** En la tablet la URL es /juez/<código>; en la computadora del organizador, "". */
const codigoJuez = location.pathname.startsWith("/juez/")
  ? decodeURIComponent(location.pathname.slice(6))
  : "";

/**
 * Lo que está en previsualización y al aire se recuerda en este navegador, para que recargar
 * la página de la mesa no deje al proyector sin lo último enviado.
 */
const CLAVE_VIVO = "danzapp_vivo";
const vivoGuardado = (() => {
  if (codigoJuez) return {};
  try {
    return JSON.parse(localStorage.getItem(CLAVE_VIVO)) || {};
  } catch {
    return {};
  }
})();
const recordado = (clave, inicial) => (vivoGuardado[clave] !== undefined ? vivoGuardado[clave] : inicial);

/** Reglas @font-face ya cargadas en la app, para copiarlas a la ventana de proyección. */
const reglasDeFuentes = () =>
  [...document.styleSheets]
    .flatMap((hoja) => [...hoja.cssRules])
    .filter((regla) => regla instanceof CSSFontFaceRule)
    .map((regla) => regla.cssText)
    .join("");

export default function App() {
  const [pantalla, setPantalla] = useState(codigoJuez ? "juez" : "admin");

  // --- Datos del evento (se guardan en el servidor) ---
  const [evento, setEvento] = useState({ ...EVENTO_INICIAL });
  const [categorias, setCategorias] = useState(CATEGORIAS_INICIALES);
  const [criterios, setCriterios] = useState(CRITERIOS_INICIALES);
  const [descartarExtremos, setDescartarExtremos] = useState(true);
  const [jueces, setJueces] = useState(JUECES_INICIALES);
  const [rutinas, setRutinas] = useState(RUTINAS_INICIALES);
  const [puntajes, setPuntajes] = useState(puntajesIniciales());

  // --- Encabezado y menú de desarrollador (solo en esta sesión) ---
  const [logoUrl, setLogoUrl] = useState("");
  const inputLogoRef = useRef(null);
  const [modoDia, setModoDia] = useState(() => document.documentElement.classList.contains("dia"));
  const [menuDevAbierto, setMenuDevAbierto] = useState(false);
  const [devAutenticado, setDevAutenticado] = useState(false);
  const [devUsuario, setDevUsuario] = useState("");
  const [devClave, setDevClave] = useState("");
  const [devError, setDevError] = useState("");

  // --- Avisos y confirmaciones ---
  const [aviso, setAviso] = useState("");
  const temporizadorAvisoRef = useRef(null);
  const [confirmarNuevaCompetencia, setConfirmarNuevaCompetencia] = useState(false);
  const [confirmacionEliminar, setConfirmacionEliminar] = useState(null); // { name, onConfirm }

  // --- Configuración / Admin ---
  const [nuevoJuezNombre, setNuevoJuezNombre] = useState("");
  const [errorJuez, setErrorJuez] = useState("");
  const [avisoCategorias, setAvisoCategorias] = useState("");
  const [nuevosItemsCategoria, setNuevosItemsCategoria] = useState({}); // texto a agregar por grupo
  const [hostLan, setHostLan] = useState(""); // IP:puerto para armar los enlaces de los jueces
  const [hostHttps, setHostHttps] = useState(""); // IP:puerto HTTPS (vacío si no está disponible)
  const [huellaCertificado, setHuellaCertificado] = useState("");

  // --- Rutinas ---
  const [nuevaRutina, setNuevaRutina] = useState({ ...FORM_RUTINA_VACIO });
  const [errorNuevaRutina, setErrorNuevaRutina] = useState("");
  const [avisoDuplicado, setAvisoDuplicado] = useState(null);
  const [rutinaEditando, setRutinaEditando] = useState(null);
  const [formEdicion, setFormEdicion] = useState({ ...FORM_RUTINA_VACIO, order: 1 });
  const [errorEdicion, setErrorEdicion] = useState("");
  const [filtroRutinasEstado, setFiltroRutinasEstado] = useState("Todas");
  const [filtroRutinasEdad, setFiltroRutinasEdad] = useState("Todas");
  const [filtroRutinasEstilo, setFiltroRutinasEstilo] = useState("Todos");
  const [filtroRutinasModalidad, setFiltroRutinasModalidad] = useState("Todas");
  const [ordenRutinas, setOrdenRutinas] = useState("Orden");

  // --- Planilla del juez ---
  const [juezSeleccionadoId, setJuezSeleccionadoId] = useState("");
  const [indiceRutina, setIndiceRutina] = useState(0);
  const [notasEnCurso, setNotasEnCurso] = useState({}); // sin valores: el juez tiene que poner cada nota
  const [revisarTodo, setRevisarTodo] = useState(false);
  const [pantallaCompleta, setPantallaCompleta] = useState(Boolean(document.fullscreenElement));
  const [errorPantallaCompleta, setErrorPantallaCompleta] = useState("");

  // --- Configuración del vivo (previsualización) y Proyección (al aire) ---
  const [vivoModo, setVivoModo] = useState(() => recordado("vivoModo", "Manual"));
  const [vivoQueMostrar, setVivoQueMostrar] = useState(() => recordado("vivoQueMostrar", "Última rutina"));
  const [vivoMostrar, setVivoMostrar] = useState(() => recordado("vivoMostrar", { ...MOSTRAR_TODO }));
  const [vivoRutinaId, setVivoRutinaId] = useState(() => recordado("vivoRutinaId", null));
  const [vivoDevolucionPublicada] = useState(() => recordado("vivoDevolucionPublicada", false));
  const [vivoBannerUrl, setVivoBannerUrl] = useState(() => recordado("vivoBannerUrl", ""));
  const [vivoVistaPrevia, setVivoVistaPrevia] = useState(() => recordado("vivoVistaPrevia", "Resultados"));
  const [vivoCategoria, setVivoCategoria] = useState(() => recordado("vivoCategoria", ""));
  const inputBannerRef = useRef(null);
  const [aireModo, setAireModo] = useState(() => recordado("aireModo", "Manual"));
  const [aireQueMostrar, setAireQueMostrar] = useState(() => recordado("aireQueMostrar", "Última rutina"));
  const [aireMostrar, setAireMostrar] = useState(() => recordado("aireMostrar", { ...MOSTRAR_TODO }));
  const [aireRutinaId, setAireRutinaId] = useState(() => recordado("aireRutinaId", null));
  const [aireDevolucionPublicada, setAireDevolucionPublicada] = useState(() =>
    recordado("aireDevolucionPublicada", false),
  );
  const [aireVistaPrevia, setAireVistaPrevia] = useState(() => recordado("aireVistaPrevia", "Resultados"));
  const [aireBannerUrl, setAireBannerUrl] = useState(() => recordado("aireBannerUrl", ""));
  const [aireEnviado, setAireEnviado] = useState(() => recordado("aireEnviado", false));
  const [aireCategoria, setAireCategoria] = useState(() => recordado("aireCategoria", ""));

  // --- Organizador ---
  const [rutinaDetalleId, setRutinaDetalleId] = useState(null);
  const [busquedaOrganizador, setBusquedaOrganizador] = useState("");
  const [filtroOrgEstado, setFiltroOrgEstado] = useState("Todas");
  const [filtroOrgEdad, setFiltroOrgEdad] = useState("Todas");
  const [filtroOrgEstilo, setFiltroOrgEstilo] = useState("Todos");
  const [filtroOrgModalidad, setFiltroOrgModalidad] = useState("Todas");
  const [ordenOrganizador, setOrdenOrganizador] = useState("Orden");

  // --- Sincronización con el servidor ---
  const sincronizacion = useSincronizacion({
    codigoJuez,
    estado: {
      event: evento,
      categories: categorias,
      criteria: criterios,
      discard: descartarExtremos,
      judges: jueces,
      routines: rutinas,
      scores: puntajes,
    },
    aplicar: (datos) => {
      setEvento(datos.event);
      setCategorias(datos.categories);
      setCriterios(datos.criteria);
      setDescartarExtremos(datos.discard);
      setJueces(datos.judges);
      setRutinas(datos.routines);
      // En la tablet se suman las notas guardadas sin conexión que todavía no llegaron a la mesa.
      setPuntajes(
        codigoJuez
          ? superponerPendientes(datos.scores || {}, leerPendientes(codigoJuez))
          : datos.scores || {},
      );
      // En la tablet, el servidor solo manda el juez de ese enlace.
      if (codigoJuez && datos.judges?.[0]) setJuezSeleccionadoId(datos.judges[0].id);
    },
  });
  const { datosListos, errorCarga, errorGuardado } = sincronizacion;

  useEffect(() => {
    if (!codigoJuez) {
      fetch("/api/lan")
        .then((respuesta) => respuesta.json())
        .then((datos) => {
          setHostLan(datos.host || "");
          setHostHttps(datos.httpsHost || "");
          setHuellaCertificado(datos.huella || "");
        })
        .catch(() => {});
    }
  }, []);

  // Diagnóstico de la mesa: si la página tiene un error inesperado, se anota en el servidor.
  useEffect(() => {
    if (codigoJuez) return undefined;
    const avisar = (e) =>
      fetch("/api/diagnostico/falla", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: "error de la página",
          mensaje:
            `${e.message || e.reason?.message || String(e.reason || e)} ${e.error?.stack || e.reason?.stack || ""}`.slice(
              0,
              600,
            ),
        }),
      }).catch(() => {});
    window.addEventListener("error", avisar);
    window.addEventListener("unhandledrejection", avisar);
    return () => {
      window.removeEventListener("error", avisar);
      window.removeEventListener("unhandledrejection", avisar);
    };
  }, []);

  useEffect(() => {
    const actualizar = () => setPantallaCompleta(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", actualizar);
    return () => document.removeEventListener("fullscreenchange", actualizar);
  }, []);

  // --- Valores derivados ---
  const rutinasOrdenadas = [...rutinas].sort((a, b) => a.order - b.order);
  const rutinaActual =
    rutinasOrdenadas[Math.min(indiceRutina, rutinasOrdenadas.length - 1)] || rutinasOrdenadas[0];
  const juezActual =
    jueces.find((juez) => juez.id === juezSeleccionadoId) ||
    jueces.find((juez) => !juez.retired) ||
    jueces[0];
  const puntajeGuardado = juezActual && rutinaActual ? puntajes[juezActual.id]?.[rutinaActual.id] : undefined;
  const datosPuntaje = {
    criterios,
    jueces,
    puntajes,
    descartarExtremos,
    desempate: evento.tiebreak || "compartido",
  };
  const puntajeDe = (rutinaId) => calcularPuntaje(rutinaId, datosPuntaje);
  const ranking = useMemo(
    () => calcularRanking(rutinasOrdenadas, datosPuntaje),
    [rutinas, puntajes, criterios, jueces, descartarExtremos, evento.tiebreak],
  );
  /** Categorías (edad · estilo · modalidad) que tienen rutinas, con cuántas están completas. */
  const categoriasRanking = categoriasConRutinas(ranking, rutinasOrdenadas);
  /** La categoría elegida si todavía existe; si no, la primera con resultados completos. */
  const categoriaValida = (clave) =>
    categoriasRanking.find((c) => c.key === clave)?.key ||
    categoriasRanking.find((c) => c.complete)?.key ||
    categoriasRanking[0]?.key ||
    "";
  /** Resultados que puede ver el público en una categoría (solo rutinas completas). */
  const publicoDe = (clave) => rankingPublico(ranking, clave);
  /** Puesto oficial de una rutina en su categoría; null si todavía está incompleta. */
  const puestoDe = (rutinaId) => {
    const rutina = rutinas.find((r) => r.id === rutinaId);
    if (!rutina) return null;
    return publicoDe(claveCategoria(rutina)).find((fila) => fila.routine.id === rutinaId)?.rank ?? null;
  };
  /** Una rutina está completa cuando la calificaron todos los jueces que le corresponden. */
  const estaCompleta = (rutina) => rutinaCompleta(rutina.id, jueces, puntajes);
  const idsDuplicados = useMemo(() => {
    const cantidad = {};
    for (const rutina of rutinas) {
      const clave = claveDuplicado(rutina.competitor, rutina.choreo);
      cantidad[clave] = (cantidad[clave] || 0) + 1;
    }
    return new Set(
      rutinas.filter((r) => cantidad[claveDuplicado(r.competitor, r.choreo)] > 1).map((r) => r.id),
    );
  }, [rutinas]);

  // --- Acciones compartidas ---
  const mostrarAviso = (texto) => {
    setAviso(texto);
    clearTimeout(temporizadorAvisoRef.current);
    // Los textos largos duran más, para llegar a leerlos.
    temporizadorAvisoRef.current = setTimeout(() => setAviso(""), Math.max(2800, texto.length * 80));
  };
  const pedirConfirmacion = (nombre, alConfirmar) =>
    setConfirmacionEliminar({ name: nombre, onConfirm: alConfirmar });

  /** Guarda el formulario "Editar participante" (lo usan Rutinas y Organizador). */
  const guardarEdicion = () => {
    if (!rutinaEditando) return;
    const competidor = formEdicion.competitor.trim();
    if (!competidor) {
      setErrorEdicion("Falta el nombre del competidor");
      return;
    }
    const coreografia = formEdicion.choreo.trim();
    const esDuplicado = rutinas.some(
      (r) =>
        r.id !== rutinaEditando.id &&
        claveDuplicado(r.competitor, r.choreo) === claveDuplicado(competidor, coreografia),
    );
    const editada = {
      ...rutinaEditando,
      competitor: competidor,
      choreo: coreografia,
      academy: formEdicion.academy.trim(),
      edad: formEdicion.edad,
      estilo: formEdicion.estilo,
      modalidad: formEdicion.modalidad,
      name: coreografia || competidor,
    };
    const otras = rutinas.filter((r) => r.id !== rutinaEditando.id);
    const posicion = Math.max(1, Math.min(otras.length + 1, Math.floor(formEdicion.order) || 1));
    otras.splice(posicion - 1, 0, editada);
    setRutinas(otras.map((rutina, indice) => ({ ...rutina, order: indice + 1 })));
    if (esDuplicado) setAvisoDuplicado("mostrar"); // el texto lo arma Rutinas con los duplicados actuales
    setRutinaEditando(null);
    mostrarAviso("Participante actualizado");
  };

  const grabacion = useGrabacion({
    codigoJuez,
    maxSegundos: evento.audioMaxSeconds || 150,
    avisar: mostrarAviso,
  });

  // Mesa: estado de las devoluciones de voz recibidas (se consulta cada 5 s).
  const [audios, setAudios] = useState([]);
  useEffect(() => {
    if (codigoJuez) return undefined;
    const leer = () =>
      fetch("/api/audio", { cache: "no-store" })
        .then((respuesta) => (respuesta.ok ? respuesta.json() : []))
        .then(setAudios)
        .catch(() => {});
    leer();
    const temporizador = setInterval(leer, 5000);
    return () => clearInterval(temporizador);
  }, []);
  const arrastre = useArrastreRutinas({ rutinasOrdenadas, setRutinas, habilitado: ordenRutinas === "Orden" });

  // Al cambiar de rutina: si ya está calificada se muestran sus notas; si no, la planilla
  // arranca vacía (nunca con las notas de la rutina anterior ni con valores precargados).
  const clavePuntajeGuardado = puntajeGuardado?.values ? JSON.stringify(puntajeGuardado.values) : "";
  // En la tablet, un borrador sin enviar (por ejemplo, tras recargar la página) tiene prioridad.
  useEffect(() => {
    const borrador = codigoJuez && rutinaActual ? leerBorradores(codigoJuez)[rutinaActual.id] : null;
    setNotasEnCurso(borrador || (clavePuntajeGuardado ? JSON.parse(clavePuntajeGuardado) : {}));
  }, [juezActual?.id, rutinaActual?.id, clavePuntajeGuardado]);
  // Guardar el borrador en la tablet con cada cambio (se borra si coincide con lo ya enviado).
  useEffect(() => {
    if (!codigoJuez || !rutinaActual) return;
    const igualAlGuardado = JSON.stringify(notasEnCurso) === clavePuntajeGuardado;
    guardarBorrador(
      codigoJuez,
      rutinaActual.id,
      Object.keys(notasEnCurso).length && !igualAlGuardado ? notasEnCurso : null,
    );
  }, [notasEnCurso]);
  const notasPendientes = useNotasPendientes(codigoJuez);

  // Mesa cargando la nota de un juez (Vista Juez): se marca en el evento para bloquear esa rutina
  // en la tablet del juez y evitar dos notas distintas. Se libera al enviar o al salir.
  const mesaEditando =
    !codigoJuez &&
    pantalla === "juez" &&
    Boolean(juezActual && rutinaActual) &&
    Object.keys(notasEnCurso).length > 0 &&
    JSON.stringify(notasEnCurso) !== clavePuntajeGuardado;
  useEffect(() => {
    if (codigoJuez || !datosListos) return;
    setEvento((anterior) => {
      const actual = anterior.cargaMesa;
      if (mesaEditando) {
        if (actual?.judgeId === juezActual.id && actual?.routineId === rutinaActual.id) return anterior;
        return {
          ...anterior,
          cargaMesa: { judgeId: juezActual.id, routineId: rutinaActual.id, desde: new Date().toISOString() },
        };
      }
      return actual ? { ...anterior, cargaMesa: null } : anterior;
    });
  }, [mesaEditando, juezActual?.id, rutinaActual?.id, datosListos]);

  // Al abrir la planilla (o cambiar de juez en la mesa), ir a la primera rutina que le falta calificar.
  const juezUbicadoRef = useRef("");
  useEffect(() => {
    if (!datosListos || !juezActual || juezUbicadoRef.current === juezActual.id) return;
    juezUbicadoRef.current = juezActual.id;
    const pendiente = rutinasOrdenadas.findIndex(
      (rutina) => !rutina.closed && !puntajes[juezActual.id]?.[rutina.id],
    );
    if (pendiente >= 0) setIndiceRutina(pendiente);
  }, [datosListos, juezActual?.id]);

  // Modo automático: cuando una rutina pasa a tener todas sus notas, su resultado sale al aire solo.
  const completasRef = useRef(null);
  useEffect(() => {
    if (codigoJuez || !datosListos) return;
    const completas = new Set(ranking.filter((fila) => fila.complete).map((fila) => fila.routine.id));
    const anteriores = completasRef.current;
    completasRef.current = completas;
    if (!anteriores || aireModo !== "Automático post-devolución" || !aireEnviado) return;
    const nuevas = rutinasOrdenadas.filter(
      (rutina) => completas.has(rutina.id) && !anteriores.has(rutina.id),
    );
    const ultima = nuevas.at(-1);
    if (!ultima) return;
    setAireRutinaId(ultima.id);
    setAireDevolucionPublicada(true);
    setAireVistaPrevia("Resultados");
    mostrarAviso(`Resultado de ${ultima.competitor} publicado automáticamente`);
  }, [ranking, datosListos]);

  // Recordar previsualización y lo que está al aire (ver CLAVE_VIVO).
  useEffect(() => {
    if (codigoJuez) return;
    const datos = {
      vivoModo,
      vivoQueMostrar,
      vivoMostrar,
      vivoRutinaId,
      vivoDevolucionPublicada,
      vivoBannerUrl,
      vivoVistaPrevia,
      vivoCategoria,
      aireModo,
      aireQueMostrar,
      aireMostrar,
      aireRutinaId,
      aireDevolucionPublicada,
      aireVistaPrevia,
      aireBannerUrl,
      aireEnviado,
      aireCategoria,
    };
    try {
      localStorage.setItem(CLAVE_VIVO, JSON.stringify(datos));
    } catch {
      // Sin espacio (normalmente por un banner muy pesado): se recuerda todo menos las imágenes.
      try {
        localStorage.setItem(CLAVE_VIVO, JSON.stringify({ ...datos, vivoBannerUrl: "", aireBannerUrl: "" }));
      } catch {}
    }
  }, [
    vivoModo,
    vivoQueMostrar,
    vivoMostrar,
    vivoRutinaId,
    vivoDevolucionPublicada,
    vivoBannerUrl,
    vivoVistaPrevia,
    vivoCategoria,
    aireModo,
    aireQueMostrar,
    aireMostrar,
    aireRutinaId,
    aireDevolucionPublicada,
    aireVistaPrevia,
    aireBannerUrl,
    aireEnviado,
    aireCategoria,
  ]);

  // --- Ventana de proyección pública ---
  // La ventana es una página propia (/proyeccion.html): al cargarse o refrescarse pide lo que está al aire
  // y la mesa se lo manda por un canal del navegador, aunque la mesa también se haya recargado.
  const canalProyeccionRef = useRef(null);
  const emitirProyeccionRef = useRef(() => {});
  emitirProyeccionRef.current = () => {
    if (codigoJuez || !datosListos || !canalProyeccionRef.current) return;
    const contenido = contenidoProyeccion({
      evento,
      aire: {
        enviado: aireEnviado,
        vistaPrevia: aireVistaPrevia,
        modo: aireModo,
        queMostrar: aireQueMostrar,
        mostrar: aireMostrar,
        devolucionPublicada: aireDevolucionPublicada,
        bannerUrl: aireBannerUrl,
      },
      rutina: ranking.find((fila) => fila.routine.id === aireRutinaId)?.routine,
      resultado: aireRutinaId ? puntajeDe(aireRutinaId) : null,
      puesto: puestoDe(aireRutinaId),
      rankingCategoria: publicoDe(categoriaValida(aireCategoria)),
      nombreCategoria: categoriasRanking.find((c) => c.key === categoriaValida(aireCategoria))?.label || "",
      criterios,
      descartarExtremos,
    });
    canalProyeccionRef.current.postMessage({
      tipo: "aire",
      titulo: `Proyección en vivo — ${evento.name}`,
      estilos: reglasDeFuentes() + ESTILOS_PROYECCION,
      contenido,
    });
  };
  useEffect(() => {
    if (codigoJuez || typeof BroadcastChannel === "undefined") return;
    const canal = new BroadcastChannel(CANAL_PROYECCION);
    canal.onmessage = (mensaje) => {
      if (mensaje.data?.tipo === "pedir") emitirProyeccionRef.current();
    };
    canalProyeccionRef.current = canal;
    return () => {
      canal.close();
      canalProyeccionRef.current = null;
    };
  }, []);
  /** Abre (o trae al frente) la ventana de proyección y le manda lo que está al aire. */
  const actualizarProyeccion = () => {
    const ventana = window.open("/proyeccion.html", "danzapp_proyeccion");
    if (!ventana) {
      mostrarAviso("Permitir popups para abrir la proyección");
      return;
    }
    ventana.focus();
    emitirProyeccionRef.current();
    mostrarAviso("Proyección abierta en pestaña nueva");
  };
  useEffect(() => {
    emitirProyeccionRef.current();
  }, [
    datosListos,
    evento,
    rutinas,
    puntajes,
    criterios,
    jueces,
    descartarExtremos,
    aireModo,
    aireQueMostrar,
    aireMostrar,
    aireRutinaId,
    aireDevolucionPublicada,
    aireVistaPrevia,
    aireBannerUrl,
    aireEnviado,
    aireCategoria,
  ]);

  if (codigoJuez && !datosListos) {
    return (
      <div style={{ padding: "2rem", color: "rgb(var(--fg-tinta))" }} role="alert">
        {errorCarga || "Conectando con el servidor…"}
      </div>
    );
  }

  const contexto = {
    codigoJuez,
    pantalla,
    setPantalla,
    // datos del evento
    evento,
    setEvento,
    categorias,
    setCategorias,
    criterios,
    setCriterios,
    descartarExtremos,
    setDescartarExtremos,
    jueces,
    setJueces,
    rutinas,
    setRutinas,
    puntajes,
    setPuntajes,
    sincronizacion,
    // derivados y acciones
    rutinasOrdenadas,
    rutinaActual,
    juezActual,
    puntajeGuardado,
    ranking,
    categoriasRanking,
    categoriaValida,
    publicoDe,
    puestoDe,
    puntajeDe,
    estaCompleta,
    idsDuplicados,
    mostrarAviso,
    pedirConfirmacion,
    guardarEdicion,
    actualizarProyeccion,
    grabacion,
    arrastre,
    notasPendientes,
    audios,
    // encabezado y desarrollador
    logoUrl,
    setLogoUrl,
    inputLogoRef,
    modoDia,
    setModoDia,
    menuDevAbierto,
    setMenuDevAbierto,
    devAutenticado,
    setDevAutenticado,
    devUsuario,
    setDevUsuario,
    devClave,
    setDevClave,
    devError,
    setDevError,
    // avisos y confirmaciones
    aviso,
    setConfirmarNuevaCompetencia,
    confirmacionEliminar,
    setConfirmacionEliminar,
    // admin
    nuevoJuezNombre,
    setNuevoJuezNombre,
    errorJuez,
    setErrorJuez,
    hostLan,
    hostHttps,
    huellaCertificado,
    avisoCategorias,
    setAvisoCategorias,
    nuevosItemsCategoria,
    setNuevosItemsCategoria,
    // rutinas
    nuevaRutina,
    setNuevaRutina,
    errorNuevaRutina,
    setErrorNuevaRutina,
    avisoDuplicado,
    setAvisoDuplicado,
    rutinaEditando,
    setRutinaEditando,
    formEdicion,
    setFormEdicion,
    errorEdicion,
    setErrorEdicion,
    filtroRutinasEstado,
    setFiltroRutinasEstado,
    filtroRutinasEdad,
    setFiltroRutinasEdad,
    filtroRutinasEstilo,
    setFiltroRutinasEstilo,
    filtroRutinasModalidad,
    setFiltroRutinasModalidad,
    ordenRutinas,
    setOrdenRutinas,
    // planilla del juez
    juezSeleccionadoId,
    setJuezSeleccionadoId,
    indiceRutina,
    setIndiceRutina,
    notasEnCurso,
    setNotasEnCurso,
    revisarTodo,
    setRevisarTodo,
    pantallaCompleta,
    errorPantallaCompleta,
    setErrorPantallaCompleta,
    // vivo y proyección
    vivoModo,
    setVivoModo,
    vivoQueMostrar,
    setVivoQueMostrar,
    vivoMostrar,
    setVivoMostrar,
    vivoRutinaId,
    setVivoRutinaId,
    vivoDevolucionPublicada,
    vivoBannerUrl,
    setVivoBannerUrl,
    vivoVistaPrevia,
    setVivoVistaPrevia,
    vivoCategoria,
    setVivoCategoria,
    inputBannerRef,
    aireModo,
    setAireModo,
    aireQueMostrar,
    setAireQueMostrar,
    aireMostrar,
    setAireMostrar,
    aireRutinaId,
    setAireRutinaId,
    aireDevolucionPublicada,
    setAireDevolucionPublicada,
    aireVistaPrevia,
    setAireVistaPrevia,
    aireBannerUrl,
    setAireBannerUrl,
    aireEnviado,
    setAireEnviado,
    aireCategoria,
    setAireCategoria,
    // organizador
    rutinaDetalleId,
    setRutinaDetalleId,
    busquedaOrganizador,
    setBusquedaOrganizador,
    filtroOrgEstado,
    setFiltroOrgEstado,
    filtroOrgEdad,
    setFiltroOrgEdad,
    filtroOrgEstilo,
    setFiltroOrgEstilo,
    filtroOrgModalidad,
    setFiltroOrgModalidad,
    ordenOrganizador,
    setOrdenOrganizador,
  };

  return (
    <AppContext.Provider value={contexto}>
      <div
        className="min-h-screen bg-[var(--surface)] text-[var(--ink)] overflow-x-clip"
        style={{ paddingTop: "var(--safe-area-inset-top)", boxSizing: "border-box" }}
      >
        <Encabezado />
        {(errorGuardado || (datosListos && errorCarga)) && (
          <p
            role="alert"
            className="sticky top-0 z-[60] bg-peligro-fondo text-peligro-sobre px-5 py-3 text-[13px] font-bold text-center"
          >
            {errorGuardado || errorCarga}
          </p>
        )}
        {!codigoJuez && <Navegacion />}
        <main className="w-full px-3 sm:px-5 lg:px-7 py-2 pb-16">
          {pantalla === "admin" && <EstadoSistema />}
          {pantalla === "admin" && <AdminEventoYCategorias />}
          {pantalla === "rutinas" && <Rutinas />}
          {pantalla === "admin" && <AdminCriteriosYJueces />}
          {pantalla === "juez" && <PlanillaJuez />}
          {pantalla === "vivo" && <ConfiguracionVivo />}
          {pantalla === "proyeccion" && <ProyeccionVivo />}
          {pantalla === "org" && <Organizador />}
        </main>
        {confirmarNuevaCompetencia && <DialogoNuevaCompetencia />}
        {confirmacionEliminar && <DialogoEliminar />}
        {arrastre.fantasmaArrastre && <FantasmaArrastre />}
        <Aviso />
      </div>
    </AppContext.Provider>
  );
}
