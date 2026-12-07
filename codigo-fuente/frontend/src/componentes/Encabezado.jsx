// Logo, título del evento y botón de modo día/noche.
import { Maximize, Minimize, Moon, Sun } from "lucide-react";
import { useApp } from "../contexto.js";
import { inicialesEvento } from "../constantes.js";
export default function Encabezado() {
  const {
    evento,
    inputLogoRef,
    logoUrl,
    modoDia,
    setLogoUrl,
    setModoDia,
    pantallaCompleta,
    errorPantallaCompleta,
    setErrorPantallaCompleta,
  } = useApp();
  const alternarPantallaCompleta = async () => {
    try {
      setErrorPantallaCompleta("");
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else throw Error("sin soporte");
    } catch {
      setErrorPantallaCompleta("Pantalla completa no disponible en este navegador.");
    }
  };
  /** Fuente CSS para cada opción del menú de desarrollador. */
  const familiaFuente = (opcion) =>
    opcion === "Manrope"
      ? "'Manrope', ui-sans-serif, system-ui, sans-serif"
      : opcion === "Georgia serif"
        ? "Georgia, serif"
        : opcion === "Arial sans"
          ? "Arial, Helvetica, sans-serif"
          : "'Fraunces', Georgia, serif";
  const alternarModoDia = () => {
    const siguiente = !modoDia;
    document.documentElement.classList.toggle("dia", siguiente);
    try {
      localStorage.setItem("danzapp_tema", siguiente ? "dia" : "noche");
    } catch {}
    setModoDia(siguiente);
  };
  return (
    <div className="bg-fondo border-b border-[var(--line)]">
      <div>
        <div className="px-3 sm:px-5 lg:px-7 py-3 sm:py-4 flex items-center gap-3 sm:gap-4 min-w-0">
          <div
            className="flex h-11 w-11 sm:h-[52px] sm:w-[52px] text-[18px] sm:text-[22px] shrink-0 items-center justify-center overflow-hidden rounded-[14px] sm:rounded-[18px] bg-panel text-oro font-black shadow-[0_8px_24px_rgba(0,0,0,0.35)] font-display border border-[var(--line)]"
            aria-label="Logo de la competencia"
          >
            {logoUrl ? (
              <img src={logoUrl} alt="Logo" className="h-full w-full object-cover" />
            ) : (
              inicialesEvento(evento)
            )}
          </div>
          <input
            ref={inputLogoRef}
            className="hidden"
            type="file"
            accept="image/*"
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              if (archivo) {
                setLogoUrl(URL.createObjectURL(archivo));
              }
            }}
          />
          <div className="min-w-0 flex-1">
            {evento.subtitle.trim() && (
              <div className="text-[12px] sm:text-[12px] font-extrabold uppercase tracking-[0.16em] text-oro leading-tight truncate">
                {evento.subtitle}
              </div>
            )}
            <h1
              className="text-[20px] sm:text-[26px] md:text-[32px] leading-[1.05] font-black tracking-[-0.01em] mt-1 min-w-0 break-words"
              aria-label={evento.name}
            >
              {evento.titleFirst && (
                <span
                  style={{
                    fontFamily: familiaFuente(evento.fontFirst),
                  }}
                >
                  {evento.titleFirst}
                </span>
              )}
              {evento.titleFirst && evento.titleSecond && <span> </span>}
              {evento.titleSecond && (
                <span
                  className="gold-text"
                  style={{
                    fontFamily: familiaFuente(evento.fontSecond),
                  }}
                >
                  {evento.titleSecond}
                </span>
              )}
              {!evento.titleFirst && !evento.titleSecond && (
                <span
                  style={{
                    fontFamily: familiaFuente(evento.fontFirst),
                  }}
                >
                  Competencia
                </span>
              )}
            </h1>
          </div>
          {/* En pantallas chicas los botones son solo íconos para no aplastar el título. */}
          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={alternarPantallaCompleta}
              aria-pressed={pantallaCompleta}
              aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"}
              title={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"}
              className="btn-secondary inline-flex items-center justify-center gap-1.5 rounded-full h-11 min-w-11 px-3 sm:px-4 text-[12px] font-bold"
            >
              {pantallaCompleta ? (
                <Minimize size={18} aria-hidden="true" />
              ) : (
                <Maximize size={18} aria-hidden="true" />
              )}
              <span className="hidden md:inline">{pantallaCompleta ? "Salir" : "Pantalla completa"}</span>
            </button>
            <button
              type="button"
              onClick={alternarModoDia}
              aria-pressed={modoDia}
              aria-label={modoDia ? "Cambiar a modo noche" : "Cambiar a modo día"}
              title={modoDia ? "Cambiar a modo noche" : "Cambiar a modo día"}
              className="btn-secondary inline-flex items-center justify-center gap-1.5 rounded-full h-11 min-w-11 px-3 sm:px-4 text-[12px] font-extrabold uppercase tracking-[0.12em]"
            >
              {modoDia ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
              <span className="hidden md:inline">{modoDia ? "Modo noche" : "Modo día"}</span>
            </button>
          </div>
        </div>
        {errorPantallaCompleta && (
          <p role="status" className="px-3 sm:px-5 lg:px-7 pb-2 text-sm text-oro">
            {errorPantallaCompleta}
          </p>
        )}
      </div>
    </div>
  );
}
