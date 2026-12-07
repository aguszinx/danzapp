import Dialogo from "../componentes/Dialogo.jsx";
import { Pencil, ArrowUp, ArrowDown, Trash2, X } from "lucide-react";
import { generarId } from "../constantes.js";
// Rutinas: carga de participantes, orden de salida y edición.
import { Fragment } from "react";
import { estiloChip, estiloFiltro } from "../estilosEnLinea.js";
import { claveDuplicado } from "../constantes.js";
import { useApp } from "../contexto.js";
import { opcionesDeGrupo } from "../categorias.js";
import ImportacionExcel from "../componentes/ImportacionExcel.jsx";
export default function Rutinas() {
  const {
    arrastre,
    avisoDuplicado,
    categorias,
    errorEdicion,
    errorNuevaRutina,
    estaCompleta,
    filtroRutinasEdad,
    filtroRutinasEstado,
    filtroRutinasEstilo,
    filtroRutinasModalidad,
    formEdicion,
    guardarEdicion,
    idsDuplicados,
    mostrarAviso,
    nuevaRutina,
    ordenRutinas,
    puntajes,
    rutinaEditando,
    rutinas,
    rutinasOrdenadas,
    setAvisoDuplicado,
    setErrorEdicion,
    setErrorNuevaRutina,
    setFiltroRutinasEdad,
    setFiltroRutinasEstado,
    setFiltroRutinasEstilo,
    setFiltroRutinasModalidad,
    setFormEdicion,
    setNuevaRutina,
    setOrdenRutinas,
    setRutinaEditando,
    setRutinas,
    setConfirmacionEliminar,
  } = useApp();
  /** Nombre que distingue a una rutina de otra del mismo competidor. */
  const etiquetaRutina = (rutina) =>
    `N.º ${rutina.order} · ${rutina.competitor}${rutina.choreo ? ` «${rutina.choreo}»` : ""}`;
  /** Rutinas duplicadas que existen ahora (el aviso desaparece cuando se corrigen). */
  const nombresDuplicados = [
    ...new Set(rutinasOrdenadas.filter((r) => idsDuplicados.has(r.id)).map((r) => etiquetaRutina(r))),
  ];
  const { arrastrandoId, destinoArrastre, empezarArrastre } = arrastre;
  const rutinasFiltradas = rutinasOrdenadas.filter(
    (rutina) =>
      (filtroRutinasEdad === "Todas" || rutina.edad === filtroRutinasEdad) &&
      (filtroRutinasEstilo === "Todos" || rutina.estilo === filtroRutinasEstilo) &&
      (filtroRutinasModalidad === "Todas" || rutina.modalidad === filtroRutinasModalidad),
  );
  const rutinasVisibles = rutinasFiltradas.filter(
    (rutina) =>
      filtroRutinasEstado === "Todas" ||
      (filtroRutinasEstado === "Completas" ? estaCompleta(rutina) : !estaCompleta(rutina)),
  );
  const ordenPorGrupo = ordenRutinas !== "Orden";
  const rutinasSinArrastrada = rutinasVisibles.filter((rutina) => rutina.id !== arrastrandoId);
  const gruposOrden =
    ordenRutinas === "Estilo"
      ? (categorias[1]?.items.map((item) => item.name) ?? [])
      : ordenRutinas === "Modalidad"
        ? (categorias[2]?.items.map((item) => item.name) ?? [])
        : [];
  const indiceDestino =
    !arrastrandoId || !destinoArrastre || ordenPorGrupo
      ? null
      : (() => {
          let posicion = rutinasSinArrastrada.findIndex((rutina) => rutina.id === destinoArrastre.id);
          if (posicion < 0) {
            return null;
          }
          return destinoArrastre.position === "before" ? posicion : posicion + 1;
        })();
  const moverRutinaAPosicion = (id, posicionPedida) => {
    let total = rutinasOrdenadas.length;
    let posicion = Math.max(1, Math.min(total, Math.floor(posicionPedida) || 1));
    let lista = [...rutinasOrdenadas];
    let desde = lista.findIndex((item) => item.id === id);
    if (desde < 0) {
      return;
    }
    let [L] = lista.splice(desde, 1);
    lista.splice(posicion - 1, 0, L);
    setRutinas(
      lista.map((item, indice) => ({
        ...item,
        order: indice + 1,
      })),
    );
  };
  const empezarEdicion = (rutina) => {
    setRutinaEditando(rutina);
    setFormEdicion({
      competitor: rutina.competitor,
      choreo: rutina.choreo,
      academy: rutina.academy,
      edad: rutina.edad,
      estilo: rutina.estilo,
      modalidad: rutina.modalidad,
      order: rutina.order,
    });
    setErrorEdicion("");
  };
  const moverRutina = (id, paso) => {
    let lista = [...rutinasOrdenadas];
    let desde = lista.findIndex((item) => item.id === id);
    let hasta = desde + paso;
    if (hasta < 0 || hasta >= lista.length) {
      return;
    }
    [lista[desde], lista[hasta]] = [lista[hasta], lista[desde]];
    setRutinas(
      lista.map((item, indice) => ({
        ...item,
        order: indice + 1,
      })),
    );
  };
  const cantidadCompletas = rutinasFiltradas.filter(estaCompleta).length;
  const rutinasVista =
    ordenRutinas === "Orden"
      ? rutinasVisibles
      : [...rutinasVisibles].sort((a, b) => {
          let campo = ordenRutinas === "Estilo" ? "estilo" : "modalidad";
          let posA = gruposOrden.indexOf(a[campo]);
          let posB = gruposOrden.indexOf(b[campo]);
          let ordenA = posA < 0 ? gruposOrden.length : posA;
          let ordenB = posB < 0 ? gruposOrden.length : posB;
          if (ordenA !== ordenB) {
            return ordenA - ordenB;
          }
          return a.order - b.order;
        });
  const arrastreDeshabilitado = ordenPorGrupo;
  const idAntesDeDestino = indiceDestino === null ? null : (rutinasSinArrastrada[indiceDestino]?.id ?? null);
  const filaDestino = (
    <tr aria-hidden="true" className="routine-drop-placeholder">
      <td
        colSpan={8}
        style={{
          padding: "6px 0",
          borderTop: "3px solid rgb(var(--bd-oro))",
          borderBottom: "3px solid rgb(var(--bd-oro))",
        }}
      >
        <div
          style={{
            height: 56,
            background: "rgb(var(--bg-realce))",
            border: "2px dashed rgb(var(--bd-oro))",
            borderRadius: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "rgb(var(--fg-oro))",
            fontWeight: 800,
            fontSize: 12,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
          }}
        >
          Soltá acá para ubicar
        </div>
      </td>
    </tr>
  );
  const agregarRutina = () => {
    let competidor = nuevaRutina.competitor.trim();
    if (!competidor) {
      setErrorNuevaRutina("Falta el nombre del competidor");
      mostrarAviso("Falta el nombre del competidor");
      return;
    }
    setErrorNuevaRutina("");
    let coreografia = nuevaRutina.choreo.trim();
    let orden = rutinas.length ? Math.max(...rutinas.map((rutina) => rutina.order)) + 1 : 1;
    let nueva = {
      id: generarId(),
      name: coreografia || competidor,
      competitor: competidor,
      choreo: coreografia,
      academy: nuevaRutina.academy.trim(),
      edad: nuevaRutina.edad,
      estilo: nuevaRutina.estilo,
      modalidad: nuevaRutina.modalidad,
      order: orden,
    };
    let existente = rutinas.find(
      (rutina) =>
        claveDuplicado(rutina.competitor, rutina.choreo) === claveDuplicado(competidor, coreografia),
    );
    const agregar = () => {
      setRutinas((anteriores) => [...anteriores, nueva]);
      if (existente) setAvisoDuplicado("mostrar");
      // Se mantienen edad, estilo y modalidad: suele cargarse una categoría entera seguida.
      setNuevaRutina({ ...nuevaRutina, competitor: "", choreo: "", academy: "" });
      mostrarAviso("Rutina agregada al orden");
    };
    if (existente) {
      setConfirmacionEliminar({
        name: competidor,
        titulo: "¿Agregar una rutina repetida?",
        detalle: `Ya está cargada ${etiquetaRutina(existente)}, con el mismo competidor y la misma coreografía.`,
        accion: "Agregar igual",
        onConfirm: agregar,
      });
      return;
    }
    agregar();
  };
  const limpiarFiltrosRutinas = () => {
    setFiltroRutinasEstado("Todas");
    setFiltroRutinasEdad("Todas");
    setFiltroRutinasEstilo("Todos");
    setFiltroRutinasModalidad("Todas");
  };
  const cantidadIncompletas = rutinasFiltradas.length - cantidadCompletas;
  const gruposRutinas = (() => {
    if (!ordenPorGrupo) {
      return [];
    }
    let campo = ordenRutinas === "Estilo" ? "estilo" : "modalidad";
    let vistos = new Set();
    let secciones = [];
    gruposOrden.forEach((item) => {
      let delGrupo = rutinasVista.filter((rutina) => rutina[campo] === item);
      if (delGrupo.length) {
        secciones.push({
          label: item,
          items: delGrupo,
        });
        vistos.add(item);
      }
    });
    rutinasVista
      .filter((rutina) => !vistos.has(rutina[campo]))
      .forEach((rutina) => {
        let seccion = secciones.find((item) => item.label === rutina[campo]);
        if (seccion) {
          seccion.items.push(rutina);
        } else {
          secciones.push({
            label: rutina[campo],
            items: [rutina],
          });
        }
      });
    return secciones;
  })();
  const destinoAlFinal =
    indiceDestino !== null && idAntesDeDestino === null && rutinasSinArrastrada.length > 0;
  const renderFilaRutina = (rutina) => {
    let completa = estaCompleta(rutina);
    let duplicada = idsDuplicados.has(rutina.id);
    let esArrastrada = arrastrandoId === rutina.id && !arrastreDeshabilitado;
    let destino =
      !arrastreDeshabilitado && destinoArrastre?.id === rutina.id && !esArrastrada ? destinoArrastre : null;
    if (esArrastrada) {
      return <Fragment key={rutina.id}>{rutina.id === idAntesDeDestino && filaDestino}</Fragment>;
    }
    return (
      <Fragment key={rutina.id}>
        {!arrastreDeshabilitado && rutina.id === idAntesDeDestino && filaDestino}
        <tr
          data-routine-id={rutina.id}
          className={`border-b hover:bg-campo ${duplicada ? "border-oro bg-realce/40" : "border-[var(--line)]/50"} ${destino ? (destino.position === "before" ? "routine-drop-before" : "routine-drop-after") : ""}`}
          style={
            destino
              ? {
                  background: "rgb(var(--bg-realce))",
                  boxShadow:
                    destino.position === "before"
                      ? "inset 0 3px 0 rgb(var(--bd-oro))"
                      : "inset 0 -3px 0 rgb(var(--bd-oro))",
                }
              : undefined
          }
        >
          <td className="py-3 pr-1">
            <span
              title={
                arrastreDeshabilitado
                  ? "Para arrastrar, volvé a Ordenar por Orden"
                  : "Arrastrar para reordenar"
              }
              aria-label={
                arrastreDeshabilitado
                  ? `Arrastrar deshabilitado para ${rutina.competitor}`
                  : `Arrastrar ${rutina.competitor} para reordenar`
              }
              aria-disabled={arrastreDeshabilitado || undefined}
              role="button"
              tabIndex={arrastreDeshabilitado ? -1 : 0}
              onKeyDown={(e) => {
                if (arrastreDeshabilitado) {
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  moverRutina(rutina.id, -1);
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  moverRutina(rutina.id, 1);
                }
              }}
              onPointerDown={(e) => {
                if (!arrastreDeshabilitado) {
                  empezarArrastre(e, rutina);
                }
              }}
              className={`inline-flex h-8 w-8 max-[1024px]:h-11 max-[1024px]:w-11 touch-none select-none items-center justify-center rounded-full text-[16px] leading-none ${arrastreDeshabilitado ? "cursor-not-allowed text-apagado opacity-60" : "cursor-grab text-tenue hover:bg-realce hover:text-oro active:cursor-grabbing active:text-oro"}`}
            >
              ⋮⋮
            </span>
          </td>
          <td className="py-3 pr-2">
            <label className="sr-only" htmlFor={`orden-${rutina.id}`}>
              {"Orden de "}
              {rutina.competitor}
            </label>
            <input
              id={`orden-${rutina.id}`}
              type="number"
              min={1}
              max={rutinasOrdenadas.length}
              value={rutina.order}
              disabled={arrastreDeshabilitado}
              title={arrastreDeshabilitado ? "Para cambiar el orden, volvé a Ordenar por Orden" : ""}
              onChange={(e) => {
                if (e.target.value === "") {
                  return;
                }
                let valor = Number(e.target.value);
                if (Number.isFinite(valor)) {
                  moverRutinaAPosicion(rutina.id, valor);
                }
              }}
              className="input-warm w-[64px] px-2 py-2 text-center font-display font-black text-[16px] disabled:opacity-60"
            />
          </td>
          <td className="font-bold font-body py-3">
            {rutina.competitor}
            {duplicada && (
              <span className="ml-2 inline-block rounded-full border border-oro bg-realce px-2 py-0.5 text-[12px] font-extrabold tracking-wider text-oro">
                DUPLICADO
              </span>
            )}
          </td>
          <td className="text-[var(--muted)] py-3">{rutina.choreo || "—"}</td>
          <td className="text-[var(--muted)] py-3">{rutina.academy || "—"}</td>
          <td className="py-3 min-w-[140px]">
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
          <td className="py-3">
            <span
              className="inline-block rounded-full px-2.5 py-1 text-[12px] font-extrabold uppercase tracking-wider"
              style={
                completa
                  ? {
                      background: "rgb(var(--bg-exito-fondo))",
                      color: "rgb(var(--fg-exito))",
                      border: "1px solid #2f4a36",
                    }
                  : {
                      background: "rgb(var(--bg-realce))",
                      color: "rgb(var(--fg-oro))",
                      border: "1px solid rgb(var(--bd-suave))",
                    }
              }
            >
              {completa ? "Completa" : "Incompleta"}
            </span>
          </td>
          <td className="py-3">
            <div className="flex gap-1">
              <button
                aria-label={`Editar ${rutina.competitor}`}
                onClick={() => empezarEdicion(rutina)}
                className="inline-flex items-center justify-center min-h-8 min-w-8 max-[1024px]:min-w-11 border border-[var(--line)] rounded-full bg-realce text-tinta-2 hover:bg-realce-fuerte"
              >
                <Pencil size={14} />
              </button>
              <button
                aria-label="Subir"
                title={arrastreDeshabilitado ? "Para cambiar el orden, volvé a Ordenar por Orden" : "Subir"}
                disabled={arrastreDeshabilitado}
                onClick={() => moverRutina(rutina.id, -1)}
                className="inline-flex items-center justify-center min-h-8 min-w-8 max-[1024px]:min-w-11 border border-[var(--line)] rounded-full bg-realce text-tinta-2 hover:bg-realce-fuerte disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ArrowUp size={14} />
              </button>
              <button
                aria-label="Bajar"
                title={arrastreDeshabilitado ? "Para cambiar el orden, volvé a Ordenar por Orden" : "Bajar"}
                disabled={arrastreDeshabilitado}
                onClick={() => moverRutina(rutina.id, 1)}
                className="inline-flex items-center justify-center min-h-8 min-w-8 max-[1024px]:min-w-11 border border-[var(--line)] rounded-full bg-realce text-tinta-2 hover:bg-realce-fuerte disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ArrowDown size={14} />
              </button>
              <button
                aria-label={`Eliminar ${rutina.competitor}`}
                onClick={() => {
                  const notas = Object.values(puntajes).filter((porRutina) => porRutina?.[rutina.id]).length;
                  setConfirmacionEliminar({
                    name: etiquetaRutina(rutina),
                    detalle: notas
                      ? `Ya tiene ${notas} ${notas === 1 ? "nota" : "notas"} de jueces, que dejan de contar. No se puede deshacer.`
                      : "No se puede deshacer. Las rutinas siguientes suben un lugar en el orden.",
                    // Al borrar se renumera el orden para que no queden huecos.
                    onConfirm: () =>
                      setRutinas((anterior) =>
                        anterior
                          .filter((item) => item.id !== rutina.id)
                          .sort((a, b) => a.order - b.order)
                          .map((item, indice) => ({ ...item, order: indice + 1 })),
                      ),
                  });
                }}
                className="inline-flex items-center justify-center min-h-8 min-w-8 max-[1024px]:min-w-11 text-oro hover:bg-realce rounded-full"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </td>
        </tr>
      </Fragment>
    );
  };
  return (
    <div className="space-y-6">
      <section className="rounded-[24px] bg-[var(--card)] p-6 border border-[var(--line)] shadow-[var(--shadow-soft)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[24px] font-bold">Carga de participantes</h2>
          <p className="text-[12px] font-bold">
            <span
              style={{
                color: "rgb(var(--fg-exito))",
              }}
            >
              {cantidadCompletas}
              {" completas"}
            </span>{" "}
            <span className="text-[var(--muted)]">·</span>{" "}
            <span
              style={{
                color: "rgb(var(--fg-oro))",
              }}
            >
              {cantidadIncompletas}
              {" incompletas"}
            </span>
          </p>
        </div>
        <div className="mt-5 rounded-[20px] border border-[var(--line)] bg-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            {["Todas", "Completas", "Incompletas"].map((item) => (
              <button
                onClick={() => setFiltroRutinasEstado(item)}
                className="rounded-full px-4 py-2 text-[12px] font-extrabold border"
                style={estiloFiltro(filtroRutinasEstado === item)}
                key={item}
              >
                {item}
              </button>
            ))}
          </div>
          <p className="mt-5 text-[12px] font-extrabold uppercase tracking-[0.16em] text-oro">
            Filtros por categoría · se combinan entre sí
          </p>
          <div className="grid gap-5 mt-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="min-w-0">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                Edad
              </p>
              <div className="flex flex-wrap gap-2.5 mt-2">
                {["Todas", ...opcionesDeGrupo(categorias, rutinas, "edad")].map((item) => (
                  <button
                    onClick={() => setFiltroRutinasEdad(item)}
                    className="rounded-full px-3 py-2 text-[12px] font-bold border"
                    style={estiloFiltro(filtroRutinasEdad === item)}
                    key={item}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                Estilo
              </p>
              <div className="flex flex-wrap gap-2.5 mt-2">
                {["Todos", ...opcionesDeGrupo(categorias, rutinas, "estilo")].map((item) => (
                  <button
                    onClick={() => setFiltroRutinasEstilo(item)}
                    className="rounded-full px-3 py-2 text-[12px] font-bold border"
                    style={estiloFiltro(filtroRutinasEstilo === item)}
                    key={item}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                Modalidad
              </p>
              <div className="flex flex-wrap gap-2.5 mt-2">
                {["Todas", ...opcionesDeGrupo(categorias, rutinas, "modalidad")].map((item) => (
                  <button
                    onClick={() => setFiltroRutinasModalidad(item)}
                    className="rounded-full px-3 py-2 text-[12px] font-bold border"
                    style={estiloFiltro(filtroRutinasModalidad === item)}
                    key={item}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 mt-5">
          <div>
            <label
              htmlFor="rutina-nueva-nombre-del-competidor"
              className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]"
            >
              Nombre del competidor *
            </label>
            <input
              id="rutina-nueva-nombre-del-competidor"
              placeholder="Ej: Ana Pérez"
              value={nuevaRutina.competitor}
              onChange={(e) => {
                if (
                  (setNuevaRutina({
                    ...nuevaRutina,
                    competitor: e.target.value,
                  }),
                  e.target.value.trim())
                ) {
                  setErrorNuevaRutina("");
                }
              }}
              className="input-warm w-full px-4 py-3 text-[14px] mt-1"
            />
          </div>
          <div>
            <label
              htmlFor="rutina-nueva-nombre-de-la-coreo"
              className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]"
            >
              Nombre de la coreo (opcional)
            </label>
            <input
              id="rutina-nueva-nombre-de-la-coreo"
              placeholder="Nombre de la coreo (opcional)"
              value={nuevaRutina.choreo}
              onChange={(e) =>
                setNuevaRutina({
                  ...nuevaRutina,
                  choreo: e.target.value,
                })
              }
              className="input-warm w-full px-4 py-3 text-[14px] mt-1"
            />
          </div>
          <input
            placeholder="Academia"
            aria-label="Academia"
            value={nuevaRutina.academy}
            onChange={(e) =>
              setNuevaRutina({
                ...nuevaRutina,
                academy: e.target.value,
              })
            }
            className="input-warm px-4 py-3 text-[14px]"
          />
          <select
            aria-label="Edad"
            value={nuevaRutina.edad}
            onChange={(e) =>
              setNuevaRutina({
                ...nuevaRutina,
                edad: e.target.value,
              })
            }
            className="input-warm px-4 py-3 text-[14px]"
          >
            {categorias[0].items.map((item) => (
              <option key={item.id}>{item.name}</option>
            ))}
          </select>
          <select
            aria-label="Estilo"
            value={nuevaRutina.estilo}
            onChange={(e) =>
              setNuevaRutina({
                ...nuevaRutina,
                estilo: e.target.value,
              })
            }
            className="input-warm px-4 py-3 text-[14px]"
          >
            {categorias[1].items.map((item) => (
              <option key={item.id}>{item.name}</option>
            ))}
          </select>
          <select
            aria-label="Modalidad"
            value={nuevaRutina.modalidad}
            onChange={(e) =>
              setNuevaRutina({
                ...nuevaRutina,
                modalidad: e.target.value,
              })
            }
            className="input-warm px-4 py-3 text-[14px]"
          >
            {categorias[2].items.map((item) => (
              <option key={item.id}>{item.name}</option>
            ))}
          </select>
          <button
            onClick={agregarRutina}
            className="rounded-full btn-secondary font-bold text-[13px] py-3 sm:col-span-2"
          >
            ＋ Agregar rutina
          </button>
        </div>
        {errorNuevaRutina && (
          <p
            role="alert"
            className="mt-3 rounded-[14px] border border-suave bg-realce px-4 py-3 text-[13px] font-bold text-oro"
          >
            {errorNuevaRutina}
          </p>
        )}
        <ImportacionExcel />
        {avisoDuplicado && nombresDuplicados.length > 0 && (
          <div
            role="alert"
            className="mt-5 flex items-start justify-between gap-3 rounded-[16px] border border-oro bg-realce px-4 py-3 text-[13px] font-bold text-oro"
          >
            <span>
              {"⚠ Rutinas repetidas (mismo competidor y coreografía): "}
              {nombresDuplicados.join(" · ")}. Revisalas.
            </span>
            <button
              aria-label="Cerrar aviso de duplicado"
              onClick={() => setAvisoDuplicado(null)}
              className="shrink-0 rounded-full p-1 hover:bg-realce-fuerte"
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
            Ordenar vista por:
          </p>
          <div role="group" aria-label="Ordenar vista por" className="flex flex-wrap gap-1.5">
            {["Orden", "Estilo", "Modalidad"].map((item) => (
              <button
                onClick={() => setOrdenRutinas(item)}
                aria-pressed={ordenRutinas === item}
                className="rounded-full px-4 py-2 text-[12px] font-extrabold border"
                style={estiloFiltro(ordenRutinas === item)}
                key={item}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        {ordenPorGrupo && (
          <p
            role="status"
            className="mt-3 rounded-[14px] border border-suave bg-realce px-4 py-3 text-[12px] font-bold text-oro"
          >
            Solo cambia la vista: los números de orden no se modifican. Para arrastrar, volvé a Ordenar por
            Orden.
          </p>
        )}
        {rutinasVisibles.length === 0 ? (
          <div className="mt-6 rounded-[18px] border border-[var(--line)] bg-panel p-6 text-center">
            <p className="font-bold text-[14px]">Sin resultados para estos filtros</p>
            <button
              onClick={limpiarFiltrosRutinas}
              className="mt-3 rounded-full btn-gold px-5 py-2.5 text-[12px] font-bold"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto mt-6">
            <table className="w-full min-w-[760px] lg:min-w-0 text-[13px]">
              <thead>
                <tr className="text-left border-b border-[var(--line)]">
                  <th className="py-3 pr-1 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    <span className="sr-only">Arrastrar</span>
                  </th>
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
                    Estado
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordenPorGrupo
                  ? gruposRutinas.map((seccion) => (
                      <Fragment key={seccion.label}>
                        <tr className="bg-realce">
                          <td
                            colSpan={8}
                            className="py-3 px-3 text-center text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                          >
                            {"— "}
                            {seccion.label}
                            {" —"}
                          </td>
                        </tr>
                        {seccion.items.map((item) => renderFilaRutina(item))}
                      </Fragment>
                    ))
                  : rutinasVista.map((rutina) => renderFilaRutina(rutina))}
                {!ordenPorGrupo && destinoAlFinal && filaDestino}
              </tbody>
            </table>
          </div>
        )}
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
                    htmlFor="rutina-editar-nombre-del-competidor"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Nombre del competidor *
                  </label>
                  <input
                    id="rutina-editar-nombre-del-competidor"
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
                    htmlFor="rutina-editar-nombre-de-la-coreo"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Nombre de la coreo (opcional)
                  </label>
                  <input
                    id="rutina-editar-nombre-de-la-coreo"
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
                    htmlFor="rutina-editar-academia"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Academia
                  </label>
                  <input
                    id="rutina-editar-academia"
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
                    htmlFor="rutina-editar-orden"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Orden
                  </label>
                  <input
                    id="rutina-editar-orden"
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
                    htmlFor="rutina-editar-edad"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Edad
                  </label>
                  <select
                    id="rutina-editar-edad"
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
                    htmlFor="rutina-editar-estilo"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Estilo
                  </label>
                  <select
                    id="rutina-editar-estilo"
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
                    htmlFor="rutina-editar-modalidad"
                    className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-oro"
                  >
                    Modalidad
                  </label>
                  <select
                    id="rutina-editar-modalidad"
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
      </section>
    </div>
  );
}
