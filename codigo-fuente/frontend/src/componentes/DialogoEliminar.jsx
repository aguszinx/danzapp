// Confirmación antes de eliminar (o retirar) algo.
// confirmacionEliminar = { name, onConfirm, titulo?, detalle?, accion? }
import Dialogo from "./Dialogo.jsx";
import { useApp } from "../contexto.js";
export default function DialogoEliminar() {
  const { confirmacionEliminar, setConfirmacionEliminar } = useApp();
  const confirmarEliminacion = () => {
    const pendiente = confirmacionEliminar;
    setConfirmacionEliminar(null);
    pendiente?.onConfirm();
  };
  const titulo = confirmacionEliminar.titulo || `¿Querés eliminar ${confirmacionEliminar.name}?`;
  return (
    <Dialogo
      onCerrar={() => setConfirmacionEliminar(null)}
      aria-label={titulo}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[24px] bg-panel p-6 sm:p-7 shadow-2xl border border-realce">
        <h2 className="font-display text-[22px] font-black tracking-tight text-tinta">{titulo}</h2>
        <p className="text-[13px] text-tenue mt-3 leading-[1.5]">
          {confirmacionEliminar.detalle || "Esta acción no se puede deshacer."}
        </p>
        <div className="flex gap-2 mt-6">
          <button
            onClick={() => setConfirmacionEliminar(null)}
            className="flex-1 rounded-full bg-realce text-tinta-2 border border-realce py-3 font-bold text-[13px]"
          >
            Cancelar
          </button>
          <button
            onClick={confirmarEliminacion}
            className="flex-1 rounded-full py-3 font-bold text-[13px] text-sobre-oro border border-transparent"
            style={{
              background: "linear-gradient(90deg,rgb(var(--bg-oro)),#e07a5f)",
            }}
          >
            {confirmacionEliminar.accion || "Eliminar"}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
