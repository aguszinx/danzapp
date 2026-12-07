// Importar participantes desde Excel: plantilla, vista previa, corrección de filas y filas pendientes.
import Dialogo from "./Dialogo.jsx";
import { useRef, useState } from "react";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import { useApp } from "../contexto.js";
import { generarId } from "../constantes.js";
import { crearXlsx, leerCsv, leerXlsx } from "../xlsx.js";
import { analizarPlanilla, avisosDuplicado, hojasPlantilla, validarFila } from "../importacion.js";
import { descargarArchivo } from "../exportar.js";

const CLAVE_PENDIENTES = "danzapp_importacion_pendiente";
const leerPendientes = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_PENDIENTES)) || [];
  } catch {
    return [];
  }
};
const guardarPendientes = (filas) => {
  try {
    if (filas.length) localStorage.setItem(CLAVE_PENDIENTES, JSON.stringify(filas));
    else localStorage.removeItem(CLAVE_PENDIENTES);
  } catch {}
};

export default function ImportacionExcel() {
  const { categorias, rutinas, setRutinas, mostrarAviso } = useApp();
  const [filas, setFilas] = useState(null); // filas en revisión (null = diálogo cerrado)
  const [pendientes, setPendientes] = useState(leerPendientes); // filas con errores guardadas para después
  const [error, setError] = useState("");
  const inputRef = useRef(null);
  const opciones = (grupoId) => categorias.find((g) => g.id === grupoId)?.items.map((i) => i.name) || [];

  const descargarPlantilla = () => {
    const bytes = crearXlsx(hojasPlantilla(categorias));
    descargarArchivo(
      "Planilla de participantes DanzApp.xlsx",
      bytes,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    mostrarAviso("Plantilla descargada: completala y volvé a importarla");
  };

  const abrirArchivo = async (archivo) => {
    setError("");
    try {
      const filasLeidas = /\.csv$/i.test(archivo.name)
        ? leerCsv(await archivo.text())
        : await leerXlsx(await archivo.arrayBuffer());
      const resultado = analizarPlanilla(filasLeidas, categorias, rutinas);
      if (resultado.error) {
        setError(resultado.error);
        return;
      }
      setFilas(resultado.filas);
    } catch (e) {
      setError(e.message || "No se pudo leer la planilla.");
    }
  };

  /** Vuelve a validar una fila después de corregirla. */
  const cambiarFila = (id, campo, valor) =>
    setFilas((actuales) => {
      const indice = actuales.findIndex((f) => f.id === id);
      const fila = actuales[indice];
      const { datos, errores } = validarFila({ ...fila.datos, [campo]: valor }, categorias);
      const { repetida, aviso } = avisosDuplicado(datos, rutinas, actuales.slice(0, indice));
      const nueva = {
        ...fila,
        datos,
        errores,
        aviso,
        repetida,
        // Al quedar sin errores se marca para agregar (si no es una rutina repetida).
        incluir: errores.length ? false : fila.errores.length ? !repetida : fila.incluir,
      };
      return actuales.map((f) => (f.id === id ? nueva : f));
    });

  const paraAgregar = (filas || []).filter((f) => f.incluir && !f.errores.length);
  const conErrores = (filas || []).filter((f) => f.errores.length);

  const agregar = () => {
    let orden = rutinas.length ? Math.max(...rutinas.map((r) => r.order)) : 0;
    const nuevas = paraAgregar.map((f) => ({
      id: generarId(),
      order: ++orden,
      competitor: f.datos.competitor,
      choreo: f.datos.choreo,
      academy: f.datos.academy,
      edad: f.datos.edad,
      estilo: f.datos.estilo,
      modalidad: f.datos.modalidad,
      name: f.datos.choreo || f.datos.competitor,
    }));
    if (nuevas.length) setRutinas((anteriores) => [...anteriores, ...nuevas]);
    // Las filas con errores quedan pendientes para corregirlas sin volver a subir la planilla.
    setPendientes(conErrores);
    guardarPendientes(conErrores);
    setFilas(null);
    mostrarAviso(
      `${nuevas.length} ${nuevas.length === 1 ? "rutina agregada" : "rutinas agregadas"}` +
        (conErrores.length ? ` · ${conErrores.length} con errores quedaron pendientes` : ""),
    );
  };

  const celdaEditable = (fila, campo) => {
    const valor = fila.datos[campo] || "";
    const grupo = { edad: "edad", estilo: "estilo", modalidad: "mod" }[campo];
    if (!fila.errores.length) return <span>{valor || "—"}</span>;
    if (grupo)
      return (
        <select
          value={opciones(grupo).includes(valor) ? valor : ""}
          onChange={(e) => cambiarFila(fila.id, campo, e.target.value)}
          aria-label={`${campo} de la fila ${fila.numero}`}
          className="input-warm w-full min-w-[110px] px-2 py-1.5 text-[12px]"
        >
          <option value="">{valor ? `«${valor}» ✗` : "Elegir…"}</option>
          {opciones(grupo).map((nombre) => (
            <option key={nombre}>{nombre}</option>
          ))}
        </select>
      );
    return (
      <input
        value={valor}
        onChange={(e) => cambiarFila(fila.id, campo, e.target.value)}
        aria-label={`${campo} de la fila ${fila.numero}`}
        className="input-warm w-full min-w-[120px] px-2 py-1.5 text-[12px]"
      />
    );
  };

  return (
    <div className="mt-5 rounded-[18px] border border-[var(--line)] bg-panel p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-display text-[16px] font-bold flex items-center gap-2">
          <FileSpreadsheet size={18} className="text-oro" />
          {" Cargar participantes desde Excel"}
        </p>
        <p className="text-[12px] text-tenue mt-1">
          Descargá la plantilla, completala y subila: vas a ver una vista previa antes de agregar.
        </p>
        {error && (
          <p role="alert" className="mt-2 text-[12px] font-bold text-oro">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={descargarPlantilla}
          className="rounded-full btn-secondary px-4 py-2.5 text-[12px] font-bold"
        >
          Descargar plantilla
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.csv"
          className="hidden"
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            e.target.value = "";
            if (archivo) abrirArchivo(archivo);
          }}
        />
        <button
          onClick={() => inputRef.current?.click()}
          className="rounded-full btn-gold px-4 py-2.5 text-[12px] font-bold flex items-center gap-1"
        >
          <Upload size={14} />
          {" Importar planilla"}
        </button>
        {pendientes.length > 0 && (
          <button
            onClick={() => setFilas(pendientes)}
            className="rounded-full border border-oro text-oro px-4 py-2.5 text-[12px] font-bold"
          >
            {`Corregir ${pendientes.length} ${pendientes.length === 1 ? "fila pendiente" : "filas pendientes"}`}
          </button>
        )}
      </div>
      {filas && (
        <Dialogo
          onCerrar={() => setFilas(null)}
          aria-label="Vista previa de la importación"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"
        >
          <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-[24px] bg-tarjeta border border-[var(--line)] shadow-2xl">
            <div className="p-5 sm:p-6 border-b border-[var(--line)] flex justify-between gap-3">
              <div>
                <h2 className="font-display text-[22px] font-black">Vista previa de la importación</h2>
                <p className="text-[12px] text-tenue mt-1">
                  {`${paraAgregar.length} para agregar · ${conErrores.length} con errores (podés corregirlos acá o dejarlos pendientes)`}
                </p>
              </div>
              <button
                aria-label="Cerrar"
                onClick={() => setFilas(null)}
                className="p-2 rounded-full btn-secondary shrink-0 self-start"
              >
                <X size={16} />
              </button>
            </div>
            <div className="overflow-auto p-3 sm:p-5">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[12px] uppercase tracking-[0.12em] text-tenue">
                    <th className="p-2">Agregar</th>
                    <th className="p-2">Fila</th>
                    <th className="p-2">Competidor</th>
                    <th className="p-2">Coreografía</th>
                    <th className="p-2">Academia</th>
                    <th className="p-2">Edad</th>
                    <th className="p-2">Estilo</th>
                    <th className="p-2">Modalidad</th>
                    <th className="p-2">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((fila) => (
                    <tr className="border-t border-[var(--line)] align-top" key={fila.id}>
                      <td className="p-2">
                        <input
                          type="checkbox"
                          aria-label={`Agregar fila ${fila.numero}`}
                          checked={fila.incluir && !fila.errores.length}
                          disabled={fila.errores.length > 0}
                          onChange={(e) =>
                            setFilas((actuales) =>
                              actuales.map((f) =>
                                f.id === fila.id ? { ...f, incluir: e.target.checked } : f,
                              ),
                            )
                          }
                          className="h-4 w-4 accent-oro"
                        />
                      </td>
                      <td className="p-2 text-tenue">{fila.numero}</td>
                      <td className="p-2">{celdaEditable(fila, "competitor")}</td>
                      <td className="p-2">{celdaEditable(fila, "choreo")}</td>
                      <td className="p-2">{celdaEditable(fila, "academy")}</td>
                      <td className="p-2">{celdaEditable(fila, "edad")}</td>
                      <td className="p-2">{celdaEditable(fila, "estilo")}</td>
                      <td className="p-2">{celdaEditable(fila, "modalidad")}</td>
                      <td className="p-2 min-w-[180px]">
                        {fila.errores.length ? (
                          <span className="font-bold text-peligro">{fila.errores.join(" · ")}</span>
                        ) : fila.aviso ? (
                          <span className="font-bold text-oro">{fila.aviso}</span>
                        ) : (
                          <span className="font-bold" style={{ color: "rgb(var(--fg-exito))" }}>
                            Lista
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-4 sm:p-5 border-t border-[var(--line)] flex flex-wrap justify-end gap-2">
              <button
                onClick={() => {
                  setPendientes([]);
                  guardarPendientes([]);
                  setFilas(null);
                }}
                className="rounded-full btn-secondary px-5 py-3 text-[13px] font-bold"
              >
                Descartar todo
              </button>
              <button
                onClick={agregar}
                className="rounded-full btn-gold px-5 py-3 text-[13px] font-extrabold"
              >
                {paraAgregar.length
                  ? `Agregar ${paraAgregar.length} ${paraAgregar.length === 1 ? "rutina" : "rutinas"}`
                  : "Guardar pendientes y cerrar"}
                {conErrores.length && paraAgregar.length ? " (el resto queda pendiente)" : ""}
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </div>
  );
}
