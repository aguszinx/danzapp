// Configuración / Admin: criterios, jueces con sus enlaces y menú de desarrollador.
import Dialogo from "../componentes/Dialogo.jsx";
import { MAX_JUECES, generarId, inicialesEvento } from "../constantes.js";
import { ajustarPesosA100, problemaCriterio, sumaPesos } from "../puntajes.js";
import { useCallback, useEffect, useState } from "react";
import { Copy, QrCode, RotateCcw, Trash2, X } from "lucide-react";
import { useApp } from "../contexto.js";
import DialogoQrJuez from "../componentes/DialogoQrJuez.jsx";
export default function AdminCriteriosYJueces() {
  const [idJuezQr, setIdJuezQr] = useState(null);
  const cerrarQr = useCallback(() => setIdJuezQr(null), []);
  // Texto que el organizador está escribiendo en mín/máx/peso y todavía no es válido.
  // Mientras tanto el criterio guardado (el que usan los jueces) no cambia.
  const [borradores, setBorradores] = useState({}); // { [criterioId]: { min?: "texto", ... } }
  const {
    criterios,
    descartarExtremos,
    devAutenticado,
    devClave,
    devError,
    devUsuario,
    errorJuez,
    evento,
    hostLan,
    hostHttps,
    huellaCertificado,
    inputLogoRef,
    jueces,
    logoUrl,
    menuDevAbierto,
    mostrarAviso,
    nuevoJuezNombre,
    pedirConfirmacion,
    puntajes,
    setCriterios,
    setDescartarExtremos,
    setDevAutenticado,
    setDevClave,
    setDevError,
    setDevUsuario,
    setErrorJuez,
    setEvento,
    setJueces,
    setMenuDevAbierto,
    setNuevoJuezNombre,
    setConfirmacionEliminar,
  } = useApp();
  const actualizarTitulo = (cambios) => {
    let nuevo = {
      ...evento,
      ...cambios,
    };
    let primera = (cambios.titleFirst !== undefined ? cambios.titleFirst : nuevo.titleFirst).trim();
    let segunda = (cambios.titleSecond !== undefined ? cambios.titleSecond : nuevo.titleSecond).trim();
    nuevo.name = [primera, segunda].filter(Boolean).join(" ") || "Competencia";
    setEvento(nuevo);
  };
  /** El servidor verifica usuario y clave (guardados fuera del código, en desarrollador.json). */
  const ingresarDev = async () => {
    try {
      const respuesta = await fetch("/api/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario: devUsuario, clave: devClave }),
      });
      if (respuesta.ok) {
        setDevAutenticado(true);
        setDevError("");
        setDevClave("");
        return;
      }
      setDevError((await respuesta.text()).trim() || "Datos incorrectos");
    } catch {
      setDevError("No se pudo verificar: sin conexión con el servidor.");
    }
  };
  const cerrarMenuDev = () => {
    setMenuDevAbierto(false);
    setDevError("");
    setDevClave("");
  };
  /** Cambia mín, máx o peso. Solo se guarda si el criterio completo queda válido. */
  const cambiarNumeroCriterio = (criterio, campo, texto) => {
    const pendientes = { ...(borradores[criterio.id] || {}), [campo]: texto };
    const candidato = { ...criterio };
    for (const [clave, valor] of Object.entries(pendientes))
      candidato[clave] = valor.trim() === "" ? NaN : Number(valor);
    if (problemaCriterio(candidato, puntajes)) {
      setBorradores({ ...borradores, [criterio.id]: pendientes });
      return;
    }
    setCriterios(criterios.map((c) => (c.id === criterio.id ? candidato : c)));
    const resto = { ...borradores };
    delete resto[criterio.id];
    setBorradores(resto);
  };
  const descartarBorrador = (criterioId) => {
    const resto = { ...borradores };
    delete resto[criterioId];
    setBorradores(resto);
  };
  /** Problema a mostrar en una fila: el del texto sin guardar o, si no hay, el del criterio guardado. */
  const problemaDeFila = (criterio) => {
    const pendientes = borradores[criterio.id];
    if (!pendientes) return problemaCriterio(criterio, puntajes);
    const candidato = { ...criterio };
    for (const [clave, valor] of Object.entries(pendientes))
      candidato[clave] = valor.trim() === "" ? NaN : Number(valor);
    return problemaCriterio(candidato, puntajes);
  };
  const criteriosGuardadosInvalidos = criterios.filter((criterio) => problemaCriterio(criterio, puntajes));
  const juecesActivos = jueces.filter((juez) => !juez.retired);
  const juecesRetirados = jueces.filter((juez) => juez.retired);
  const notasDeJuez = (juez) => Object.keys(puntajes[juez.id] || {}).length;
  /** Elimina un juez sin notas; si ya calificó, lo retira y conserva sus notas. */
  const quitarJuez = (juez) => {
    const cantidad = notasDeJuez(juez);
    if (!cantidad) {
      pedirConfirmacion(juez.name, () =>
        setJueces((anterior) => anterior.filter((item) => item.id !== juez.id)),
      );
      return;
    }
    setConfirmacionEliminar({
      name: juez.name,
      titulo: `¿Retirar a ${juez.name}?`,
      detalle: `Ya calificó ${cantidad} ${cantidad === 1 ? "rutina" : "rutinas"}: esas notas se conservan y siguen contando. Su enlace deja de funcionar y las rutinas que falten se califican con los demás jueces.`,
      accion: "Retirar",
      onConfirm: () =>
        setJueces((anterior) =>
          anterior.map((item) => (item.id === juez.id ? { ...item, retired: true } : item)),
        ),
    });
  };
  const reincorporarJuez = (juez) => {
    if (juecesActivos.length >= MAX_JUECES) {
      setErrorJuez(`Máximo ${MAX_JUECES} jueces activos.`);
      return;
    }
    setJueces(jueces.map((item) => (item.id === juez.id ? { ...item, retired: false } : item)));
    mostrarAviso(`${juez.name} vuelve a calificar con el mismo enlace`);
  };
  // Con HTTPS las tablets pueden grabar audio, pero antes tienen que instalar el certificado (/instalar).
  const usarHttps = Boolean(evento.httpsLinks && hostHttps);
  const enlaceJuez = (code) =>
    usarHttps
      ? `https://${hostHttps}/juez/${encodeURIComponent(code)}`
      : hostLan
        ? `http://${hostLan}/juez/${encodeURIComponent(code)}`
        : "";
  const enlaceAsistente = hostLan ? `http://${hostLan}/instalar` : "";
  const [qrAsistente, setQrAsistente] = useState(false);
  // Conexión de cada tablet: segundos desde la última vez que leyó su planilla (lee cada 2 s).
  const [conexiones, setConexiones] = useState({});
  useEffect(() => {
    const leer = () =>
      fetch("/api/diagnostico/tablets", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : {}))
        .then(setConexiones)
        .catch(() => {});
    leer();
    const temporizador = setInterval(leer, 5000);
    return () => clearInterval(temporizador);
  }, []);
  const estadoConexion = (juez) => {
    const segundos = conexiones[juez.id];
    if (segundos === undefined) return { conectada: false, texto: "Todavía no abrió su planilla" };
    if (segundos <= 15) return { conectada: true, texto: "Conectada" };
    const hace =
      segundos < 120
        ? `${segundos} s`
        : segundos < 7200
          ? `${Math.round(segundos / 60)} min`
          : `${Math.round(segundos / 3600)} h`;
    return { conectada: false, texto: `Desconectada · última vez hace ${hace}` };
  };
  const copiarAlPortapapeles = (u, d = "Enlace copiado") => {
    let campo = document.createElement("textarea");
    campo.value = u;
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.appendChild(campo);
    campo.select();
    try {
      document.execCommand("copy");
      mostrarAviso(d);
    } catch {
      mostrarAviso("Copiá el enlace manualmente");
    }
    document.body.removeChild(campo);
  };
  const agregarJuez = () => {
    if (!nuevoJuezNombre.trim()) {
      return;
    }
    if (juecesActivos.length >= MAX_JUECES) {
      setErrorJuez(`Máximo ${MAX_JUECES} jueces activos.`);
      return;
    }
    setErrorJuez("");
    setJueces([
      ...jueces,
      {
        id: generarId(),
        name: nuevoJuezNombre.trim(),
        code: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join(""),
      },
    ]);
    setNuevoJuezNombre("");
    mostrarAviso("Juez agregado");
  };
  return (
    <div className="space-y-6 mt-6">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,68fr)_minmax(0,32fr)] gap-6 items-start">
        <section className="order-2 min-w-0 rounded-[24px] bg-[var(--card)] p-6 border border-[var(--line)] shadow-[var(--shadow-soft)]">
          <h2 className="font-display text-[24px] font-bold flex items-center gap-2">
            {"Jueces "}
            <span className="font-body text-[12px] bg-realce text-oro px-2.5 py-1 rounded-full">
              {juecesActivos.length}/{MAX_JUECES}
            </span>
          </h2>
          <p className="mt-2 text-[12px] leading-snug text-tenue">
            {hostLan
              ? "Conectá la tablet a la misma red y abrí el enlace del juez."
              : "No se detectó una dirección de red. Conectá la computadora a la red local."}
          </p>
          <div className="mt-4 rounded-[16px] border border-[var(--line)] bg-hondo p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={usarHttps}
                disabled={!hostHttps}
                onChange={(e) => setEvento({ ...evento, httpsLinks: e.target.checked })}
                className="h-5 w-5 mt-0.5 accent-oro shrink-0"
              />
              <span className="text-[13px]">
                <b>Enlaces seguros (HTTPS) para grabar devoluciones de voz</b>
                <span className="block text-[12px] text-tenue mt-0.5">
                  {hostHttps
                    ? "Cada tablet tiene que instalar una vez el certificado de DanzApp con el asistente. Sin eso, el navegador muestra una advertencia."
                    : "HTTPS no está disponible en esta computadora: las tablets pueden calificar, pero no grabar audio."}
                </span>
              </span>
            </label>
            {hostHttps && enlaceAsistente && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="text-tenue">
                  {"Asistente para tablets: "}
                  <code className="text-tinta-2">{enlaceAsistente}</code>
                </span>
                <button
                  onClick={() => setQrAsistente(true)}
                  className="rounded-full btn-secondary px-3 py-1.5 text-[12px] font-bold flex items-center gap-1"
                >
                  <QrCode size={12} />
                  {" QR del asistente"}
                </button>
                {huellaCertificado && <span className="text-apagado">Huella: {huellaCertificado}</span>}
              </div>
            )}
            <label className="mt-3 flex flex-wrap items-center gap-2 text-[12px] font-bold text-tenue">
              {"Duración máxima de cada devolución de voz:"}
              <input
                type="number"
                min="10"
                max="900"
                step="10"
                value={evento.audioMaxSeconds || 150}
                onChange={(e) => {
                  const segundos = Math.round(Number(e.target.value));
                  if (segundos >= 10 && segundos <= 900) setEvento({ ...evento, audioMaxSeconds: segundos });
                }}
                className="input-warm w-[80px] px-2 py-1.5 text-center"
                aria-label="Duración máxima en segundos"
              />
              {"segundos"}
            </label>
            {qrAsistente && (
              <DialogoQrJuez
                nombre="Preparar tablet para grabar"
                enlace={enlaceAsistente}
                onCerrar={() => setQrAsistente(false)}
                nota="Sirve para todas las tablets: instala el certificado y prueba el micrófono. Se hace una sola vez por equipo."
              />
            )}
          </div>
          {errorJuez && (
            <p
              role="alert"
              className="mt-3 bg-realce text-oro border border-suave rounded-[14px] p-3 text-[13px] font-bold"
            >
              {errorJuez}
            </p>
          )}
          <div className="space-y-3 mt-5">
            {juecesActivos.map((juez) => (
              <div className="border border-[var(--line)] rounded-[18px] p-4 bg-panel" key={juez.id}>
                <div className="flex justify-between items-center gap-2">
                  <input
                    aria-label={`Nombre del juez ${juez.name}`}
                    value={juez.name}
                    onChange={(e) =>
                      setJueces(
                        jueces.map((otro) =>
                          otro.id === juez.id
                            ? {
                                ...otro,
                                name: e.target.value,
                              }
                            : otro,
                        ),
                      )
                    }
                    className="font-display font-bold text-[16px] bg-transparent outline-none min-w-0 flex-1"
                  />
                  <span
                    role="status"
                    title={estadoConexion(juez).texto}
                    className="flex items-center gap-1.5 text-[12px] font-bold shrink-0"
                    style={{
                      color: estadoConexion(juez).conectada ? "rgb(var(--fg-exito))" : "rgb(var(--fg-tenue))",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{
                        background: estadoConexion(juez).conectada
                          ? "rgb(var(--bg-exito))"
                          : "rgb(var(--bg-apagado))",
                      }}
                    />
                    {estadoConexion(juez).texto}
                  </span>
                  <button
                    aria-label={`${notasDeJuez(juez) ? "Retirar" : "Eliminar"} ${juez.name}`}
                    title={notasDeJuez(juez) ? "Retirar (conserva sus notas)" : "Eliminar"}
                    disabled={juecesActivos.length <= 1}
                    onClick={() => quitarJuez(juez)}
                    className="inline-flex items-center justify-center min-h-8 min-w-8 max-[1024px]:min-w-11 text-oro disabled:opacity-30 hover:bg-realce rounded-full shrink-0"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <p className="text-[12px] font-extrabold uppercase tracking-wider text-[var(--muted)] mt-2">
                  Link local
                </p>
                <div className="flex flex-col gap-2 mt-1.5">
                  <code className="w-full min-w-0 break-all bg-campo text-tinta-2 border border-[var(--line)] rounded-[14px] px-3 py-2 text-[12px]">
                    {enlaceJuez(juez.code) || "Conectá la computadora a la red local"}
                  </code>
                  <div className="flex gap-2">
                    <button
                      disabled={!hostLan}
                      onClick={() =>
                        copiarAlPortapapeles(
                          enlaceJuez(juez.code),
                          "Link copiado. Pegalo en la tablet del juez",
                        )
                      }
                      className="flex-1 justify-center rounded-full bg-realce text-tinta-2 px-3 py-2 text-[12px] font-bold flex items-center gap-1 border border-[var(--line)] disabled:opacity-30"
                    >
                      <Copy size={12} />
                      {" Copiar link"}
                    </button>
                    <button
                      disabled={!hostLan}
                      aria-label={`Mostrar QR de ${juez.name}`}
                      onClick={() => setIdJuezQr(juez.id)}
                      className="flex-1 justify-center rounded-full bg-realce text-tinta-2 px-3 py-2 text-[12px] font-bold flex items-center gap-1 border border-[var(--line)] disabled:opacity-30"
                    >
                      <QrCode size={12} />
                      {" Mostrar QR"}
                    </button>
                  </div>
                  {idJuezQr === juez.id && hostLan && (
                    <DialogoQrJuez nombre={juez.name} enlace={enlaceJuez(juez.code)} onCerrar={cerrarQr} />
                  )}
                </div>
                <p className="mt-2 text-[12px] leading-snug text-tenue">
                  El enlace es personal. La tablet y esta computadora deben estar en la misma red.
                </p>
                <p className="text-[12px] mt-2 font-bold text-oro">
                  {Object.keys(puntajes[juez.id] || {}).length}
                  {" rutinas calificadas"}
                </p>
              </div>
            ))}
          </div>
          {juecesRetirados.length > 0 && (
            <div className="mt-5">
              <p className="text-[12px] font-extrabold uppercase tracking-wider text-[var(--muted)]">
                Jueces retirados
              </p>
              <div className="space-y-2 mt-2">
                {juecesRetirados.map((juez) => (
                  <div
                    className="flex items-center justify-between gap-2 border border-[var(--line)] rounded-[14px] px-3 py-2 bg-hondo"
                    key={juez.id}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[13px] truncate">{juez.name}</p>
                      <p className="text-[12px] text-tenue">
                        {`Sus ${notasDeJuez(juez)} notas se conservan · enlace desactivado`}
                      </p>
                    </div>
                    <button
                      onClick={() => reincorporarJuez(juez)}
                      className="rounded-full btn-secondary px-3 py-1.5 text-[12px] font-bold flex items-center gap-1 shrink-0"
                    >
                      <RotateCcw size={12} />
                      {" Reincorporar"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-2 mt-5">
            <input
              aria-label="Nombre del juez nuevo"
              placeholder="Nombre del juez"
              value={nuevoJuezNombre}
              onChange={(e) => setNuevoJuezNombre(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && agregarJuez()}
              className="input-warm flex-1 min-w-0 px-4 py-3 text-[14px]"
            />
            <button onClick={agregarJuez} className="rounded-full btn-secondary px-5 font-bold text-[13px]">
              Agregar
            </button>
          </div>
        </section>
        <section className="order-1 min-w-0 rounded-[24px] bg-[var(--card)] p-6 border border-[var(--line)] shadow-[var(--shadow-soft)]">
          <div className="flex flex-wrap gap-3 justify-between items-start">
            <div>
              <h2 className="font-display text-[28px] font-bold tracking-tight">Criterios de puntuación</h2>
              <p className="text-[13px] text-[var(--muted)] mt-1">
                Cada promedio se lleva a una escala de 0 (mínimo) a 1 (máximo) y se multiplica por su peso.
                Los pesos son porcentajes y suman 100: el total queda sobre 100 puntos.
              </p>
            </div>
            <div className="flex min-w-0 max-w-full flex-col gap-2 items-stretch">
              <label className="flex items-center gap-2 bg-realce border border-suave text-oro rounded-full px-4 py-2.5 text-[12px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={descartarExtremos}
                  onChange={(e) => setDescartarExtremos(e.target.checked)}
                  className="h-4 w-4 accent-oro"
                />
                {" Descartar mayor y menor (con 4 notas o más)"}
              </label>
              <label className="flex min-w-0 flex-wrap items-center gap-2 text-[12px] font-bold text-tenue">
                {"Empates: "}
                <select
                  value={evento.tiebreak || "compartido"}
                  onChange={(e) => setEvento({ ...evento, tiebreak: e.target.value })}
                  className="input-warm min-w-0 max-w-full px-2 py-1.5 text-[12px] font-bold"
                >
                  <option value="compartido">Comparten el puesto</option>
                  <option value="tecnico">Desempate por criterio (de mayor a menor peso)</option>
                </select>
              </label>
            </div>
          </div>
          {Math.abs(sumaPesos(criterios) - 100) > 0.01 && (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-2 bg-realce text-oro border border-oro rounded-[14px] p-3 text-[13px] font-bold"
            >
              <span>
                {`Los pesos suman ${Math.round(sumaPesos(criterios) * 100) / 100} %; tienen que sumar 100 %. Mientras tanto se usan en proporción.`}
              </span>
              <button
                onClick={() => setCriterios(ajustarPesosA100(criterios))}
                className="rounded-full btn-gold px-4 py-2 text-[12px] font-bold"
              >
                Ajustar a 100 % en proporción
              </button>
            </div>
          )}
          {criteriosGuardadosInvalidos.length > 0 && (
            <p
              role="alert"
              className="mt-4 bg-realce text-oro border border-oro rounded-[14px] p-3 text-[13px] font-bold"
            >
              {"Los jueces no pueden enviar notas hasta corregir: "}
              {criteriosGuardadosInvalidos
                .map((criterio) => `${criterio.name} (${problemaCriterio(criterio, puntajes)})`)
                .join(" · ")}
            </p>
          )}
          <div className="mt-6 min-w-0">
            <table className="w-full table-fixed text-[13px]">
              <colgroup>
                <col />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[14%]" />
                <col className="w-[40px] max-[1024px]:w-[44px]" />
              </colgroup>
              <thead>
                <tr className="text-left border-b border-[var(--line)]">
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Criterio
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Mín
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Máx
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Peso %
                  </th>
                  <th className="py-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--muted)]">
                    Decimales
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {criterios.map((criterio, indice) => [
                  <tr className="border-b border-[var(--line)]/60 hover:bg-campo" key={criterio.id}>
                    <td className="py-3 pr-3 min-w-0">
                      <input
                        aria-label={`Nombre del criterio ${criterio.name}`}
                        value={criterio.name}
                        onChange={(e) => {
                          let copia = [...criterios];
                          copia[indice].name = e.target.value;
                          setCriterios(copia);
                        }}
                        className="input-warm w-full min-w-0 px-3 py-2 text-[14px] font-semibold"
                      />
                    </td>
                    <td className="pr-1 min-w-0">
                      <input
                        type="number"
                        aria-label={`Mínimo de ${criterio.name}`}
                        aria-invalid={borradores[criterio.id]?.min !== undefined}
                        value={borradores[criterio.id]?.min ?? criterio.min}
                        onChange={(e) => cambiarNumeroCriterio(criterio, "min", e.target.value)}
                        className="input-warm w-full min-w-0 px-2 py-2 text-center"
                        style={
                          borradores[criterio.id]?.min !== undefined
                            ? { borderColor: "rgb(var(--bd-peligro))" }
                            : undefined
                        }
                      />
                    </td>
                    <td className="pr-1 min-w-0">
                      <input
                        type="number"
                        aria-label={`Máximo de ${criterio.name}`}
                        aria-invalid={borradores[criterio.id]?.max !== undefined}
                        value={borradores[criterio.id]?.max ?? criterio.max}
                        onChange={(e) => cambiarNumeroCriterio(criterio, "max", e.target.value)}
                        className="input-warm w-full min-w-0 px-2 py-2 text-center"
                        style={
                          borradores[criterio.id]?.max !== undefined
                            ? { borderColor: "rgb(var(--bd-peligro))" }
                            : undefined
                        }
                      />
                    </td>
                    <td className="pr-1 min-w-0">
                      <input
                        type="number"
                        step="0.1"
                        aria-label={`Peso de ${criterio.name}`}
                        aria-invalid={borradores[criterio.id]?.weight !== undefined}
                        value={borradores[criterio.id]?.weight ?? criterio.weight}
                        onChange={(e) => cambiarNumeroCriterio(criterio, "weight", e.target.value)}
                        className="input-warm w-full min-w-0 px-2 py-2 text-center"
                        style={
                          borradores[criterio.id]?.weight !== undefined
                            ? { borderColor: "rgb(var(--bd-peligro))" }
                            : undefined
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={criterio.decimals}
                        aria-label={`Decimales en ${criterio.name}`}
                        onChange={(e) => {
                          const candidato = { ...criterio, decimals: e.target.checked };
                          const problema = problemaCriterio(candidato, puntajes);
                          if (problema && !problemaCriterio(criterio, puntajes)) {
                            mostrarAviso(problema);
                            return;
                          }
                          setCriterios(criterios.map((c) => (c.id === criterio.id ? candidato : c)));
                        }}
                        className="h-5 w-5 accent-oro"
                      />
                    </td>
                    <td>
                      <button
                        aria-label={`Eliminar ${criterio.name}`}
                        onClick={() =>
                          setConfirmacionEliminar({
                            name: criterio.name,
                            detalle:
                              "Deja de contar para los resultados; su peso se reparte entre los demás criterios en proporción.",
                            onConfirm: () =>
                              setCriterios((anterior) =>
                                ajustarPesosA100(anterior.filter((item) => item.id !== criterio.id)),
                              ),
                          })
                        }
                        className="inline-flex items-center justify-center min-h-8 min-w-8 max-[1024px]:min-w-11 text-oro hover:bg-realce rounded-full"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>,
                  problemaDeFila(criterio) && (
                    <tr key={criterio.id + "-error"}>
                      <td colSpan={6} className="pb-3">
                        <div
                          role="alert"
                          className="flex items-center justify-between gap-2 rounded-[12px] bg-realce border border-peligro px-3 py-2 text-[12px] font-bold text-oro"
                        >
                          <span>
                            {problemaDeFila(criterio)}
                            {borradores[criterio.id]
                              ? ` No se guardó: los jueces siguen usando ${criterio.min}–${criterio.max}, peso ${criterio.weight} %.`
                              : ""}
                          </span>
                          {borradores[criterio.id] && (
                            <button
                              onClick={() => descartarBorrador(criterio.id)}
                              aria-label={`Volver a los valores guardados de ${criterio.name}`}
                              className="p-1 rounded-full hover:bg-panel shrink-0"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ),
                ])}
              </tbody>
            </table>
          </div>
          <button
            onClick={() => {
              // El criterio nuevo entra con 10 % y los demás se reparten el 90 % en la misma proporción.
              const nuevo = {
                id: generarId(),
                name: "Nuevo criterio",
                min: 1,
                max: 10,
                weight: 10,
                decimals: true,
              };
              setCriterios(ajustarPesosA100([...criterios, nuevo], { id: nuevo.id, weight: 10 }));
              mostrarAviso("Criterio agregado con 10 %: los demás pesos se ajustaron en proporción");
            }}
            className="mt-5 rounded-full btn-gold px-5 py-[10px] font-bold text-[13px] transition"
          >
            ＋ Agregar criterio
          </button>
        </section>
      </div>
      <div className="flex justify-end pt-1">
        <button
          onClick={() => setMenuDevAbierto(true)}
          className="text-[12px] leading-none text-apagado hover:text-tenue bg-transparent border-0 p-2 min-h-0"
          style={{
            minHeight: "auto",
          }}
        >
          desarrollador
        </button>
      </div>
      {menuDevAbierto && (
        <Dialogo
          onCerrar={cerrarMenuDev}
          aria-label="Menú Desarrollador"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[24px] bg-tarjeta p-6 sm:p-7 shadow-2xl border border-[var(--line)]">
            <div className="flex justify-between items-start gap-3">
              <div>
                <h2 className="font-display text-[24px] font-black tracking-tight">Menú Desarrollador</h2>
                <p className="text-[12px] text-[var(--muted)] mt-1">
                  Opciones de desarrollo. Los cambios se aplican en esta sesión.
                </p>
              </div>
              <button
                onClick={cerrarMenuDev}
                className="p-2 rounded-full btn-secondary shrink-0"
                aria-label="Cerrar"
              >
                <X size={16} />
              </button>
            </div>
            {!devAutenticado ? (
              <div className="mt-6">
                <label
                  htmlFor="dev-usuario"
                  className="text-[12px] font-extrabold uppercase tracking-[0.16em] block text-oro"
                >
                  Usuario
                </label>
                <input
                  id="dev-usuario"
                  value={devUsuario}
                  onChange={(e) => setDevUsuario(e.target.value)}
                  autoComplete="username"
                  className="input-warm w-full px-4 py-3 mt-1.5 text-[14px]"
                  placeholder="Usuario"
                />
                <label
                  htmlFor="dev-contrasena"
                  className="text-[12px] font-extrabold uppercase tracking-[0.16em] block text-oro mt-4"
                >
                  Contraseña
                </label>
                <input
                  id="dev-contrasena"
                  type="password"
                  value={devClave}
                  onChange={(e) => setDevClave(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && ingresarDev()}
                  autoComplete="current-password"
                  className="input-warm w-full px-4 py-3 mt-1.5 text-[14px]"
                  placeholder="Contraseña"
                />
                {devError && (
                  <p role="alert" className="mt-3 text-[13px] font-bold text-oro">
                    {devError}
                  </p>
                )}
                <button
                  onClick={ingresarDev}
                  className="mt-5 w-full rounded-full btn-gold py-3.5 font-bold text-[13px]"
                >
                  Entrar
                </button>
              </div>
            ) : (
              <div className="mt-6 space-y-6">
                <section>
                  <h3 className="font-display text-[17px] font-bold">a) Cambiar logo</h3>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex h-[64px] w-[64px] shrink-0 items-center justify-center overflow-hidden rounded-[18px] bg-panel text-oro font-black border border-[var(--line)]">
                      {logoUrl ? (
                        <img
                          src={logoUrl}
                          alt="Vista previa del logo"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        inicialesEvento(evento)
                      )}
                    </div>
                    <button
                      onClick={() => inputLogoRef.current?.click()}
                      className="rounded-full btn-secondary px-5 py-3 font-bold text-[13px]"
                    >
                      Subir imagen
                    </button>
                  </div>
                  <p className="text-[12px] text-[var(--muted)] mt-2">
                    La vista previa se aplica al logo del encabezado.
                  </p>
                </section>
                <section>
                  <h3 className="font-display text-[17px] font-bold">b) Editar título de la competencia</h3>
                  <label
                    htmlFor="dev-primera-palabra"
                    className="text-[12px] font-extrabold uppercase tracking-[0.16em] block text-oro mt-3"
                  >
                    Primera palabra
                  </label>
                  <input
                    id="dev-primera-palabra"
                    value={evento.titleFirst}
                    onChange={(e) =>
                      actualizarTitulo({
                        titleFirst: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1.5 text-[14px]"
                    placeholder="Ej: Mendoza"
                  />
                  <label
                    htmlFor="dev-segunda-palabra-frase"
                    className="text-[12px] font-extrabold uppercase tracking-[0.16em] block text-oro mt-3"
                  >
                    Segunda palabra / frase
                  </label>
                  <input
                    id="dev-segunda-palabra-frase"
                    value={evento.titleSecond}
                    onChange={(e) =>
                      actualizarTitulo({
                        titleSecond: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1.5 text-[14px]"
                    placeholder="Ej: Salsa Fest"
                  />
                </section>
                <section>
                  <h3 className="font-display text-[17px] font-bold">c) Editar subtítulo superior</h3>
                  <label
                    htmlFor="dev-subtitulo-superior"
                    className="text-[12px] font-extrabold uppercase tracking-[0.16em] block text-oro mt-3"
                  >
                    Subtítulo superior
                  </label>
                  <input
                    id="dev-subtitulo-superior"
                    value={evento.subtitle}
                    onChange={(e) =>
                      setEvento({
                        ...evento,
                        subtitle: e.target.value,
                      })
                    }
                    className="input-warm w-full px-4 py-3 mt-1.5 text-[14px]"
                    placeholder="Ej: MENDOZA • ARGENTINA • 2026"
                  />
                  <p className="text-[12px] text-[var(--muted)] mt-2">
                    Si queda vacío, el título sube y no deja hueco.
                  </p>
                </section>
                <section>
                  <h3 className="font-display text-[17px] font-bold">d) Fuentes del título</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                    <div>
                      <label
                        htmlFor="dev-fuente-primera-palabra"
                        className="text-[12px] font-extrabold uppercase tracking-[0.16em] block text-oro"
                      >
                        Fuente primera palabra
                      </label>
                      <select
                        id="dev-fuente-primera-palabra"
                        value={evento.fontFirst}
                        onChange={(e) =>
                          setEvento({
                            ...evento,
                            fontFirst: e.target.value,
                          })
                        }
                        className="input-warm w-full px-3 py-3 mt-1.5 text-[14px]"
                      >
                        {["Fraunces", "Manrope", "Georgia serif", "Arial sans"].map((item) => (
                          <option value={item} key={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="dev-fuente-segunda-palabra"
                        className="text-[12px] font-extrabold uppercase tracking-[0.16em] block text-oro"
                      >
                        Fuente segunda palabra
                      </label>
                      <select
                        id="dev-fuente-segunda-palabra"
                        value={evento.fontSecond}
                        onChange={(e) =>
                          setEvento({
                            ...evento,
                            fontSecond: e.target.value,
                          })
                        }
                        className="input-warm w-full px-3 py-3 mt-1.5 text-[14px]"
                      >
                        {["Fraunces", "Manrope", "Georgia serif", "Arial sans"].map((item) => (
                          <option value={item} key={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p className="text-[12px] text-[var(--muted)] mt-2">
                    La segunda palabra siempre usa el degradado dorado.
                  </p>
                </section>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={cerrarMenuDev}
                    className="flex-1 rounded-full btn-gold py-3 font-bold text-[13px]"
                  >
                    Listo
                  </button>
                  <button
                    onClick={() => {
                      setDevAutenticado(false);
                      setDevUsuario("");
                      setDevClave("");
                      setDevError("");
                    }}
                    className="flex-1 rounded-full btn-secondary py-3 font-bold text-[13px]"
                  >
                    Cerrar sesión
                  </button>
                </div>
              </div>
            )}
          </div>
        </Dialogo>
      )}
    </div>
  );
}
