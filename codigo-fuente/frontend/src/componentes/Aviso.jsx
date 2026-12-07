// Aviso flotante abajo de la pantalla.
import { Check } from "lucide-react";
import { useApp } from "../contexto.js";
export default function Aviso() {
  const { aviso } = useApp();
  // La región role="status" queda siempre montada: si apareciera junto con el texto, los lectores
  // de pantalla podrían no anunciarlo.
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4"
    >
      {aviso && (
        <div className="flex max-w-full items-center gap-2 rounded-[22px] bg-panel text-tinta px-5 py-3 shadow-2xl font-bold text-[13px] border border-[var(--line)]">
          <Check className="text-oro shrink-0" size={16} /> {aviso}
        </div>
      )}
    </div>
  );
}
