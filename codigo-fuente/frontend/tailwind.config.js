/** Color definido como canales RGB en estilos.css; permite opacidad (bg-oro/20). */
const c = (variable) => `rgb(var(${variable}) / <alpha-value>)`;
const fondos = {
  fondo: c("--bg-fondo"),
  "fondo-alt": c("--bg-fondo-alt"),
  tarjeta: c("--bg-tarjeta"),
  hondo: c("--bg-hondo"),
  panel: c("--bg-panel"),
  campo: c("--bg-campo"),
  "realce-fuerte": c("--bg-realce-fuerte"),
  realce: c("--bg-realce"),
  suave: c("--bg-suave"),
  "exito-fondo": c("--bg-exito-fondo"),
  "peligro-fondo": c("--bg-peligro-fondo"),
  oro: c("--bg-oro"),
  "oro-claro": c("--bg-oro-claro"),
  exito: c("--bg-exito"),
  apagado: c("--bg-apagado"),
};
const textos = {
  tinta: c("--fg-tinta"),
  "tinta-2": c("--fg-tinta-2"),
  "tinta-3": c("--fg-tinta-3"),
  tenue: c("--fg-tenue"),
  apagado: c("--fg-apagado"),
  oro: c("--fg-oro"),
  "oro-claro": c("--fg-oro-claro"),
  exito: c("--fg-exito"),
  peligro: c("--fg-peligro"),
  "peligro-sobre": c("--fg-peligro-sobre"),
  "sobre-oro": c("--fg-sobre-oro"),
};
const bordes = {
  panel: c("--bd-panel"),
  realce: c("--bd-realce"),
  suave: c("--bd-suave"),
  oro: c("--bd-oro"),
  "oro-claro": c("--bd-oro-claro"),
  tenue: c("--bd-tenue"),
  peligro: c("--bd-peligro"),
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: { backgroundColor: fondos, textColor: textos, borderColor: bordes, accentColor: textos },
  },
  plugins: [],
};
