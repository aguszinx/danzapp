// HTML de la ventana de proyección pública (la pantalla grande del evento).
// Es una página aparte (public/proyeccion.html) que recibe este contenido; siempre usa colores oscuros.

import { pesoPorcentual } from "./puntajes.js";

/** Canal entre la mesa y la ventana de proyección (el mismo nombre está en public/proyeccion.html). */
export const CANAL_PROYECCION = "danzapp_proyeccion";

/** Escapa texto para insertarlo en HTML. */
export function escaparHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
const e = escaparHtml;

function htmlBanner(evento, bannerUrl, incluirNombreSiNoHayTitulo) {
  if (bannerUrl) return `<div class="banner banner-img"><img class="relleno" src="${e(bannerUrl)}" alt=""><img class="entera" src="${e(bannerUrl)}" alt="Banner del evento"></div>`;
  const nombre =
    incluirNombreSiNoHayTitulo && !evento.titleFirst && !evento.titleSecond ? e(evento.name) : "";
  const sede = evento.venue ? `<p class="venue">${e(evento.venue)}</p>` : "";
  return `<div class="banner banner-text"><p class="kicker">${e(evento.subtitle || "Evento")}</p><h1>${e(evento.titleFirst)} <span class="gold">${e(evento.titleSecond)}</span>${nombre}</h1>${sede}</div>`;
}

const sinResultados = (nombreCategoria) =>
  `<div class="center"><p class="kicker">${e(nombreCategoria)}</p><h1 class="big">Resultados en preparación</h1><p class="muted">Todavía no hay rutinas con todas las notas en esta categoría.</p></div>`;

function htmlPodio(ranking, mostrar, nombreCategoria) {
  if (!ranking.length) return sinResultados(nombreCategoria);
  const tarjeta = (fila, puesto, medalla) =>
    fila
      ? `<div class="podium-card ${puesto}"><div class="medal">${medalla}</div><p class="podium-name">${e(fila.routine.name)}</p><p class="muted">${e(fila.routine.academy || "")}</p>${mostrar.total ? `<p class="podium-total">${fila.total.toFixed(2)}%</p>` : ""}<div class="place">${fila.rank || puesto}º Puesto</div></div>`
      : '<div class="podium-card"><p class="podium-name">—</p></div>';
  const [primero, segundo, tercero] = ranking;
  return `<div class="center"><p class="kicker">Podio · ${e(nombreCategoria)}</p><h1 class="big">¡Felicitaciones!</h1><div class="podium">${tarjeta(segundo, "2", "🥈")}${tarjeta(primero, "1", "🥇")}${tarjeta(tercero, "3", "🥉")}</div></div>`;
}

/** Filas del ranking que entran en la pantalla sin desplazar: en el proyector nadie puede hacerlo. */
export const FILAS_POR_PAGINA = 7;
export const SEGUNDOS_POR_PAGINA = 8;

/** Reparte las filas en páginas que se alternan solas (con CSS, sin código en la ventana). */
function htmlPaginas(filas) {
  const paginas = [];
  for (let i = 0; i < filas.length; i += FILAS_POR_PAGINA)
    paginas.push(filas.slice(i, i + FILAS_POR_PAGINA).join(""));
  const total = paginas.length;
  if (total <= 1) return `<div class="ranking">${paginas.join("")}</div>`;
  const ciclo = total * SEGUNDOS_POR_PAGINA;
  const paso = `@keyframes pagina{0%{visibility:visible}${(100 / total).toFixed(4)}%,100%{visibility:hidden}}`;
  const bloques = paginas
    .map(
      (pagina, i) =>
        `<div class="pagina" style="animation:pagina ${ciclo}s step-end ${i * SEGUNDOS_POR_PAGINA}s infinite">${pagina}<p class="muted small pie">Página ${i + 1} de ${total}</p></div>`,
    )
    .join("");
  return `<style>${paso}</style><div class="ranking paginado">${bloques}</div>`;
}

function htmlRanking(ranking, mostrar, descartarExtremos, nombreCategoria) {
  if (!ranking.length) return sinResultados(nombreCategoria);
  const filas = ranking.map(
    (fila) =>
      `<div class="rank-row"><span class="rank">${fila.rank}º</span><div class="rank-main"><p>${e(fila.routine.name)}</p><p class="muted small">${e(fila.routine.academy)} · ${e(fila.routine.estilo)}</p></div>${mostrar.total ? `<b class="gold">${fila.total.toFixed(2)}%</b>` : ""}</div>`,
  );
  return `<div class="narrow"><p class="kicker">${e(nombreCategoria)}</p><h1 class="big">Ranking</h1><p class="muted">Ordenado por puntaje total · ${descartarExtremos ? "Descarta mayor y menor" : "Sin descarte"}</p>${htmlPaginas(filas)}</div>`;
}

function htmlRutina({ rutina, resultado, puesto, mostrar, criterios }) {
  const puestoHtml = mostrar.position && puesto ? `<p class="place-inline">Puesto ${puesto}º</p>` : "";
  const totalHtml = mostrar.total
    ? `<p class="kicker">Puntaje total</p><p class="score">${resultado.total.toFixed(2)}%</p><p class="muted small">Sobre 100 · ${resultado.judgeCount} jueces</p>`
    : "";
  const desgloseHtml = mostrar.breakdown
    ? `<div class="breakdown">${criterios
        .map((criterio) => {
          const promedio = resultado.breakdown[criterio.id]?.avg || 0;
          const ancho = ((resultado.breakdown[criterio.id]?.normalized || 0) * 100).toFixed(1);
          return `<div><div class="row"><span>${e(criterio.name)}</span><span class="muted small">${promedio.toFixed(2)} · ${Math.round(pesoPorcentual(criterio, criterios))} %</span></div><div class="bar"><i style="width:${ancho}%"></i></div></div>`;
        })
        .join("")}</div>`
    : "";
  const juecesHtml = mostrar.judges
    ? `<p class="muted small">Jueces: ${e(resultado.scoredJudges.map((juez) => juez.name).join(" · "))}</p>`
    : "";
  return `<div class="routine"><div><p class="kicker">Resultado</p><h1 class="huge">${e(rutina.name)}</h1><p class="academy">${e(rutina.choreo ? rutina.competitor : "")}</p><p class="academy">${e(rutina.academy || "")}</p><div class="chips"><span>${e(rutina.edad)}</span><span class="chip-gold">${e(rutina.estilo)}</span><span>${e(rutina.modalidad)}</span></div>${puestoHtml}</div><div class="score-card">${totalHtml}${desgloseHtml}${juecesHtml}</div></div>`;
}

/**
 * ¿La proyección muestra el banner en vez de resultados?
 * (no se envió nada todavía, se eligió banner, se espera la devolución, o falta la rutina).
 */
export function aireMuestraBanner({ aire, rutina }) {
  return (
    !aire.enviado ||
    aire.vistaPrevia === "Banner" ||
    (aire.modo === "Automático post-devolución" && !aire.devolucionPublicada) ||
    (!rutina &&
      aire.modo !== "Ganadores" &&
      aire.queMostrar !== "Podio" &&
      aire.queMostrar !== "Ranking categoría")
  );
}

/**
 * Contenido (sin <html>) de la proyección según lo que está "al aire".
 * @param {object} datos
 * @param {object} datos.aire  { enviado, vistaPrevia, modo, queMostrar, mostrar, devolucionPublicada, bannerUrl }
 * @param {object|undefined} datos.rutina      rutina al aire (si hay)
 * @param {object|null} datos.resultado        calcularPuntaje de esa rutina
 * @param {Array} datos.rankingCategoria        resultados públicos de la categoría elegida (solo completas)
 * @param {string} datos.nombreCategoria        nombre legible de esa categoría
 */
export function contenidoProyeccion({
  evento,
  aire,
  rutina,
  resultado,
  puesto,
  rankingCategoria,
  nombreCategoria,
  criterios,
  descartarExtremos,
}) {
  if (aireMuestraBanner({ aire, rutina })) return htmlBanner(evento, aire.bannerUrl, true);
  if (aire.modo === "Ganadores" || aire.queMostrar === "Podio")
    return htmlPodio(rankingCategoria.slice(0, 3), aire.mostrar, nombreCategoria);
  if (aire.queMostrar === "Ranking categoría")
    return htmlRanking(rankingCategoria, aire.mostrar, descartarExtremos, nombreCategoria);
  // Una rutina incompleta no sale al público (por ejemplo, si se retiró una nota después de enviarla).
  if (rutina && resultado?.complete)
    return htmlRutina({ rutina, resultado, puesto, mostrar: aire.mostrar, criterios });
  return htmlBanner(evento, aire.bannerUrl, false);
}

export const ESTILOS_PROYECCION = `body{margin:0;background:#080705;color:#ddd2b8;font-family:Manrope,ui-sans-serif,system-ui,sans-serif;font-size:clamp(16px,2.2vmin,34px)}h1,.medal,.rank,.score,.podium-total{font-family:Fraunces,Georgia,serif}*{box-sizing:border-box}.wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:32px}.gold{color:#e9b84f}.kicker{color:#e9b84f;font-size:clamp(14px,1.9vmin,30px);font-weight:800;letter-spacing:.28em;text-transform:uppercase}.banner{flex:none;width:calc(100% + 64px);min-height:100vh;margin:-32px;display:flex}.banner-img{position:relative;height:100vh;overflow:hidden}.banner img{position:absolute;inset:0;width:100%;height:100%}.banner img.relleno{object-fit:cover;filter:blur(40px) brightness(.45);transform:scale(1.15)}.banner img.entera{object-fit:contain}.banner-text{flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:32px}.banner-text h1{font-size:clamp(42px,8vmin,128px);line-height:.95;margin:16px 0}.venue{color:#a99c7e}.center{text-align:center;width:100%}.big{font-size:clamp(42px,6.5vmin,104px);line-height:1;margin:16px 0}.huge{font-size:clamp(52px,8.5vmin,136px);line-height:.9;margin:16px 0}.muted{color:#a99c7e}.small{font-size:clamp(14px,1.9vmin,30px)}.podium{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;max-width:min(92vw,1700px);margin:32px auto;align-items:end}.podium-card{background:#12100c;border:1px solid #2b2519;border-radius:24px;padding:24px}.podium-card.\\31 {background:#e9b84f;color:#12100c}.podium-card.\\31  .muted{color:rgba(18,16,12,.8)}.medal{font-size:clamp(52px,7vmin,112px)}.podium-name{font-weight:800;font-size:clamp(18px,2.8vmin,44px)}.podium-total{font-size:clamp(32px,4.5vmin,72px);font-weight:900;color:#e9b84f}.podium-card.\\31  .podium-total{color:#12100c}.place{margin-top:16px;border-radius:999px;padding:10px;font-size:clamp(14px,1.7vmin,26px);font-weight:800;letter-spacing:.12em;text-transform:uppercase;background:#2a2315}.podium-card.\\31  .place{background:#12100c;color:#ddd2b8}.narrow{width:100%;max-width:min(92vw,160vmin)}.ranking{margin-top:2.4vmin}.paginado{display:grid;grid-template-columns:minmax(0,1fr)}.pagina{grid-area:1/1;visibility:hidden}.pie{text-align:center;margin:0}.rank-row{display:flex;align-items:center;gap:16px;background:#12100c;border:1px solid #2b2519;border-radius:999px;padding:1.1vmin 3vmin;margin-bottom:1vmin}.rank{min-width:2.4em;text-align:center;color:#e9b84f;font-weight:900}.rank-main{flex:1;min-width:0}.rank-main p{margin:0;font-weight:700;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.routine{display:grid;grid-template-columns:1.35fr .65fr;gap:32px;align-items:center;width:100%;max-width:min(92vw,1900px)}.academy{font-size:clamp(18px,2.8vmin,44px);color:#a99c7e}.chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:20px}.chips span{background:#2a2315;border:1px solid #2b2519;border-radius:999px;padding:8px 14px;font-size:clamp(14px,1.9vmin,28px);font-weight:700}.chips .chip-gold{background:#e9b84f;color:#12100c;border-color:transparent}.place-inline{display:inline-block;margin-top:28px;background:#2a2315;border:1px solid #2b2519;border-radius:999px;padding:10px 20px;font-size:clamp(14px,1.9vmin,28px);font-weight:800;letter-spacing:.12em;text-transform:uppercase}.score-card{background:#171410;border:1px solid #2b2519;border-radius:28px;padding:28px;text-align:center}.score{font-size:clamp(64px,11vmin,176px);line-height:.85;margin:8px 0;color:#e9b84f;font-weight:900}.breakdown{text-align:left;margin-top:24px}.row{display:flex;justify-content:space-between;gap:12px;font-size:clamp(14px,1.9vmin,28px);font-weight:700;margin-top:12px}.bar{height:6px;background:#2a2315;border-radius:999px;overflow:hidden;margin-top:6px}.bar i{display:block;height:100%;background:#e9b84f}@media(max-width:760px){.podium,.routine{grid-template-columns:1fr}.banner-text h1,.big{font-size:42px}.huge{font-size:52px}.score{font-size:64px}}`;
