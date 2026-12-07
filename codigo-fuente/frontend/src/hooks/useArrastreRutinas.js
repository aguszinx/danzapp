// Reordenar rutinas arrastrando la fila (mouse o dedo), con desplazamiento automático
// cuando el puntero se acerca al borde superior o inferior de la ventana.
import { useEffect, useRef, useState } from "react";

const SELECTOR_FILA = "tr[data-routine-id]";
const MARGEN_AUTOSCROLL = 80; // px desde el borde de la ventana

/** "before" o "after" según en qué mitad de la fila está el puntero. */
function mitadDeFila(y, fila) {
  const caja = fila.getBoundingClientRect();
  return y < caja.top + caja.height / 2 ? "before" : "after";
}

/** Mueve la rutina `id` antes o después de `destino.id` y renumera el orden. */
export function reordenarRutinas(rutinasOrdenadas, id, destino) {
  if (!id || !destino || id === destino.id) return null;
  const lista = [...rutinasOrdenadas];
  const desde = lista.findIndex((rutina) => rutina.id === id);
  if (desde < 0) return null;
  const [movida] = lista.splice(desde, 1);
  let hasta = lista.findIndex((rutina) => rutina.id === destino.id);
  if (hasta < 0) return null;
  if (destino.position === "after") hasta += 1;
  lista.splice(hasta, 0, movida);
  return lista.map((rutina, indice) => ({ ...rutina, order: indice + 1 }));
}

/**
 * @param {object} opciones
 * @param {object[]} opciones.rutinasOrdenadas
 * @param {(rutinas: object[]) => void} opciones.setRutinas
 * @param {boolean} opciones.habilitado  Solo se puede arrastrar con la vista ordenada por "Orden".
 */
export function useArrastreRutinas({ rutinasOrdenadas, setRutinas, habilitado }) {
  const [arrastrandoId, setArrastrandoId] = useState(null);
  const [destinoArrastre, setDestinoArrastre] = useState(null); // { id, position: "before" | "after" }
  const [fantasmaArrastre, setFantasmaArrastre] = useState(null); // tarjeta que sigue al puntero

  const arrastrandoIdRef = useRef(null);
  const destinoRef = useRef(null);
  const punteroRef = useRef(null);
  const desfasePunteroRef = useRef({ x: 0, y: 0 }); // dónde se agarró la fila
  const autoScrollRef = useRef(null);

  const fijarDestino = (destino) => {
    destinoRef.current = destino;
    setDestinoArrastre(destino);
  };

  /** Calcula sobre qué fila (y qué mitad) está el puntero. */
  const actualizarDestino = (x, y) => {
    const idArrastrada = arrastrandoIdRef.current;
    if (!idArrastrada) return;
    const filas = Array.from(document.querySelectorAll(SELECTOR_FILA));
    if (!filas.length) return;
    let fila = document.elementFromPoint(x, y)?.closest?.(SELECTOR_FILA);
    if (!fila) {
      // Fuera de la tabla: arriba de la primera fila o debajo de la última.
      const extremo =
        y < filas[0].getBoundingClientRect().top
          ? { id: filas[0].dataset.routineId || "", position: "before" }
          : y > filas[filas.length - 1].getBoundingClientRect().bottom
            ? { id: filas[filas.length - 1].dataset.routineId || "", position: "after" }
            : null;
      if (extremo) {
        fijarDestino(extremo.id === idArrastrada ? null : extremo);
        return;
      }
      fila = filas.find((f) => {
        const caja = f.getBoundingClientRect();
        return y >= caja.top && y <= caja.bottom;
      });
      if (!fila) return;
    }
    const id = fila.dataset.routineId || "";
    if (!id || id === idArrastrada) {
      fijarDestino(null);
      return;
    }
    fijarDestino({ id, position: mitadDeFila(y, fila) });
  };

  const detenerAutoScroll = () => {
    if (autoScrollRef.current !== null) {
      cancelAnimationFrame(autoScrollRef.current);
      autoScrollRef.current = null;
    }
  };
  const iniciarAutoScroll = () => {
    if (autoScrollRef.current !== null) return;
    const paso = () => {
      const puntero = punteroRef.current;
      if (!puntero || !arrastrandoIdRef.current) {
        autoScrollRef.current = null;
        return;
      }
      const distanciaArriba = puntero.y;
      const distanciaAbajo = window.innerHeight - puntero.y;
      let velocidad = 0;
      if (distanciaArriba < MARGEN_AUTOSCROLL) {
        velocidad = -(4 + ((MARGEN_AUTOSCROLL - distanciaArriba) / MARGEN_AUTOSCROLL) * 14);
      } else if (distanciaAbajo < MARGEN_AUTOSCROLL) {
        velocidad = 4 + ((MARGEN_AUTOSCROLL - distanciaAbajo) / MARGEN_AUTOSCROLL) * 14;
      }
      if (velocidad !== 0) window.scrollBy(0, velocidad);
      actualizarDestino(puntero.x, puntero.y);
      autoScrollRef.current = requestAnimationFrame(paso);
    };
    autoScrollRef.current = requestAnimationFrame(paso);
  };

  const terminarArrastre = () => {
    detenerAutoScroll();
    arrastrandoIdRef.current = null;
    punteroRef.current = null;
    destinoRef.current = null;
    setArrastrandoId(null);
    setDestinoArrastre(null);
    setFantasmaArrastre(null);
    try {
      document.body.style.userSelect = "";
    } catch {}
  };

  /** onPointerDown del asa (⋮⋮) de una fila. */
  const empezarArrastre = (evento, rutina) => {
    if (!habilitado || evento.isPrimary === false) return;
    if (evento.pointerType === "mouse" && evento.button !== 0) return;
    const fila = evento.currentTarget.closest(SELECTOR_FILA);
    if (!fila) return;
    const caja = fila.getBoundingClientRect();
    arrastrandoIdRef.current = rutina.id;
    punteroRef.current = { x: evento.clientX, y: evento.clientY };
    desfasePunteroRef.current = { x: evento.clientX - caja.left, y: evento.clientY - caja.top };
    destinoRef.current = null;
    setArrastrandoId(rutina.id);
    setDestinoArrastre(null);
    setFantasmaArrastre({ x: evento.clientX, y: evento.clientY, w: caja.width, routine: rutina });
    try {
      document.body.style.userSelect = "none";
    } catch {}

    const alMover = (movimiento) => {
      if (movimiento.isPrimary === false) return;
      punteroRef.current = { x: movimiento.clientX, y: movimiento.clientY };
      setFantasmaArrastre((fantasma) =>
        fantasma ? { ...fantasma, x: movimiento.clientX, y: movimiento.clientY } : fantasma,
      );
      actualizarDestino(movimiento.clientX, movimiento.clientY);
    };
    const alDesplazar = () => {
      const puntero = punteroRef.current;
      if (puntero) actualizarDestino(puntero.x, puntero.y);
    };
    const alSoltar = (fin) => {
      if (fin && fin.isPrimary === false) return;
      window.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerup", alSoltar);
      window.removeEventListener("pointercancel", alSoltar);
      window.removeEventListener("scroll", alDesplazar, true);
      const id = arrastrandoIdRef.current;
      const destino = destinoRef.current;
      terminarArrastre();
      const reordenadas = reordenarRutinas(rutinasOrdenadas, id, destino);
      if (reordenadas) setRutinas(reordenadas);
    };
    window.addEventListener("pointermove", alMover);
    window.addEventListener("pointerup", alSoltar);
    window.addEventListener("pointercancel", alSoltar);
    window.addEventListener("scroll", alDesplazar, true);
    iniciarAutoScroll();
  };

  useEffect(() => () => detenerAutoScroll(), []);

  return { arrastrandoId, destinoArrastre, fantasmaArrastre, desfasePunteroRef, empezarArrastre };
}
