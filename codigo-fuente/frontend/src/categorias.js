// Utilidades de categorías: las rutinas guardan el nombre de su edad, estilo y modalidad,
// así que renombrar o borrar una categoría tiene que tener en cuenta a esas rutinas.

/** Campo de la rutina que corresponde a cada grupo de categorías. */
export const CAMPO_DE_GRUPO = { edad: "edad", estilo: "estilo", mod: "modalidad" };
const GRUPO_DE_CAMPO = { edad: "edad", estilo: "estilo", modalidad: "mod" };

const normalizar = (texto) =>
  String(texto ?? "")
    .trim()
    .toLowerCase();

/**
 * Opciones para filtrar por un campo ("edad", "estilo" o "modalidad"): las categorías configuradas
 * y, por si acaso, cualquier otro valor que tenga alguna rutina.
 */
export function opcionesDeGrupo(categorias, rutinas, campo) {
  const grupo = categorias.find((g) => g.id === GRUPO_DE_CAMPO[campo]);
  const nombres = (grupo?.items || []).map((item) => item.name).filter((nombre) => nombre.trim());
  for (const rutina of rutinas) {
    const valor = rutina[campo];
    if (valor && !nombres.includes(valor)) nombres.push(valor);
  }
  return nombres;
}

/** ¿Ya existe otro ítem con ese nombre en el grupo? (sin distinguir mayúsculas ni espacios) */
export function nombreRepetido(grupo, nombre, idExcluido) {
  const buscado = normalizar(nombre);
  return grupo.items.some((item) => item.id !== idExcluido && normalizar(item.name) === buscado);
}

/** Rutinas que usan un ítem de categoría. */
export function rutinasQueUsan(rutinas, grupoId, nombre) {
  const campo = CAMPO_DE_GRUPO[grupoId];
  return rutinas.filter((rutina) => rutina[campo] === nombre);
}

/**
 * Renombra un ítem de categoría y actualiza las rutinas que lo usaban.
 * @returns {{ categorias: object[], rutinas: object[] }}
 */
export function renombrarCategoria(categorias, rutinas, grupoId, itemId, nuevoNombre) {
  const grupo = categorias.find((g) => g.id === grupoId);
  const anterior = grupo?.items.find((item) => item.id === itemId)?.name;
  const campo = CAMPO_DE_GRUPO[grupoId];
  return {
    categorias: categorias.map((g) =>
      g.id === grupoId
        ? { ...g, items: g.items.map((item) => (item.id === itemId ? { ...item, name: nuevoNombre } : item)) }
        : g,
    ),
    rutinas: rutinas.map((rutina) =>
      anterior !== undefined && rutina[campo] === anterior ? { ...rutina, [campo]: nuevoNombre } : rutina,
    ),
  };
}
