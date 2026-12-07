// Tarjeta que sigue al puntero mientras se arrastra una rutina.
import { useApp } from "../contexto.js";
export default function FantasmaArrastre() {
  const { arrastre } = useApp();
  const { desfasePunteroRef, fantasmaArrastre } = arrastre;
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        left: fantasmaArrastre.x - desfasePunteroRef.current.x,
        top: fantasmaArrastre.y - desfasePunteroRef.current.y,
        width: Math.max(280, Math.min(fantasmaArrastre.w, window.innerWidth - 24)),
        pointerEvents: "none",
        opacity: 0.9,
        zIndex: 80,
        background: "rgb(var(--bg-panel))",
        color: "rgb(var(--fg-tinta))",
        border: "1px solid rgb(var(--bd-oro))",
        borderRadius: 16,
        padding: "12px 16px",
        boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
      }}
    >
      <p
        style={{
          fontWeight: 800,
          fontSize: 14,
        }}
      >
        {fantasmaArrastre.routine.competitor}
        {fantasmaArrastre.routine.choreo ? ` · ${fantasmaArrastre.routine.choreo}` : ""}
      </p>
      <p
        style={{
          fontSize: 12,
          color: "rgb(var(--fg-tenue))",
          marginTop: 2,
        }}
      >
        {fantasmaArrastre.routine.academy || "—"}
        {" · "}
        {fantasmaArrastre.routine.edad}
        {" · "}
        {fantasmaArrastre.routine.estilo}
        {" · "}
        {fantasmaArrastre.routine.modalidad}
      </p>
    </div>
  );
}
