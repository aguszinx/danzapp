// Proyección en vivo: lo que está al aire.
import BannerEvento from "../componentes/BannerEvento.jsx";
import { useApp } from "../contexto.js";
import { pesoPorcentual } from "../puntajes.js";
export default function ProyeccionVivo() {
  const {
    aireBannerUrl,
    aireCategoria,
    aireDevolucionPublicada,
    aireEnviado,
    aireModo,
    aireMostrar,
    aireQueMostrar,
    aireRutinaId,
    aireVistaPrevia,
    categoriaValida,
    categoriasRanking,
    criterios,
    descartarExtremos,
    publicoDe,
    puestoDe,
    puntajeDe,
    ranking,
    setPantalla,
  } = useApp();
  const aireRutina = ranking.find((fila) => fila.routine.id === aireRutinaId)?.routine;
  const aireResultado = aireRutinaId ? puntajeDe(aireRutinaId) : null;
  const categoriaAlAire = categoriaValida(aireCategoria);
  const nombreCategoria = categoriasRanking.find((c) => c.key === categoriaAlAire)?.label || "";
  const rankingCategoria = publicoDe(categoriaAlAire);
  const podio = rankingCategoria.slice(0, 3);
  const muestraCategoria =
    aireModo === "Ganadores" || aireQueMostrar === "Podio" || aireQueMostrar === "Ranking categoría";
  const aireMuestraBanner =
    !aireEnviado ||
    aireVistaPrevia === "Banner" ||
    (aireModo === "Automático post-devolución" && !aireDevolucionPublicada) ||
    (!muestraCategoria && !(aireRutina && aireResultado?.complete));
  return (
    <div className="overflow-hidden rounded-[24px] bg-fondo text-tinta shadow-[0_24px_64px_rgba(0,0,0,0.35)] border border-[var(--line)]">
      <h2 className="sr-only">Proyección en vivo</h2>
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="flex h-2.5 w-2.5 rounded-full bg-oro animate-pulse" />
          <span className="pill bg-realce border-suave text-oro">AL AIRE - Lo que ve el público</span>
          <span className="hidden text-[12px] text-tenue sm:inline">
            {aireEnviado
              ? "Último envío desde previsualización"
              : "Sin envíos todavía · banner de tiempos muertos"}
          </span>
        </div>
        <button
          onClick={() => setPantalla("vivo")}
          className="rounded-full btn-secondary px-4 py-2.5 text-[12px] font-bold"
        >
          Volver a previsualización
        </button>
      </div>
      <div className="relative min-h-[72vh] overflow-hidden">
        <div className="absolute -left-32 top-10 h-[420px] w-[420px] rounded-full bg-oro/15 blur-[80px]" />
        <div className="absolute right-0 bottom-0 h-[420px] w-[420px] rounded-full bg-oro-claro/10 blur-[80px]" />
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, #ddd2b8 1px, transparent 0)",
            backgroundSize: "32px 32px",
          }}
        />
        <div className="relative flex min-h-[72vh] flex-col justify-center p-6 sm:p-12">
          {aireMuestraBanner ? (
            <div className="min-h-[62vh] overflow-hidden rounded-[24px] border border-[var(--line)]">
              <BannerEvento url={aireBannerUrl} />
            </div>
          ) : muestraCategoria && !rankingCategoria.length ? (
            <div className="py-24 text-center">
              <p className="text-oro font-body font-extrabold tracking-[0.16em] uppercase text-[12px]">
                {nombreCategoria}
              </p>
              <h2 className="font-display text-[44px] mt-3 font-black tracking-tight">
                Resultados en preparación
              </h2>
            </div>
          ) : aireModo === "Ganadores" || aireQueMostrar === "Podio" ? (
            <div>
              <p className="text-center text-oro font-body font-extrabold tracking-[0.16em] uppercase text-[12px]">
                Podio · {nombreCategoria}
              </p>
              <h2 className="text-center font-display text-[52px] sm:text-[72px] mt-3 font-black tracking-tight">
                ¡Felicitaciones!
              </h2>
              <div className="mt-10 grid sm:grid-cols-3 gap-4 items-end max-w-5xl mx-auto">
                <div className="order-2 sm:order-1 bg-hondo border border-[var(--line)] rounded-[24px] p-6 text-center">
                  <div className="text-[52px]">🥈</div>
                  <p className="font-display font-bold text-[18px] mt-2 leading-tight">
                    {podio[1]?.routine.name || "—"}
                  </p>
                  <p className="text-tenue text-[12px] mt-1">{podio[1]?.routine.academy || ""}</p>
                  {aireMostrar.total && (
                    <p className="font-display gold-text text-[32px] font-black mt-3">
                      {podio[1] ? podio[1].total.toFixed(2) + "%" : "—"}
                    </p>
                  )}
                  <div className="bg-realce text-tinta-2 rounded-full mt-4 py-2.5 font-extrabold text-[12px] tracking-wider uppercase">
                    {podio[1]?.rank || 2}º Puesto
                  </div>
                </div>
                <div className="order-1 sm:order-2 btn-gold rounded-[24px] p-7 text-center">
                  <div className="text-[64px]">🥇</div>
                  <p className="font-display font-black text-[22px] mt-2 leading-tight">
                    {podio[0]?.routine.name || "—"}
                  </p>
                  <p className="text-sobre-oro/80 text-[12px] mt-1">{podio[0]?.routine.academy || ""}</p>
                  {aireMostrar.total && (
                    <p className="font-display text-[42px] font-black mt-3">
                      {podio[0] ? podio[0].total.toFixed(2) + "%" : "—"}
                    </p>
                  )}
                  <div className="bg-hondo text-tinta rounded-full mt-4 py-3 font-extrabold text-[12px] tracking-wider uppercase">
                    {podio[0]?.rank || 1}º Puesto
                  </div>
                </div>
                <div className="order-3 bg-hondo border border-[var(--line)] rounded-[24px] p-6 text-center">
                  <div className="text-[52px]">🥉</div>
                  <p className="font-display font-bold text-[18px] mt-2 leading-tight">
                    {podio[2]?.routine.name || "—"}
                  </p>
                  <p className="text-tenue text-[12px] mt-1">{podio[2]?.routine.academy || ""}</p>
                  {aireMostrar.total && (
                    <p className="font-display gold-text text-[32px] font-black mt-3">
                      {podio[2] ? podio[2].total.toFixed(2) + "%" : "—"}
                    </p>
                  )}
                  <div className="bg-panel text-tinta-2 rounded-full mt-4 py-2.5 font-extrabold text-[12px] tracking-wider uppercase">
                    {podio[2]?.rank || 3}º Puesto
                  </div>
                </div>
              </div>
            </div>
          ) : aireQueMostrar === "Ranking categoría" ? (
            <div className="mx-auto w-full max-w-4xl">
              <p className="text-oro font-body font-extrabold tracking-[0.16em] uppercase text-[12px]">
                {nombreCategoria}
              </p>
              <h2 className="font-display text-[44px] sm:text-[56px] font-black tracking-tight">Ranking</h2>
              <p className="text-tenue text-[13px] mt-1">
                {"Ordenado por puntaje total · "}
                {descartarExtremos ? "Descarta mayor y menor" : "Sin descarte"}
              </p>
              <div className="mt-7 space-y-2.5">
                {rankingCategoria.map((fila) => (
                  <div
                    className="flex items-center gap-4 bg-hondo border border-[var(--line)] rounded-full px-5 py-3.5"
                    key={fila.routine.id}
                  >
                    <span className="w-8 text-center font-display font-black text-[18px] text-oro">
                      {fila.rank}º
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-display font-bold truncate text-[15px]">{fila.routine.name}</p>
                      <p className="text-[12px] text-tenue">
                        {fila.routine.academy}
                        {" · "}
                        {fila.routine.estilo}
                      </p>
                    </div>
                    {aireMostrar.total && (
                      <b className="font-display gold-text text-[20px]">{fila.total.toFixed(2) + "%"}</b>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : aireRutina ? (
            <div className="grid md:grid-cols-[1.35fr_.65fr] gap-8 items-center">
              <div>
                <p className="text-oro font-body font-extrabold tracking-[0.16em] uppercase text-[12px]">
                  Resultado
                </p>
                <h2 className="font-display text-[56px] sm:text-[84px] leading-[0.9] mt-3 font-black tracking-[-0.03em]">
                  {aireRutina.name}
                </h2>
                <p className="text-[18px] text-tenue mt-3">
                  {[aireRutina.choreo ? aireRutina.competitor : "", aireRutina.academy]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div className="flex flex-wrap gap-2 mt-5">
                  <span className="chip bg-realce text-tinta-2 border-suave">{aireRutina.edad}</span>
                  <span className="chip btn-gold border-transparent">{aireRutina.estilo}</span>
                  <span className="chip bg-realce text-tinta-2 border-suave">{aireRutina.modalidad}</span>
                </div>
                {aireMostrar.position && puestoDe(aireRutina.id) && (
                  <p className="mt-7 inline-block rounded-full bg-realce text-tinta-2 px-5 py-2.5 font-extrabold text-[12px] tracking-[0.12em] uppercase border border-[var(--line)]">
                    {"Puesto "}
                    {puestoDe(aireRutina.id)}º
                  </p>
                )}
              </div>
              <div className="rounded-[28px] bg-panel text-tinta p-7 text-center shadow-[0_16px_48px_rgba(0,0,0,0.25)] border border-[var(--line)]">
                {aireMostrar.total && (
                  <>
                    <p className="text-[12px] font-extrabold tracking-[0.16em] uppercase text-oro">
                      Puntaje total
                    </p>
                    <p className="font-display gold-text text-[88px] leading-[0.85] mt-2 font-black tracking-[-0.04em]">
                      {aireResultado ? aireResultado.total.toFixed(2) + "%" : "—"}
                    </p>
                    <p className="text-[12px] font-bold text-tenue mt-1">
                      {"Sobre 100 · "}
                      {aireResultado?.judgeCount}
                      {" jueces"}
                    </p>
                  </>
                )}
                {aireMostrar.breakdown && (
                  <div className="text-left mt-6 space-y-3">
                    {criterios.map((criterio) => (
                      <div key={criterio.id}>
                        <div className="flex justify-between text-[12px] font-bold">
                          <span className="text-tinta">{criterio.name}</span>
                          <span className="text-tenue">
                            {aireResultado?.breakdown[criterio.id]?.avg.toFixed(2)}
                            {" · "}
                            {Math.round(pesoPorcentual(criterio, criterios))} %
                          </span>
                        </div>
                        <div className="h-1.5 bg-realce rounded-full overflow-hidden mt-1.5">
                          <div
                            className="h-full bg-oro"
                            style={{
                              width: `${(aireResultado?.breakdown[criterio.id]?.normalized || 0) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {aireMostrar.judges && (
                  <p className="text-[12px] text-tenue mt-5 font-medium">
                    {"Jueces: "}
                    {(aireResultado?.scoredJudges || []).map((juez) => juez.name).join(" · ")}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="min-h-[62vh] overflow-hidden rounded-[24px] border border-[var(--line)]">
              <BannerEvento url={aireBannerUrl} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
