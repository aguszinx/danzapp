// Grabación de la devolución por voz del juez (en la tablet y en la "Vista Juez" de la mesa).
// Mientras se graba, cada fragmento de ~5 s se guarda en el navegador y se sube a la mesa en
// segundo plano (ver subidaAudio.js). El tiempo en pausa no cuenta para el límite.
import { useEffect, useRef, useState } from "react";
import { descartarToma, encolarFragmento } from "../subidaAudio.js";
import { generarId } from "../constantes.js";

const FRAGMENTO_MS = 5000;
const TIPOS_AUDIO = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

/** "mm:ss" */
export function formatearDuracion(segundos) {
  const minutos = Math.floor(segundos / 60);
  const resto = Math.floor(segundos % 60);
  return `${String(minutos).padStart(2, "0")}:${String(resto).padStart(2, "0")}`;
}

/** Por qué este navegador no puede grabar ("" si puede). */
export function motivoSinGrabacion() {
  if (typeof window === "undefined") return "";
  if (!window.isSecureContext)
    return "Para grabar, abrí la planilla con el enlace seguro (HTTPS) que te da la mesa.";
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    return "Este navegador no permite grabar audio.";
  return "";
}

/**
 * Estados: "idle" (sin grabación) → "recording" ⇄ "paused" → "ready" (lista); "error" si no hay micrófono.
 * @param {object} opciones
 * @param {string} opciones.codigoJuez   Código de la tablet ("" en la mesa).
 * @param {number} opciones.maxSegundos  Duración máxima; al llegar se corta sola.
 * @param {(texto: string) => void} opciones.avisar
 */
export function useGrabacion({ codigoJuez = "", maxSegundos = 150, avisar = () => {} } = {}) {
  const [estadoGrabacion, setEstadoGrabacion] = useState("idle");
  const [segundosGrabados, setSegundosGrabados] = useState(0);
  const [audioUrl, setAudioUrl] = useState("");
  const [errorGrabacion, setErrorGrabacion] = useState("");
  const [nivelMicrofono, setNivelMicrofono] = useState(0); // 0–100, para las barritas
  const [tomaActual, setTomaActual] = useState(null); // { take, routineId, judgeId }

  const grabadorRef = useRef(null); // MediaRecorder
  const fragmentosRef = useRef([]); // copia completa local, para escuchar antes de enviar
  const tomaRef = useRef(null);
  const secuenciaRef = useRef(0);
  const segundosRef = useRef(0);
  const descartandoRef = useRef(false);
  const streamRef = useRef(null);
  const contextoAudioRef = useRef(null);
  const analizadorRef = useRef(null);
  const temporizadorRef = useRef(null);
  const animacionNivelRef = useRef(null);
  const maxRef = useRef(maxSegundos);
  maxRef.current = maxSegundos;

  const detenerTemporizador = () => {
    if (temporizadorRef.current !== null) {
      window.clearInterval(temporizadorRef.current);
      temporizadorRef.current = null;
    }
  };
  const iniciarTemporizador = () => {
    detenerTemporizador();
    temporizadorRef.current = window.setInterval(() => {
      segundosRef.current += 1;
      setSegundosGrabados(segundosRef.current);
      if (segundosRef.current >= maxRef.current) {
        avisar(`Se alcanzó el límite de ${formatearDuracion(maxRef.current)}: la grabación se cortó.`);
        detenerGrabacion();
      }
    }, 1000);
  };

  const detenerNivel = () => {
    if (animacionNivelRef.current !== null) {
      cancelAnimationFrame(animacionNivelRef.current);
      animacionNivelRef.current = null;
    }
    setNivelMicrofono(0);
  };
  const iniciarNivel = () => {
    const analizador = analizadorRef.current;
    if (!analizador) return;
    const muestras = new Uint8Array(analizador.fftSize);
    const medir = () => {
      try {
        analizador.getByteTimeDomainData(muestras);
        let energia = 0;
        for (const muestra of muestras) {
          const valor = (muestra - 128) / 128;
          energia += valor * valor;
        }
        setNivelMicrofono(Math.min(100, Math.round(Math.sqrt(energia / muestras.length) * 320)));
      } catch {}
      animacionNivelRef.current = requestAnimationFrame(medir);
    };
    animacionNivelRef.current = requestAnimationFrame(medir);
  };

  const liberarMicrofono = () => {
    streamRef.current?.getTracks().forEach((pista) => pista.stop());
    streamRef.current = null;
    try {
      contextoAudioRef.current?.close();
    } catch {}
    contextoAudioRef.current = null;
    analizadorRef.current = null;
  };

  /** Guarda un fragmento para subirlo (salvo que la grabación se esté descartando). */
  const enviarFragmento = (blob, final) => {
    const toma = tomaRef.current;
    if (!toma || descartandoRef.current) return;
    encolarFragmento({
      ...toma,
      codigo: codigoJuez,
      seq: secuenciaRef.current++,
      blob,
      final,
      seconds: segundosRef.current,
      mime: grabadorRef.current?.mimeType || "audio/webm",
    }).catch(() => setErrorGrabacion("No se pudo guardar el audio en este dispositivo."));
  };

  /** Empieza a grabar la devolución de una rutina. Una grabación nueva reemplaza a la anterior. */
  const empezarGrabacion = async (routineId, judgeId) => {
    setErrorGrabacion("");
    if (estadoGrabacion === "recording" || estadoGrabacion === "paused") return;
    const motivo = motivoSinGrabacion();
    if (motivo) {
      setEstadoGrabacion("error");
      setErrorGrabacion(motivo);
      return;
    }
    if (audioUrl) {
      try {
        URL.revokeObjectURL(audioUrl);
      } catch {}
      setAudioUrl("");
    }
    // Si había otra grabación de esta misma rutina sin terminar de subir, ya no hace falta.
    if (tomaRef.current && tomaRef.current.routineId === routineId)
      descartarToma({ ...tomaRef.current, codigo: codigoJuez });
    fragmentosRef.current = [];
    secuenciaRef.current = 0;
    segundosRef.current = 0;
    descartandoRef.current = false;
    setSegundosGrabados(0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const contexto = new (window.AudioContext || window.webkitAudioContext)();
      contextoAudioRef.current = contexto;
      const analizador = contexto.createAnalyser();
      analizador.fftSize = 512;
      contexto.createMediaStreamSource(stream).connect(analizador);
      analizadorRef.current = analizador;

      const tipo = TIPOS_AUDIO.find((t) => MediaRecorder.isTypeSupported(t));
      const grabador = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
      grabadorRef.current = grabador;
      tomaRef.current = { take: `${Date.now().toString(36)}${generarId()}`, routineId, judgeId };
      setTomaActual(tomaRef.current);
      grabador.ondataavailable = (evento) => {
        if (evento.data.size > 0) {
          fragmentosRef.current.push(evento.data);
          enviarFragmento(evento.data, false);
        }
      };
      grabador.onstop = () => {
        enviarFragmento(new Blob([], { type: grabador.mimeType }), true); // marca de fin
        if (!descartandoRef.current) {
          const audio = new Blob(fragmentosRef.current, { type: grabador.mimeType || "audio/webm" });
          setAudioUrl(URL.createObjectURL(audio));
          setEstadoGrabacion("ready");
        }
        detenerTemporizador();
        detenerNivel();
        liberarMicrofono();
      };
      grabador.start(FRAGMENTO_MS);
      setEstadoGrabacion("recording");
      iniciarTemporizador();
      iniciarNivel();
    } catch (error) {
      liberarMicrofono();
      setEstadoGrabacion("error");
      setErrorGrabacion(
        error?.name === "NotAllowedError"
          ? "El navegador no tiene permiso para usar el micrófono. Habilitalo en los ajustes del sitio."
          : "No se pudo acceder al micrófono. Revisá que esté conectado y probá de nuevo.",
      );
    }
  };

  const pausarGrabacion = () => {
    const grabador = grabadorRef.current;
    if (grabador && grabador.state === "recording") {
      try {
        grabador.pause();
      } catch {}
      setEstadoGrabacion("paused");
      detenerTemporizador();
      detenerNivel();
    }
  };

  const reanudarGrabacion = () => {
    const grabador = grabadorRef.current;
    if (grabador && grabador.state === "paused") {
      try {
        grabador.resume();
      } catch {}
      setEstadoGrabacion("recording");
      iniciarTemporizador();
      iniciarNivel();
    }
  };

  /** Termina la grabación; el audio queda listo cuando el grabador avisa (onstop). */
  function detenerGrabacion() {
    const grabador = grabadorRef.current;
    if (grabador && (grabador.state === "recording" || grabador.state === "paused")) {
      try {
        grabador.stop();
      } catch {
        setEstadoGrabacion("ready");
        detenerTemporizador();
        detenerNivel();
        liberarMicrofono();
      }
    }
  }

  /** Descarta la grabación (también lo que ya se había subido a la mesa). */
  const borrarGrabacion = () => {
    detenerTemporizador();
    detenerNivel();
    descartandoRef.current = true;
    const grabador = grabadorRef.current;
    if (grabador && (grabador.state === "recording" || grabador.state === "paused")) {
      try {
        grabador.stop();
      } catch {}
    }
    liberarMicrofono();
    if (tomaRef.current) descartarToma({ ...tomaRef.current, codigo: codigoJuez });
    tomaRef.current = null;
    setTomaActual(null);
    if (audioUrl) {
      try {
        URL.revokeObjectURL(audioUrl);
      } catch {}
    }
    setAudioUrl("");
    setSegundosGrabados(0);
    segundosRef.current = 0;
    setEstadoGrabacion("idle");
    setErrorGrabacion("");
  };

  /** Después de enviar el puntaje: deja el grabador listo para la rutina siguiente (la subida sigue). */
  const reiniciarTrasEnvio = () => {
    setAudioUrl("");
    setSegundosGrabados(0);
    segundosRef.current = 0;
    setEstadoGrabacion("idle");
    setErrorGrabacion("");
    tomaRef.current = null;
    setTomaActual(null);
  };

  // Al cerrar la app: cortar temporizadores y soltar el micrófono.
  useEffect(
    () => () => {
      detenerTemporizador();
      detenerNivel();
      try {
        grabadorRef.current?.stop();
      } catch {}
      liberarMicrofono();
    },
    [],
  );

  const grabando = estadoGrabacion === "recording" || estadoGrabacion === "paused";
  const duracion = formatearDuracion(segundosGrabados);
  const textoEstadoGrabacion =
    estadoGrabacion === "recording"
      ? "Grabando..."
      : estadoGrabacion === "paused"
        ? "Grabación en pausa"
        : estadoGrabacion === "ready"
          ? `Grabación lista (${duracion})`
          : "Sin grabación";

  return {
    estadoGrabacion,
    grabando,
    segundosGrabados,
    duracion,
    audioUrl,
    errorGrabacion,
    nivelMicrofono,
    textoEstadoGrabacion,
    tomaActual,
    empezarGrabacion,
    pausarGrabacion,
    reanudarGrabacion,
    detenerGrabacion,
    borrarGrabacion,
    reiniciarTrasEnvio,
  };
}
