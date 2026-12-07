// Pestañas del organizador (no se muestran en la tablet del juez).
import { useApp } from "../contexto.js";
export default function Navegacion() {
  const { pantalla, setPantalla } = useApp();
  return (
    <nav className="sm:sticky top-[var(--safe-area-inset-top)] z-50 bg-fondo/95 backdrop-blur border-b border-[var(--line)]">
      <div className="w-full px-4 flex flex-wrap gap-x-5 lg:gap-x-8">
        {[
          ["admin", "Configuración / Admin"],
          ["rutinas", "Rutinas"],
          ["juez", "Vista Juez"],
          ["vivo", "Configuración del Vivo"],
          ["proyeccion", "Proyección en vivo"],
          ["org", "Organizador"],
        ].map(([id, titulo]) => {
          const activa = pantalla === id;
          return (
            <button
              onClick={() => setPantalla(id)}
              className={`relative whitespace-nowrap py-3 lg:py-4 text-[12px] font-extrabold uppercase tracking-[0.14em] transition-colors ${activa ? "text-oro" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}
              key={id}
            >
              {titulo}
              {activa && <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-oro rounded-full" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
