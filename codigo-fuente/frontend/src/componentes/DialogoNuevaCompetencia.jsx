import { X } from "lucide-react";
import Dialogo from "./Dialogo.jsx";
import { CATEGORIAS_INICIALES, CRITERIOS_INICIALES, JUECES_INICIALES } from "../constantes.js";
// Confirmación antes de empezar una competencia nueva.
import { useApp } from "../contexto.js";
export default function DialogoNuevaCompetencia() {
  const {
    mostrarAviso,
    setAireBannerUrl,
    setAireEnviado,
    setAireRutinaId,
    setAireVistaPrevia,
    setAvisoDuplicado,
    setCategorias,
    setConfirmarNuevaCompetencia,
    setCriterios,
    setDescartarExtremos,
    setDevAutenticado,
    setDevClave,
    setDevError,
    setDevUsuario,
    setErrorNuevaRutina,
    setEvento,
    setFiltroRutinasEdad,
    setFiltroRutinasEstado,
    setFiltroRutinasEstilo,
    setFiltroRutinasModalidad,
    setIndiceRutina,
    setJueces,
    setLogoUrl,
    setPuntajes,
    setRutinaEditando,
    setRutinas,
    setVivoBannerUrl,
    setVivoRutinaId,
    setVivoVistaPrevia,
  } = useApp();
  const nuevaCompetencia = () => {
    setEvento({
      name: "Mendoza Salsa Fest",
      subtitle: "MENDOZA • ARGENTINA • 2026",
      titleFirst: "Mendoza",
      titleSecond: "Salsa Fest",
      fontFirst: "Fraunces",
      fontSecond: "Fraunces",
      venue: "",
      date: "",
      logoUrl: "",
    });
    setLogoUrl("");
    setVivoBannerUrl("");
    setVivoVistaPrevia("Resultados");
    setAireBannerUrl("");
    setAireRutinaId(null);
    setAireEnviado(false);
    setAireVistaPrevia("Resultados");
    setCategorias(CATEGORIAS_INICIALES);
    setCriterios(CRITERIOS_INICIALES);
    setDescartarExtremos(true);
    setJueces(JUECES_INICIALES);
    setRutinas([]);
    setPuntajes({});
    setVivoRutinaId(null);
    setIndiceRutina(0);
    setConfirmarNuevaCompetencia(false);
    setDevAutenticado(false);
    setDevUsuario("");
    setDevClave("");
    setDevError("");
    setFiltroRutinasEstado("Todas");
    setFiltroRutinasEdad("Todas");
    setFiltroRutinasEstilo("Todos");
    setFiltroRutinasModalidad("Todas");
    setAvisoDuplicado(null);
    setRutinaEditando(null);
    setErrorNuevaRutina("");
    mostrarAviso("Competencia nueva creada con base limpia");
  };
  return (
    <Dialogo
      onCerrar={() => setConfirmarNuevaCompetencia(false)}
      aria-label="¿Nueva competencia?"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[24px] bg-tarjeta p-7 shadow-2xl border border-[var(--line)]">
        <div className="flex justify-between items-start">
          <h2 className="font-display text-[24px] font-black tracking-tight">¿Nueva competencia?</h2>
          <button
            onClick={() => setConfirmarNuevaCompetencia(false)}
            aria-label="Cerrar"
            className="p-2 rounded-full btn-secondary"
          >
            <X size={16} />
          </button>
        </div>
        <p className="text-[13px] text-[var(--muted)] mt-3 leading-[1.5]">
          Se borrarán rutinas, puntajes y jueces personalizados y se volverá a la base limpia. Esta acción
          solo afecta a esta sesión.
        </p>
        <div className="flex gap-2 mt-6">
          <button
            onClick={() => setConfirmarNuevaCompetencia(false)}
            className="flex-1 rounded-full border border-[var(--line)] btn-secondary py-3 font-bold text-[13px]"
          >
            Cancelar
          </button>
          <button
            onClick={nuevaCompetencia}
            className="flex-1 rounded-full btn-gold py-3 font-bold text-[13px]"
          >
            Sí, empezar de cero
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
