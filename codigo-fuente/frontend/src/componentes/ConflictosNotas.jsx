// Notas en conflicto: la tablet mandó (tarde, sin conexión) una nota distinta de la que cargó la mesa.
// La mesa compara las dos y elige cuál vale.
import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useApp } from "../contexto.js";

export default function ConflictosNotas() {
  const { criterios, jueces, rutinas, puntajes, mostrarAviso } = useApp();
  const [conflictos, setConflictos] = useState([]);
  const [error, setError] = useState("");

  const leer = () =>
    fetch("/api/conflictos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setConflictos)
      .catch(() => {});
  useEffect(() => {
    leer();
    const temporizador = setInterval(leer, 5000);
    return () => clearInterval(temporizador);
  }, []);

  const elegir = async (conflicto, eleccion) => {
    setError("");
    const respuesta = await fetch(`/api/conflictos/${conflicto.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ elegir: eleccion }),
    }).catch(() => null);
    if (!respuesta?.ok) {
      setError((await respuesta?.json().catch(() => ({})))?.error || "No se pudo resolver el conflicto.");
      return;
    }
    mostrarAviso(eleccion === "tablet" ? "Se usó la nota de la tablet" : "Se mantuvo la nota de la mesa");
    leer();
  };

  if (!conflictos.length) return null;
  return (
    <section
      role="alert"
      className="rounded-[24px] border border-peligro bg-panel p-5 sm:p-6 shadow-[var(--shadow-soft)]"
    >
      <h2 className="font-display text-[20px] font-bold flex items-center gap-2">
        <AlertTriangle size={20} className="text-peligro" />
        {conflictos.length === 1 ? " 1 nota en conflicto" : ` ${conflictos.length} notas en conflicto`}
      </h2>
      <p className="text-[13px] text-tenue mt-1">
        Una tablet mandó, después de recuperar la conexión, una nota distinta de la que había cargado la mesa.
        Mientras tanto vale la de la mesa. Compará y elegí.
      </p>
      {error && <p className="mt-2 text-[13px] font-bold text-peligro">{error}</p>}
      <div className="mt-4 space-y-4">
        {conflictos.map((conflicto) => {
          const juez = jueces.find((j) => j.id === conflicto.judge_id);
          const rutina = rutinas.find((r) => r.id === conflicto.routine_id);
          const mesa = puntajes[conflicto.judge_id]?.[conflicto.routine_id]?.values || {};
          return (
            <div className="rounded-[18px] border border-[var(--line)] bg-tarjeta p-4" key={conflicto.id}>
              <p className="font-bold">
                {juez?.name || "Juez"}
                {" · "}
                {rutina ? `N.º ${rutina.order} ${rutina.competitor}` : "rutina eliminada"}
              </p>
              <table className="mt-3 text-[13px] w-full max-w-[520px]">
                <thead>
                  <tr className="text-left text-[12px] uppercase tracking-[0.12em] text-tenue">
                    <th className="py-1">Criterio</th>
                    <th className="py-1">Mesa (vale ahora)</th>
                    <th className="py-1">Tablet</th>
                  </tr>
                </thead>
                <tbody>
                  {criterios.map((criterio) => {
                    const distinta = mesa[criterio.id] !== conflicto.values[criterio.id];
                    return (
                      <tr className="border-t border-[var(--line)]" key={criterio.id}>
                        <td className="py-1.5">{criterio.name}</td>
                        <td className="py-1.5 font-display font-black">{mesa[criterio.id] ?? "—"}</td>
                        <td className={`py-1.5 font-display font-black ${distinta ? "text-oro" : ""}`}>
                          {conflicto.values[criterio.id] ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => elegir(conflicto, "mesa")}
                  className="rounded-full btn-secondary px-4 py-2 text-[12px] font-bold"
                >
                  Mantener la de la mesa
                </button>
                <button
                  onClick={() => elegir(conflicto, "tablet")}
                  className="rounded-full btn-gold px-4 py-2 text-[12px] font-bold"
                >
                  Usar la de la tablet
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
