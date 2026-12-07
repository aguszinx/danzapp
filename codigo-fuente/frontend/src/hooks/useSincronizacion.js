// Mantiene el estado del evento sincronizado con el servidor.
//
// - Cada 2 s lee el estado (organizador: GET /api/state; tablet: GET /api/judge/<código>).
// - En el organizador, cada cambio local se encola y se guarda con PUT /api/state.
//   Si el servidor cambió mientras tanto (409), se relee y se fusiona (ver sincronizacion.js).
// - Si un guardado falla de verdad, se bloquean los guardados siguientes para no
//   sobrescribir datos, y se avisa al organizador.
import { useEffect, useRef, useState } from "react";
import { fusionarEstado, serializarEstado } from "../sincronizacion.js";

const INTERVALO_LECTURA_MS = 2000;
const REINTENTOS_POR_CONFLICTO = 5;

/**
 * @param {object} opciones
 * @param {string} opciones.codigoJuez   Código del juez si es la tablet; "" en el organizador.
 * @param {object} opciones.estado       Estado actual en el formato del servidor ({event, categories, ...}).
 * @param {(estado: object) => void} opciones.aplicar  Carga un estado del servidor en la pantalla.
 */
export function useSincronizacion({ codigoJuez, estado, aplicar }) {
  const [datosListos, setDatosListos] = useState(false);
  const [errorCarga, setErrorCarga] = useState("");
  const [errorGuardado, setErrorGuardado] = useState(""); // un guardado falló: se muestra fijo en pantalla

  const ultimoEstadoServidorRef = useRef(""); // último estado conocido del servidor (texto)
  const versionServidorRef = useRef(0);
  const baseLocalRef = useRef(""); // estado sobre el que se hizo el último cambio local
  const colaGuardadoRef = useRef(Promise.resolve());
  const guardadosPendientesRef = useRef(0);
  const guardadoBloqueadoRef = useRef(false);
  const cargandoRef = useRef(false);
  const enviandoRef = useRef(false); // un puntaje en curso: no recargar mientras tanto
  const aplicarRef = useRef(aplicar);
  aplicarRef.current = aplicar;

  const aplicarTexto = (texto) => {
    aplicarRef.current(JSON.parse(texto));
    baseLocalRef.current = texto;
  };

  /** Guarda un cambio (base → mío). Devuelve true si se mostraron cambios ajenos fusionados. */
  const guardarEstado = async (base, mio) => {
    if (guardadoBloqueadoRef.current) throw Error("guardado bloqueado");
    let cuerpo = fusionarEstado(base, mio, ultimoEstadoServidorRef.current);
    try {
      for (let intento = 0; cuerpo !== ultimoEstadoServidorRef.current; intento++) {
        const respuesta = await fetch("/api/state", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-Event-Version": String(versionServidorRef.current),
          },
          body: cuerpo,
        });
        if (respuesta.status === 409 && intento < REINTENTOS_POR_CONFLICTO) {
          // Otro (normalmente un juez) guardó antes: releer y volver a fusionar.
          const lectura = await fetch("/api/state", { cache: "no-store" });
          if (!lectura.ok) throw Error("No se pudo guardar.");
          const version = Number(lectura.headers.get("X-Event-Version"));
          ultimoEstadoServidorRef.current = serializarEstado(await lectura.json());
          versionServidorRef.current = version;
          cuerpo = fusionarEstado(base, mio, ultimoEstadoServidorRef.current);
          continue;
        }
        if (!respuesta.ok) {
          throw Error(respuesta.status === 409 ? "Otra ventana modificó los datos." : "No se pudo guardar.");
        }
        versionServidorRef.current = Number(respuesta.headers.get("X-Event-Version"));
        ultimoEstadoServidorRef.current = cuerpo;
      }
    } catch (error) {
      guardadoBloqueadoRef.current = true;
      try {
        localStorage.setItem("danzapp_cambios_sin_guardar", mio);
      } catch {}
      setErrorGuardado(
        error.message +
          " Se detuvo el guardado para evitar sobrescribir datos. No cierres esta ventana; revisá los cambios.",
      );
      throw error;
    }
    // Si se incorporaron cambios ajenos y no hay más cambios en cola, se muestran en pantalla.
    const mostrarFusion = cuerpo !== mio && guardadosPendientesRef.current <= 1;
    if (mostrarFusion) aplicarTexto(cuerpo);
    return mostrarFusion;
  };

  /** Encola el guardado de un estado completo (texto). Devuelve la promesa del guardado. */
  const encolarGuardado = (texto) => {
    const base = baseLocalRef.current;
    baseLocalRef.current = texto;
    guardadosPendientesRef.current++;
    colaGuardadoRef.current = colaGuardadoRef.current
      .then(() => guardarEstado(base, texto))
      .finally(() => {
        guardadosPendientesRef.current--;
      });
    return colaGuardadoRef.current;
  };

  // Lectura periódica del servidor.
  useEffect(() => {
    let activo = true;
    const leer = async () => {
      if (
        cargandoRef.current ||
        guardadosPendientesRef.current ||
        guardadoBloqueadoRef.current ||
        enviandoRef.current
      ) {
        return;
      }
      cargandoRef.current = true;
      try {
        const url = codigoJuez ? "/api/judge/" + encodeURIComponent(codigoJuez) : "/api/state";
        const respuesta = await fetch(url, { cache: "no-store" });
        const enOtroDispositivo = location.hostname !== "127.0.0.1" && location.hostname !== "localhost";
        if (!codigoJuez && respuesta.status === 403 && enOtroDispositivo) {
          location.href = "/acceso"; // sesión remota vencida (por ejemplo, cambió el PIN)
          return;
        }
        if (!respuesta.ok) {
          throw Error(
            codigoJuez
              ? "El enlace del juez no es válido o el juez fue eliminado."
              : "No se pudo cargar la base de datos.",
          );
        }
        const version = codigoJuez ? null : Number(respuesta.headers.get("X-Event-Version"));
        const datos = await respuesta.json();
        // En la tablet se guarda el último estado para poder abrir la planilla sin Wi-Fi.
        if (codigoJuez && datos) {
          try {
            localStorage.setItem(`danzapp_estado_${codigoJuez}`, JSON.stringify(datos));
          } catch {}
        }
        if (!activo || guardadosPendientesRef.current || enviandoRef.current) return;
        const hayNovedades =
          codigoJuez || version !== versionServidorRef.current || !ultimoEstadoServidorRef.current;
        if (datos && hayNovedades) {
          ultimoEstadoServidorRef.current = serializarEstado(datos);
          baseLocalRef.current = ultimoEstadoServidorRef.current;
          aplicarRef.current(datos);
        }
        if (!codigoJuez) versionServidorRef.current = version;
        setErrorCarga("");
        setDatosListos(true);
      } catch (error) {
        // Tablet sin conexión al abrir: usar el último estado guardado para poder seguir calificando.
        if (activo && codigoJuez && !ultimoEstadoServidorRef.current && error instanceof TypeError) {
          try {
            const guardado = JSON.parse(localStorage.getItem(`danzapp_estado_${codigoJuez}`));
            if (guardado) {
              ultimoEstadoServidorRef.current = serializarEstado(guardado);
              baseLocalRef.current = ultimoEstadoServidorRef.current;
              aplicarRef.current(guardado);
              setDatosListos(true);
            }
          } catch {}
        }
        if (activo)
          setErrorCarga(
            // TypeError = no hubo respuesta (red caída o servidor cerrado).
            error instanceof TypeError || !error.message
              ? codigoJuez
                ? "Sin conexión con la mesa. Podés seguir calificando: las notas quedan guardadas en la tablet y se envían solas cuando vuelva la conexión."
                : "Sin conexión con el servidor de DanzApp. Los cambios no se guardan hasta que vuelva."
              : error.message,
          );
      } finally {
        cargandoRef.current = false;
      }
    };
    leer();
    const temporizador = setInterval(leer, INTERVALO_LECTURA_MS);
    return () => {
      activo = false;
      clearInterval(temporizador);
    };
  }, []);

  // Guardado automático de cada cambio del organizador.
  const textoEstado = serializarEstado(estado);
  useEffect(() => {
    if (codigoJuez || !datosListos || guardadoBloqueadoRef.current) return;
    if (textoEstado === baseLocalRef.current) return;
    encolarGuardado(textoEstado).catch(() => {});
  }, [datosListos, textoEstado]);

  return {
    datosListos,
    errorCarga,
    errorGuardado,
    enviandoRef,
    /** true si un error detuvo los guardados. */
    guardadoBloqueado: () => guardadoBloqueadoRef.current,
    encolarGuardado,
  };
}
