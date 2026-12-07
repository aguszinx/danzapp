// Muestra el enlace de un juez como código QR para escanearlo con la cámara de la tablet.
import Dialogo from "./Dialogo.jsx";
import { useMemo } from "react";
import { X } from "lucide-react";
import { generarPathQr } from "../qr.js";

export default function DialogoQrJuez({ nombre, enlace, onCerrar, nota }) {
  const imagen = useMemo(() => {
    try {
      return generarPathQr(enlace);
    } catch {
      return null;
    }
  }, [enlace]);
  return (
    <Dialogo
      onCerrar={onCerrar}
      cerrarAlTocarFondo
      aria-label={`QR de ${nombre}`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[24px] bg-panel p-6 sm:p-7 shadow-2xl border border-realce">
        <div className="flex justify-between items-start gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-[22px] font-black tracking-tight text-tinta break-words">
              {nombre}
            </h2>
            <p className="text-[13px] text-tenue mt-1 leading-[1.5]">
              Escaneá este código con la cámara de la tablet del juez.
            </p>
          </div>
          <button
            aria-label="Cerrar"
            onClick={onCerrar}
            className="p-2 rounded-full bg-realce text-tinta-2 border border-realce shrink-0"
          >
            <X size={16} />
          </button>
        </div>
        {imagen ? (
          <div className="mt-5 mx-auto w-full max-w-[320px] rounded-[16px] bg-white p-2">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox={`0 0 ${imagen.size} ${imagen.size}`}
              shapeRendering="crispEdges"
              className="block w-full h-auto"
            >
              <rect width={imagen.size} height={imagen.size} fill="#ffffff" />
              <path d={imagen.d} fill="#000000" />
            </svg>
          </div>
        ) : (
          <p className="text-[13px] text-tenue mt-5">No se pudo generar el QR. Usá el botón Copiar link.</p>
        )}
        <code className="block w-full min-w-0 break-all bg-campo text-tinta-2 border border-realce rounded-[14px] px-3 py-2 text-[12px] mt-5">
          {enlace}
        </code>
        <p className="mt-2 text-[12px] leading-snug text-tenue">
          {nota || "El código es personal: mostralo solo a este juez. La tablet debe estar en la misma red."}
        </p>
      </div>
    </Dialogo>
  );
}
