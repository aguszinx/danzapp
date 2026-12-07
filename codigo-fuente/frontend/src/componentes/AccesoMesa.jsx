// Acceso a la mesa desde otros dispositivos: PIN (se cambia acá) y cierre de sesión.
import { useEffect, useState } from "react";
import { KeyRound, LogOut } from "lucide-react";
import { useApp } from "../contexto.js";

export default function AccesoMesa() {
  const { hostLan, hostHttps, mostrarAviso } = useApp();
  const [sesion, setSesion] = useState(null); // { local, pinConfigurado }
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");

  const leer = () =>
    fetch("/api/admin-session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setSesion)
      .catch(() => {});
  useEffect(() => {
    leer();
  }, []);

  const guardar = async () => {
    setError("");
    const respuesta = await fetch("/api/admin-pin", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    }).catch(() => null);
    if (!respuesta) return setError("Sin conexión con el servidor.");
    if (!respuesta.ok)
      return setError((await respuesta.json().catch(() => ({}))).error || "No se pudo guardar.");
    setPin("");
    if (!sesion?.local) {
      location.href = "/acceso"; // cambiar el PIN cierra todas las sesiones, también esta
      return;
    }
    mostrarAviso("PIN guardado: se cerraron las sesiones de otros dispositivos");
    leer();
  };

  const cerrarSesion = async () => {
    await fetch("/api/admin-session", { method: "DELETE" }).catch(() => {});
    location.href = "/acceso";
  };

  if (!sesion) return null;
  return (
    <section className="rounded-[24px] bg-[var(--card)] p-6 sm:p-7 border border-[var(--line)] shadow-[var(--shadow-soft)]">
      <h2 className="font-display text-[22px] font-bold tracking-tight flex items-center gap-2">
        <KeyRound size={20} className="text-oro" />
        {" Usar la mesa desde otro dispositivo"}
      </h2>
      <p className="text-[13px] text-[var(--muted)] mt-1 max-w-[720px]">
        {sesion.local
          ? "En esta computadora no se pide PIN. Desde otra computadora o tablet de la red, la mesa pide el PIN de administración."
          : "Estás usando la mesa desde otro dispositivo con el PIN. La sesión se mantiene hasta que la cierres o se cambie el PIN."}
        {sesion.local && (hostHttps || hostLan) && (
          <>
            {" Dirección: "}
            <code className="text-tinta-2">{hostHttps ? `https://${hostHttps}/` : `http://${hostLan}/`}</code>
          </>
        )}
      </p>
      {sesion.local && !sesion.pinConfigurado && (
        <p className="mt-3 text-[13px] font-bold text-oro">
          Sin PIN configurado: por ahora la mesa solo funciona desde esta computadora.
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          aria-label="Nuevo PIN de la mesa"
          placeholder={sesion.pinConfigurado ? "Nuevo PIN" : "Elegí un PIN"}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && pin && guardar()}
          className="input-warm px-4 py-2.5 text-[14px] w-[180px]"
        />
        <button
          onClick={guardar}
          disabled={!pin}
          className="rounded-full btn-gold px-5 py-2.5 text-[13px] font-bold disabled:opacity-40"
        >
          {sesion.pinConfigurado ? "Cambiar PIN" : "Guardar PIN"}
        </button>
        {!sesion.local && (
          <button
            onClick={cerrarSesion}
            className="rounded-full btn-secondary px-5 py-2.5 text-[13px] font-bold flex items-center gap-1"
          >
            <LogOut size={14} />
            {" Cerrar sesión en este dispositivo"}
          </button>
        )}
      </div>
      {sesion.pinConfigurado && (
        <p className="mt-2 text-[12px] text-tenue">
          Cambiar el PIN cierra la sesión de todos los otros dispositivos. Si lo olvidás, cambialo desde esta
          computadora: no se borran notas ni configuración.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-bold text-peligro">
          {error}
        </p>
      )}
    </section>
  );
}
