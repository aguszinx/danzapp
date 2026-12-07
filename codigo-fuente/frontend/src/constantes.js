// Valores iniciales de una competencia nueva y utilidades simples.

/** Identificador corto aleatorio (rutinas, jueces, ítems de categoría). */
export const generarId = () => Math.random().toString(36).slice(2, 8);

/** Grupos de categorías: edad, estilo y modalidad. */
export const CATEGORIAS_INICIALES = [
  {
    id: "edad",
    label: "Edad",
    enabled: true,
    items: [
      {
        id: "inf",
        name: "Infantil",
        color: "#e9b84f",
      },
      {
        id: "juv",
        name: "Juvenil",
        color: "#f7d67f",
      },
      {
        id: "adu",
        name: "Adulto",
        color: "#a87b23",
      },
    ],
  },
  {
    id: "estilo",
    label: "Estilo",
    enabled: true,
    items: [
      {
        id: "urb",
        name: "Urbano",
        color: "#e9b84f",
      },
      {
        id: "con",
        name: "Contemporáneo",
        color: "#a99c7e",
      },
      {
        id: "cla",
        name: "Clásico",
        color: "#cbbf9f",
      },
      {
        id: "fol",
        name: "Folklore",
        color: "#f7d67f",
      },
    ],
  },
  {
    id: "mod",
    label: "Modalidad",
    enabled: true,
    items: [
      {
        id: "sol",
        name: "Solo",
        color: "#a87b23",
      },
      {
        id: "duo",
        name: "Dúo",
        color: "#e9b84f",
      },
      {
        id: "gru",
        name: "Grupo",
        color: "#a99c7e",
      },
    ],
  },
];

/** Criterios de puntuación con su rango y peso en porcentaje (suman 100). */
export const CRITERIOS_INICIALES = [
  {
    id: "tec",
    name: "Técnica",
    min: 1,
    max: 10,
    weight: 33.34,
    decimals: true,
  },
  {
    id: "perf",
    name: "Performance",
    min: 1,
    max: 10,
    weight: 25,
    decimals: true,
  },
  {
    id: "core",
    name: "Coreografía",
    min: 1,
    max: 10,
    weight: 25,
    decimals: true,
  },
  {
    id: "pres",
    name: "Presentación",
    min: 1,
    max: 10,
    weight: 16.66,
    decimals: false,
  },
];

/** Cantidad máxima de jueces activos por evento (acordado: de 1 a 11). */
export const MAX_JUECES = 11;

export const JUECES_INICIALES = [];
export const RUTINAS_INICIALES = [];

export function puntajesIniciales() {
  return {};
}

/** Datos del evento al abrir la app por primera vez (el servidor los reemplaza al cargar). */
export const EVENTO_INICIAL = {
  name: "Mendoza Salsa Fest",
  subtitle: "MENDOZA • ARGENTINA • 2026",
  titleFirst: "Mendoza",
  titleSecond: "Salsa Fest",
  fontFirst: "Fraunces",
  fontSecond: "Fraunces",
  venue: "Teatro Independencia — Mendoza",
  date: "2026-11-14",
  logoUrl: "",
};

/** Formulario vacío para cargar una rutina. */
export const FORM_RUTINA_VACIO = {
  competitor: "",
  choreo: "",
  academy: "",
  edad: "Juvenil",
  estilo: "Urbano",
  modalidad: "Grupo",
};

/** Qué datos mostrar en la proyección (total, desglose, puesto, jueces). */
export const MOSTRAR_TODO = { total: true, breakdown: true, position: true, judges: true };

/** Dos rutinas son duplicadas si tienen el mismo competidor y la misma coreografía (sin importar mayúsculas). */
export const claveDuplicado = (competidor, coreografia) =>
  `${competidor.trim().toLowerCase()}|${coreografia.trim().toLowerCase()}`;

/** Iniciales para el recuadro del logo cuando no hay imagen: "Mendoza Salsa Fest" → "MS". */
export function inicialesEvento(evento) {
  const nombre = [evento.titleFirst, evento.titleSecond].filter(Boolean).join(" ") || evento.name || "";
  const iniciales = nombre
    .split(/\s+/)
    .filter((palabra) => /^[\p{L}\p{N}]/u.test(palabra) && !/^(de|del|la|las|el|los|y)$/i.test(palabra))
    .slice(0, 2)
    .map((palabra) => [...palabra][0].toUpperCase())
    .join("");
  return iniciales || "DZ";
}
