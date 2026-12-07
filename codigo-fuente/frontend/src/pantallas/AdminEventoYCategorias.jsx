// Configuración / Admin: datos del evento y categorías.
import { generarId } from "../constantes.js";
import { Trash2 } from "lucide-react";
import { useApp } from "../contexto.js";
import AccesoMesa from "../componentes/AccesoMesa.jsx";
import { nombreRepetido, renombrarCategoria, rutinasQueUsan } from "../categorias.js";
export default function AdminEventoYCategorias() {
  const {
    avisoCategorias,
    categorias,
    criterios,
    evento,
    jueces,
    mostrarAviso,
    nuevosItemsCategoria,
    pedirConfirmacion,
    puntajes,
    rutinas,
    setAvisoCategorias,
    setCategorias,
    setEvento,
    setNuevosItemsCategoria,
    setRutinas,
  } = useApp();
  /** Cambia una parte del título; el nombre completo es la unión de las dos partes. */
  const cambiarTitulo = (cambios) => {
    const nuevo = { ...evento, ...cambios };
    nuevo.name =
      [nuevo.titleFirst.trim(), nuevo.titleSecond.trim()].filter(Boolean).join(" ") || "Competencia";
    setEvento(nuevo);
  };
  /** Renombra una categoría y actualiza las rutinas que la usan (si el nombre no está repetido). */
  const renombrar = (grupo, item, nombre) => {
    if (nombre.trim() && nombreRepetido(grupo, nombre, item.id)) {
      setAvisoCategorias(`Ya existe "${nombre.trim()}" en ${grupo.label}.`);
      return;
    }
    const cambio = renombrarCategoria(categorias, rutinas, grupo.id, item.id, nombre);
    setCategorias(cambio.categorias);
    setRutinas(cambio.rutinas);
    setAvisoCategorias(nombre.trim() ? "" : "El nombre de la categoría no puede quedar vacío.");
  };
  const agregarItem = (grupo) => {
    const nombre = (nuevosItemsCategoria[grupo.id] || "").trim();
    if (!nombre) return;
    if (nombreRepetido(grupo, nombre)) {
      setAvisoCategorias(`Ya existe "${nombre}" en ${grupo.label}.`);
      return;
    }
    setCategorias(
      categorias.map((g) =>
        g.id === grupo.id
          ? { ...g, items: [...g.items, { id: generarId(), name: nombre, color: "#e9b84f" }] }
          : g,
      ),
    );
    setNuevosItemsCategoria({ ...nuevosItemsCategoria, [grupo.id]: "" });
    setAvisoCategorias("");
  };
  const eliminarItem = (grupo, item) => {
    const enUso = rutinasQueUsan(rutinas, grupo.id, item.name).length;
    if (enUso) {
      setAvisoCategorias(
        `No se puede eliminar ${item.name}: la ${enUso === 1 ? "usa 1 rutina" : `usan ${enUso} rutinas`}. Cambiales la categoría primero.`,
      );
      return;
    }
    pedirConfirmacion(item.name, () => {
      setCategorias((anterior) =>
        anterior.map((grupoActual) =>
          grupoActual.id === grupo.id
            ? { ...grupoActual, items: grupoActual.items.filter((otro) => otro.id !== item.id) }
            : grupoActual,
        ),
      );
      setAvisoCategorias(`Categoría ${item.name} eliminada`);
      mostrarAviso(`Categoría ${item.name} eliminada`);
    });
  };
  return (
    <div className="space-y-6">
      <div className="rounded-[24px] bg-tarjeta text-tinta p-6 sm:p-7 flex flex-col lg:flex-row gap-6 justify-between overflow-hidden relative shadow-[0_8px_32px_rgba(0,0,0,0.35)] border border-[var(--line)]">
        <div className="absolute -right-24 -top-24 h-[320px] w-[320px] rounded-full bg-oro/20 blur-[40px]" />
        <div className="relative">
          <h1 className="font-display text-[38px] sm:text-[52px] leading-[0.95] tracking-[-0.03em] font-black">
            Todo listo para
            <br />
            que suene la música.
          </h1>
          <p className="font-body text-[15px] leading-[1.5] text-tenue mt-4 max-w-[520px]">
            Configurá categorías, criterios, jueces y rutinas. Los cambios se reflejan al instante en la vista
            del juez, la pantalla en vivo y el control del organizador.
          </p>
          <div className="flex flex-wrap gap-2 mt-6">
            <span className="chip bg-realce text-tinta-2 border-suave">
              {rutinas.length}
              {" rutinas"}
            </span>
            <span className="chip bg-realce text-tinta-2 border-suave">
              {jueces.filter((juez) => !juez.retired).length}
              {" jueces"}
            </span>
            <span className="chip bg-realce text-tinta-2 border-suave">
              {criterios.length}
              {" criterios"}
            </span>
            <span className="chip btn-gold border-transparent">
              {Object.values(puntajes).reduce((total, valor) => total + Object.keys(valor).length, 0)}
              {" puntajes guardados"}
            </span>
          </div>
        </div>
        <div className="bg-panel text-tinta rounded-[24px] p-6 w-full lg:w-[360px] shrink-0 relative border border-[var(--line)]">
          <p className="font-display text-[18px] font-bold tracking-tight">Datos generales</p>
          <label
            htmlFor="evento-titulo-1"
            className="text-[12px] font-extrabold uppercase tracking-[0.16em] mt-4 block text-oro"
          >
            Nombre del evento
          </label>
          <div className="flex gap-2 mt-1">
            <input
              id="evento-titulo-1"
              aria-label="Nombre del evento, primera parte"
              value={evento.titleFirst}
              onChange={(e) => cambiarTitulo({ titleFirst: e.target.value })}
              className="input-warm w-full min-w-0 px-3 py-2.5 text-[14px] font-medium"
            />
            <input
              aria-label="Nombre del evento, parte destacada en dorado"
              value={evento.titleSecond}
              onChange={(e) => cambiarTitulo({ titleSecond: e.target.value })}
              className="input-warm w-full min-w-0 px-3 py-2.5 text-[14px] font-medium text-oro"
            />
          </div>
          <label
            htmlFor="evento-subtitulo"
            className="text-[12px] font-extrabold uppercase tracking-[0.16em] mt-3 block text-oro"
          >
            Texto sobre el nombre
          </label>
          <input
            id="evento-subtitulo"
            value={evento.subtitle}
            placeholder="Ej.: SAN JUAN • ARGENTINA • 2026"
            onChange={(e) => setEvento({ ...evento, subtitle: e.target.value })}
            className="input-warm w-full px-3 py-2.5 mt-1 text-[14px] font-medium"
          />
          <label
            htmlFor="evento-sede"
            className="text-[12px] font-extrabold uppercase tracking-[0.16em] mt-3 block text-oro"
          >
            Sede
          </label>
          <input
            id="evento-sede"
            value={evento.venue}
            onChange={(e) =>
              setEvento({
                ...evento,
                venue: e.target.value,
              })
            }
            className="input-warm w-full px-3 py-2.5 mt-1 text-[14px] font-medium"
          />
          <label
            htmlFor="evento-fecha"
            className="text-[12px] font-extrabold uppercase tracking-[0.16em] mt-3 block text-oro"
          >
            Fecha
          </label>
          <input
            id="evento-fecha"
            type="date"
            value={evento.date}
            onChange={(e) =>
              setEvento({
                ...evento,
                date: e.target.value,
              })
            }
            className="input-warm w-full px-3 py-2.5 mt-1 text-[14px] font-medium"
          />
        </div>
      </div>
      <section className="rounded-[24px] bg-[var(--card)] p-6 sm:p-7 border border-[var(--line)] shadow-[var(--shadow-soft)]">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <h2 className="font-display text-[28px] font-bold tracking-tight">Categorías</h2>
          <span className="pill bg-realce border-suave text-oro">
            {categorias.reduce((total, grupo) => total + grupo.items.length, 0)}
            {" categorías · 3 grupos configurables"}
          </span>
        </div>
        {avisoCategorias && (
          <p
            role="status"
            className="mt-3 rounded-[14px] border border-suave bg-realce px-4 py-3 text-[13px] font-bold text-oro"
          >
            {avisoCategorias}
          </p>
        )}
        <div className="grid md:grid-cols-3 tablet-two gap-6 mt-6">
          {categorias.map((grupo, indice) => (
            <div className="rounded-[20px] border border-[var(--line)] p-6 bg-panel min-w-0" key={grupo.id}>
              <div className="flex justify-between items-center">
                <h3 className="font-display text-[18px] font-bold">{grupo.label}</h3>
                <label className="flex items-center gap-2 max-[1024px]:min-h-11 text-[12px] font-extrabold uppercase tracking-wider">
                  <span className="text-[var(--muted)]">{grupo.enabled ? "Activo" : "Inactivo"}</span>
                  <input
                    type="checkbox"
                    checked={grupo.enabled}
                    onChange={(e) => {
                      let copia = [...categorias];
                      copia[indice].enabled = e.target.checked;
                      setCategorias(copia);
                    }}
                    className="h-5 w-5 accent-oro rounded"
                  />
                </label>
              </div>
              <div className="space-y-2.5 mt-4">
                {grupo.items.map((item) => (
                  <div className="flex items-center gap-2" key={item.id}>
                    <input
                      value={item.name}
                      aria-label={`Nombre de ${grupo.label.toLowerCase()} ${item.name}`}
                      onChange={(e) => renombrar(grupo, item, e.target.value)}
                      className="input-warm flex-1 min-w-0 px-3 py-2 text-[14px] font-medium"
                    />
                    <button
                      type="button"
                      aria-label={`Eliminar ${item.name}`}
                      onClick={() => eliminarItem(grupo, item)}
                      className="inline-flex shrink-0 items-center justify-center min-h-8 min-w-8 max-[1024px]:min-w-11 text-oro hover:bg-realce rounded-full"
                    >
                      <Trash2 size={16} className="pointer-events-none" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <input
                  placeholder={`Agregar ${grupo.label.toLowerCase()}`}
                  aria-label={`Agregar ${grupo.label.toLowerCase()}`}
                  value={nuevosItemsCategoria[grupo.id] || ""}
                  onKeyDown={(e) => e.key === "Enter" && agregarItem(grupo)}
                  onChange={(e) =>
                    setNuevosItemsCategoria({
                      ...nuevosItemsCategoria,
                      [grupo.id]: e.target.value,
                    })
                  }
                  className="input-warm flex-1 min-w-0 px-3 py-2 text-[13px]"
                />
                <button
                  aria-label={`Agregar ${grupo.label.toLowerCase()}`}
                  onClick={() => agregarItem(grupo)}
                  className="rounded-full bg-realce text-tinta-2 px-4 font-bold text-[14px] border border-[var(--line)]"
                >
                  ＋
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
      <AccesoMesa />
    </div>
  );
}
