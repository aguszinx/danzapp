// Conversión de las devoluciones de voz a MP3 en el navegador de la mesa (sin programas externos),
// para mandarlas por WhatsApp. El navegador decodifica el original (WebM/Opus o M4A) y lamejs lo
// codifica en MP3. Si un audio no se puede convertir, va en su formato original.
import { Mp3Encoder } from "@breezystack/lamejs";
import { crearZip } from "./xlsx.js";

const FRECUENCIA = 44100;
const KBPS = 96; // calidad de voz clara; ~1,7 MB por 2:30
const MUESTRAS_POR_BLOQUE = 1152;

/** Convierte un audio (Blob o ArrayBuffer) a MP3 mono. Devuelve un Uint8Array. */
export async function convertirAMp3(original) {
  const datos = original instanceof ArrayBuffer ? original : await original.arrayBuffer();
  // OfflineAudioContext decodifica y lleva todo a 44,1 kHz sin usar la placa de sonido.
  const contexto = new OfflineAudioContext(1, 1, FRECUENCIA);
  const audio = await contexto.decodeAudioData(datos.slice(0));
  // Mezcla a mono.
  const largo = audio.length;
  const mono = new Float32Array(largo);
  for (let canal = 0; canal < audio.numberOfChannels; canal++) {
    const muestras = audio.getChannelData(canal);
    for (let i = 0; i < largo; i++) mono[i] += muestras[i] / audio.numberOfChannels;
  }
  const pcm = new Int16Array(largo);
  for (let i = 0; i < largo; i++) {
    const v = Math.max(-1, Math.min(1, mono[i]));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const codificador = new Mp3Encoder(1, audio.sampleRate, KBPS);
  const partes = [];
  for (let i = 0; i < largo; i += MUESTRAS_POR_BLOQUE) {
    const parte = codificador.encodeBuffer(pcm.subarray(i, i + MUESTRAS_POR_BLOQUE));
    if (parte.length) partes.push(parte);
    // Ceder el control cada tanto para que la página no se congele.
    if (i % (MUESTRAS_POR_BLOQUE * 400) === 0) await new Promise((ok) => setTimeout(ok, 0));
  }
  const final = codificador.flush();
  if (final.length) partes.push(final);
  const salida = new Uint8Array(partes.reduce((total, p) => total + p.length, 0));
  let posicion = 0;
  for (const parte of partes) {
    salida.set(parte, posicion);
    posicion += parte.length;
  }
  return salida;
}

const nombreArchivo = (texto) => {
  const limpio = String(texto ?? "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return limpio || "sin nombre";
};
const extensionOriginal = (mime) => (/mp4|aac/.test(mime) ? ".m4a" : /ogg/.test(mime) ? ".ogg" : ".webm");

/**
 * Arma el ZIP de audios en MP3: audios/<Academia>/<N.º>_<Competidor - Coreografía>/Juez_<Nombre>.mp3
 * @param {object} datos { audios, rutinas, jueces, alAvanzar(hechos, total) }
 * @returns {Promise<{ zip: Uint8Array, convertidos: number, originales: string[] }>}
 */
export async function zipAudiosMp3({ audios, rutinas, jueces, alAvanzar = () => {} }) {
  const archivos = [];
  const originales = [];
  let convertidos = 0;
  for (const [indice, audio] of audios.entries()) {
    alAvanzar(indice, audios.length);
    const rutina = rutinas.find((r) => r.id === audio.routine_id);
    const juez = jueces.find((j) => j.id === audio.judge_id);
    const academia = nombreArchivo(rutina?.academy?.trim() || "Sin academia");
    const carpeta = rutina
      ? `${String(rutina.order).padStart(3, "0")}_${nombreArchivo(rutina.choreo ? `${rutina.competitor} - ${rutina.choreo}` : rutina.competitor)}`
      : `Rutina ${audio.routine_id}`;
    const nombreJuez = nombreArchivo(
      `Juez_${juez?.name || audio.judge_id}${audio.complete ? "" : " (incompleto)"}`,
    );
    const base = `audios/${academia}/${carpeta}/${nombreJuez}`;
    const respuesta = await fetch(
      `/api/audio/file?routine=${encodeURIComponent(audio.routine_id)}&judge=${encodeURIComponent(audio.judge_id)}`,
      { cache: "no-store" },
    );
    if (!respuesta.ok) continue;
    const original = await respuesta.arrayBuffer();
    try {
      archivos.push({ nombre: `${base}.mp3`, datos: await convertirAMp3(original) });
      convertidos++;
    } catch {
      archivos.push({ nombre: base + extensionOriginal(audio.mime), datos: new Uint8Array(original) });
      originales.push(base);
    }
  }
  alAvanzar(audios.length, audios.length);
  if (originales.length) {
    const aviso =
      "Estos audios no se pudieron convertir a MP3 en este navegador y van en su formato original\r\n" +
      "(se escuchan con VLC o con el navegador):\r\n" +
      originales.map((n) => `- ${n}`).join("\r\n") +
      "\r\n";
    archivos.push({ nombre: "LEEME - formato de audios.txt", datos: new TextEncoder().encode(aviso) });
  }
  return { zip: crearZip(archivos), convertidos, originales };
}
