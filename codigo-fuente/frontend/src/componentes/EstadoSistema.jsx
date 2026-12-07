// Estado actualizado del servidor y acceso al informe descargable.
import Dialogo from "./Dialogo.jsx";
import { useEffect, useState } from "react";
import { FileWarning, Stethoscope, X } from "lucide-react";

export default function EstadoSistema() {
  const [problemas, setProblemas] = useState([]);
  const [error, setError] = useState(false);
  const [cargado, setCargado] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [verificacion, setVerificacion] = useState(null); // null: cerrado · "cargando" · lista de chequeos
  const verificar = async () => {
    setVerificacion("cargando");
    try {
      const respuesta = await fetch("/api/diagnostico/verificar", { cache: "no-store" });
      setVerificacion(respuesta.ok ? await respuesta.json() : []);
    } catch {
      setVerificacion([]);
    }
  };

  useEffect(() => {
    let activo = true;
    const leer = async () => {
      try {
        const respuesta = await fetch("/api/diagnostico/problemas", { cache: "no-store" });
        if (!respuesta.ok) throw new Error("Diagnóstico no disponible");
        const datos = await respuesta.json();
        if (activo) {
          setProblemas(datos);
          setError(false);
          setCargado(true);
        }
      } catch {
        if (activo) {
          setError(true);
          setCargado(true);
        }
      }
    };
    leer();
    const temporizador = setInterval(leer, abierto ? 5000 : 15000);
    return () => {
      activo = false;
      clearInterval(temporizador);
    };
  }, [abierto]);

  const graves = problemas.filter((p) => p.gravedad === "Grave").length;
  const resumen = !cargado
    ? "Consultando el sistema…"
    : error
      ? "No se pudo consultar el diagnóstico"
      : problemas.length
        ? `${problemas.length} ${problemas.length === 1 ? "problema detectado" : "problemas detectados"}${graves ? ` (${graves} ${graves === 1 ? "grave" : "graves"})` : ""}`
        : "Sistema sin problemas detectados";
  return (
    <section
      className={`mb-4 rounded-[20px] border p-4 ${graves ? "border-peligro bg-panel" : "border-[var(--line)] bg-[var(--card)]"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[14px] font-bold" role="status">
          <Stethoscope size={18} className={graves ? "text-peligro" : "text-oro"} /> {resumen}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={verificar}
            className="rounded-full btn-gold px-4 py-2 text-[12px] font-bold min-h-[44px]"
          >
            Verificar todo
          </button>
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="rounded-full btn-secondary px-4 py-2 text-[12px] font-bold min-h-[44px]"
          >
            Ver diagnóstico en vivo
          </button>
        </div>
      </div>
      {verificacion && (
        <Dialogo
          onCerrar={() => setVerificacion(null)}
          cerrarAlTocarFondo
          aria-labelledby="titulo-verificacion"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[24px] border border-[var(--line)] bg-[var(--card)] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h2 id="titulo-verificacion" className="font-display text-xl font-bold">
                Verificación antes del evento
              </h2>
              <button
                type="button"
                onClick={() => setVerificacion(null)}
                aria-label="Cerrar verificación"
                className="btn-secondary rounded-full p-2 min-h-[44px] min-w-[44px]"
              >
                <X size={20} />
              </button>
            </div>
            {verificacion === "cargando" ? (
              <p className="mt-4 text-sm text-[var(--muted)]">Verificando…</p>
            ) : (
              <>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {`${verificacion.filter((c) => c.ok).length} de ${verificacion.length} en orden.`}
                </p>
                <ul className="mt-4 space-y-2">
                  {verificacion.map((c) => (
                    <li
                      key={c.nombre}
                      className="rounded-[14px] bg-tarjeta border border-[var(--line)] px-4 py-3 text-[13px]"
                    >
                      <p
                        className="font-bold"
                        style={{ color: c.ok ? "rgb(var(--fg-exito))" : "rgb(var(--fg-peligro))" }}
                      >
                        {c.ok ? "✓ " : "✗ "}
                        {c.nombre}
                      </p>
                      <p className="text-tinta-2 mt-1">{c.detalle}</p>
                      {!c.ok && c.hacer && <p className="text-oro mt-1">Qué hacer: {c.hacer}</p>}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={verificar}
                  className="mt-5 rounded-full btn-secondary px-4 py-3 text-[12px] font-bold"
                >
                  Volver a verificar
                </button>
              </>
            )}
          </div>
        </Dialogo>
      )}
      {abierto && (
        <Dialogo
          onCerrar={() => setAbierto(false)}
          cerrarAlTocarFondo
          aria-labelledby="titulo-diagnostico"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[24px] border border-[var(--line)] bg-[var(--card)] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h2 id="titulo-diagnostico" className="font-display text-xl font-bold">
                Diagnóstico en vivo
              </h2>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar diagnóstico"
                className="btn-secondary rounded-full p-2 min-h-[44px] min-w-[44px]"
              >
                <X size={20} />
              </button>
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">Se actualiza cada 5 segundos. {resumen}.</p>
            {!error && problemas.length > 0 && (
              <ol className="mt-4 space-y-2">
                {problemas.map((p, i) => (
                  <li
                    key={`${p.que}-${i}`}
                    className="rounded-[14px] bg-tarjeta border border-[var(--line)] px-4 py-3 text-[13px]"
                  >
                    <p className={`font-bold ${p.gravedad === "Grave" ? "text-peligro" : "text-oro"}`}>
                      {p.gravedad === "Grave" ? "● " : "○ "}
                      {p.que}
                    </p>
                    <p className="text-tinta-2 mt-1">{p.hacer}</p>
                  </li>
                ))}
              </ol>
            )}
            <a
              href="/api/diagnostico/informe"
              download
              className="mt-5 inline-flex rounded-full btn-secondary px-4 py-3 text-[12px] font-bold items-center gap-2"
            >
              <FileWarning size={16} /> Descargar informe
            </a>
          </div>
        </Dialogo>
      )}
    </section>
  );
}
