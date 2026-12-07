// Banner del evento: la imagen cargada o, si no hay, el título del evento en texto.
import { useApp } from "../contexto.js";
export default function BannerEvento({ url }) {
  const { evento } = useApp();
  // La imagen se ve completa, sin recortes; las franjas que sobran se rellenan con ella misma desenfocada.
  if (url)
    return (
      <div className="relative h-full min-h-[inherit] w-full overflow-hidden">
        <img
          src={url}
          alt=""
          className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl brightness-50"
        />
        <img src={url} alt="Banner del evento" className="absolute inset-0 h-full w-full object-contain" />
      </div>
    );
  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-fondo px-6 text-center">
      <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-oro">
        {evento.subtitle || "Evento"}
      </p>
      <h2 className="mt-3 font-display text-[42px] sm:text-[64px] font-black leading-[0.95] text-tinta">
        <span>{evento.titleFirst}</span>
        {evento.titleFirst && evento.titleSecond && <span> </span>}
        <span className="gold-text">{evento.titleSecond}</span>
        {!evento.titleFirst && !evento.titleSecond && <span>{evento.name}</span>}
      </h2>
      {evento.venue && <p className="mt-4 text-[14px] text-tenue">{evento.venue}</p>}
    </div>
  );
}
