// Base de todas las ventanas emergentes: lleva el foco adentro, no lo deja salir con Tab,
// cierra con Escape (si se puede cerrar) y al terminar devuelve el foco adonde estaba.
// Cada ventana pone su tarjeta como hijo, con max-h y overflow-y-auto para pantallas bajas.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const ENFOCABLES =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), audio[controls], summary, [tabindex]:not([tabindex="-1"])';

/** Ventanas abiertas, en orden: el teclado solo afecta a la de arriba. */
const abiertas = [];

export default function Dialogo({
  onCerrar,
  cerrarAlTocarFondo = false,
  rol = "dialog",
  children,
  ...resto
}) {
  const ref = useRef(null);
  const cerrarRef = useRef(onCerrar);
  cerrarRef.current = onCerrar;
  // Se toma antes de dibujar la ventana, para que un autoFocus de adentro no lo pise.
  const [focoAnterior] = useState(() => document.activeElement);

  useEffect(() => {
    const ventana = ref.current;
    abiertas.push(ventana);
    // El foco va a la ventana y no a un botón, para que un Enter de más no confirme nada.
    if (!ventana.contains(document.activeElement)) ventana.focus();
    const alPresionar = (e) => {
      if (abiertas.at(-1) !== ventana) return;
      if (e.key === "Escape") {
        e.preventDefault();
        cerrarRef.current?.();
        return;
      }
      if (e.key !== "Tab") return;
      const lista = [...ventana.querySelectorAll(ENFOCABLES)].filter((el) => el.getClientRects().length);
      const actual = lista.indexOf(document.activeElement);
      let destino = null;
      if (!lista.length) destino = ventana;
      else if (e.shiftKey && actual <= 0) destino = lista.at(-1);
      else if (!e.shiftKey && (actual < 0 || actual === lista.length - 1)) destino = lista[0];
      if (destino) {
        e.preventDefault();
        destino.focus();
      }
    };
    document.addEventListener("keydown", alPresionar);
    return () => {
      document.removeEventListener("keydown", alPresionar);
      abiertas.splice(abiertas.indexOf(ventana), 1);
      if (focoAnterior?.isConnected) focoAnterior.focus();
    };
  }, []);

  return createPortal(
    <div
      {...resto}
      ref={ref}
      tabIndex={-1}
      role={rol}
      // El foco en el fondo no necesita borde: los controles de adentro muestran el suyo.
      style={{ outline: "none" }}
      aria-modal="true"
      onClick={cerrarAlTocarFondo ? (e) => e.target === e.currentTarget && cerrarRef.current?.() : undefined}
    >
      {children}
    </div>,
    document.body,
  );
}
