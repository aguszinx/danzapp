// Estilos en línea compartidos. Usan variables CSS (--bg-*, --fg-*, --bd-*) que cambian con el modo día.

/** Chips de categoría: edad (dorado), estilo y modalidad. */
export function estiloChip(grupo) {
  const color =
    grupo === "edad"
      ? "rgb(var(--fg-oro))"
      : grupo === "estilo"
        ? "rgb(var(--fg-tinta-2))"
        : "rgb(var(--fg-tinta-3))";
  return { background: "rgb(var(--bg-realce))", borderColor: "rgb(var(--bd-suave))", color };
}

/** Botones de filtro: dorado si está activo. */
export function estiloFiltro(activo) {
  return {
    background: activo ? "rgb(var(--bg-oro))" : "rgb(var(--bg-realce-fuerte))",
    color: activo ? "rgb(var(--fg-sobre-oro))" : "rgb(var(--fg-tinta))",
    borderColor: activo ? "rgb(var(--bd-oro))" : "rgb(var(--bd-realce))",
  };
}
