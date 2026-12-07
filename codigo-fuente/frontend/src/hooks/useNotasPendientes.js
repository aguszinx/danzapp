// Notas que la tablet guardó sin conexión: se reintentan cada 5 s y al volver el Wi-Fi.
import { useCallback, useEffect, useRef, useState } from "react";
import { encolarPendiente, enviarNotaJuez, leerPendientes, quitarPendiente } from "../envioNotas.js";

const INTERVALO_REINTENTO_MS = 5000;

/** @param {string} codigoJuez  Código del juez en la tablet; "" en la mesa (no hace nada). */
export function useNotasPendientes(codigoJuez) {
  const [pendientes, setPendientes] = useState(() => (codigoJuez ? leerPendientes(codigoJuez) : []));
  const [problemas, setProblemas] = useState([]); // [{ rutinaId, motivo }] notas que la mesa no aceptó
  const enviandoRef = useRef(false);

  const reintentar = useCallback(async () => {
    if (!codigoJuez || enviandoRef.current) return;
    enviandoRef.current = true;
    try {
      for (const pendiente of leerPendientes(codigoJuez)) {
        const resultado = await enviarNotaJuez(codigoJuez, pendiente.cuerpo);
        if (resultado.estado === "sin-red") break; // sigue sin conexión: se prueba más tarde
        quitarPendiente(codigoJuez, pendiente.cuerpo.routine_id);
        if (resultado.estado === "rechazada")
          setProblemas((anteriores) => [
            ...anteriores,
            { rutinaId: pendiente.cuerpo.routine_id, motivo: resultado.motivo },
          ]);
      }
    } finally {
      enviandoRef.current = false;
      setPendientes(leerPendientes(codigoJuez));
    }
  }, [codigoJuez]);

  useEffect(() => {
    if (!codigoJuez) return undefined;
    reintentar();
    const temporizador = setInterval(reintentar, INTERVALO_REINTENTO_MS);
    window.addEventListener("online", reintentar);
    return () => {
      clearInterval(temporizador);
      window.removeEventListener("online", reintentar);
    };
  }, [codigoJuez, reintentar]);

  /** Guarda una nota para enviarla después. Devuelve false si el navegador no pudo guardarla. */
  const encolar = (juezId, cuerpo) => {
    const guardada = encolarPendiente(codigoJuez, juezId, cuerpo);
    setPendientes(leerPendientes(codigoJuez));
    return guardada;
  };

  return { pendientes, problemas, descartarProblemas: () => setProblemas([]), encolar };
}
