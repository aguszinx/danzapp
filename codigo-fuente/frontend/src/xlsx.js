// Lectura y escritura mínima de planillas .xlsx, sin librerías (DanzApp funciona sin Internet).
// Un .xlsx es un ZIP con archivos XML. Para leer se usa DecompressionStream("deflate-raw"),
// disponible en los navegadores actuales y en Node 18+.

// ---------- ZIP ----------

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Arma un ZIP sin compresión. archivos: [{ nombre, datos: Uint8Array }] */
export function crearZip(archivos) {
  const codificador = new TextEncoder();
  const partes = [];
  const central = [];
  let desplazamiento = 0;
  for (const { nombre, datos } of archivos) {
    const nombreBytes = codificador.encode(nombre);
    const crc = crc32(datos);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nombreBytes.length, true);
    partes.push(new Uint8Array(local.buffer), nombreBytes, datos);
    const cabecera = new DataView(new ArrayBuffer(46));
    cabecera.setUint32(0, 0x02014b50, true);
    cabecera.setUint16(4, 20, true);
    cabecera.setUint16(6, 20, true);
    cabecera.setUint16(8, 0x0800, true);
    cabecera.setUint32(16, crc, true);
    cabecera.setUint32(20, datos.length, true);
    cabecera.setUint32(24, datos.length, true);
    cabecera.setUint16(28, nombreBytes.length, true);
    cabecera.setUint32(42, desplazamiento, true);
    central.push(new Uint8Array(cabecera.buffer), nombreBytes);
    desplazamiento += 30 + nombreBytes.length + datos.length;
  }
  const tamanoCentral = central.reduce((t, p) => t + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, tamanoCentral, true);
  fin.setUint32(16, desplazamiento, true);
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)];
  const salida = new Uint8Array(todo.reduce((t, p) => t + p.length, 0));
  let posicion = 0;
  for (const parte of todo) {
    salida.set(parte, posicion);
    posicion += parte.length;
  }
  return salida;
}

async function descomprimir(datos) {
  const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

/** Lee un ZIP. Devuelve { [nombre]: Uint8Array }. */
export async function leerZip(buffer) {
  const bytes = new Uint8Array(buffer);
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fin = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (vista.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw Error("El archivo no es una planilla .xlsx válida.");
  const cantidad = vista.getUint16(fin + 10, true);
  let posicion = vista.getUint32(fin + 16, true);
  const decodificador = new TextDecoder();
  const archivos = {};
  for (let n = 0; n < cantidad; n++) {
    if (vista.getUint32(posicion, true) !== 0x02014b50) throw Error("Planilla dañada.");
    const metodo = vista.getUint16(posicion + 10, true);
    const comprimido = vista.getUint32(posicion + 20, true);
    const largoNombre = vista.getUint16(posicion + 28, true);
    const largoExtra = vista.getUint16(posicion + 30, true);
    const largoComentario = vista.getUint16(posicion + 32, true);
    const local = vista.getUint32(posicion + 42, true);
    const nombre = decodificador.decode(bytes.subarray(posicion + 46, posicion + 46 + largoNombre));
    const inicio = local + 30 + vista.getUint16(local + 26, true) + vista.getUint16(local + 28, true);
    const datos = bytes.subarray(inicio, inicio + comprimido);
    if (metodo === 0) archivos[nombre] = datos;
    else if (metodo === 8) archivos[nombre] = await descomprimir(datos);
    posicion += 46 + largoNombre + largoExtra + largoComentario;
  }
  return archivos;
}

// ---------- XLSX ----------

const xml = (texto) =>
  String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const desescapar = (texto) =>
  texto
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** "A" → 0, "B" → 1, "AA" → 26 */
const columnaANumero = (letras) => [...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
const numeroAColumna = (n) =>
  (n < 26 ? "" : numeroAColumna(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));

/**
 * Crea un .xlsx con una o más hojas de texto. La primera fila de cada hoja va en negrita.
 * `listas` agrega celdas con lista desplegable que no aceptan otros valores; `protegida` bloquea
 * la edición de la hoja (sin contraseña, para que no se modifiquen las opciones por error).
 * @param {Array<{ nombre: string, filas: Array<Array<string|number>>, anchos?: number[], protegida?: boolean,
 *   listas?: Array<{ rango: string, origen: string, titulo: string, mensaje: string }> }>} hojas
 * @returns {Uint8Array}
 */
export function crearXlsx(hojas) {
  const texto = new TextEncoder();
  const hojaXml = ({ filas, anchos, listas = [], protegida = false }) => {
    const columnas = anchos?.length
      ? `<cols>${anchos.map((ancho, i) => `<col min="${i + 1}" max="${i + 1}" width="${ancho}" customWidth="1"/>`).join("")}</cols>`
      : "";
    const filasXml = filas
      .map(
        (fila, f) =>
          `<row r="${f + 1}">${fila
            .map((valor, c) => {
              const ref = `${numeroAColumna(c)}${f + 1}`;
              const estilo = f === 0 ? ' s="1"' : "";
              return typeof valor === "number"
                ? `<c r="${ref}"${estilo}><v>${valor}</v></c>`
                : `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${xml(valor)}</t></is></c>`;
            })
            .join("")}</row>`,
      )
      .join("");
    const proteccion = protegida ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : "";
    const validaciones = listas.length
      ? `<dataValidations count="${listas.length}">${listas
          .map(
            (lista) =>
              `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorStyle="stop" errorTitle="${xml(lista.titulo)}" error="${xml(lista.mensaje)}" promptTitle="${xml(lista.titulo)}" prompt="Elegí una opción de la lista" sqref="${lista.rango}"><formula1>${xml(lista.origen)}</formula1></dataValidation>`,
          )
          .join("")}</dataValidations>`
      : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${columnas}<sheetData>${filasXml}</sheetData>${proteccion}${validaciones}</worksheet>`;
  };
  const archivos = [
    {
      nombre: "[Content_Types].xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    },
    {
      nombre: "_rels/.rels",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nombre: "xl/workbook.xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((hoja, i) => `<sheet name="${xml(hoja.nombre.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    },
    {
      nombre: "xl/_rels/workbook.xml.rels",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      nombre: "xl/styles.xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    },
    ...hojas.map((hoja, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, contenido: hojaXml(hoja) })),
  ];
  return crearZip(archivos.map(({ nombre, contenido }) => ({ nombre, datos: texto.encode(contenido) })));
}

/**
 * Lee la primera hoja de un .xlsx y devuelve sus filas como texto.
 * @returns {Promise<string[][]>}
 */
export async function leerXlsx(buffer) {
  const archivos = await leerZip(buffer);
  const texto = (nombre) => (archivos[nombre] ? new TextDecoder().decode(archivos[nombre]) : "");
  // Primera hoja según el libro (puede no llamarse sheet1.xml).
  const libro = texto("xl/workbook.xml");
  const relaciones = texto("xl/_rels/workbook.xml.rels");
  const idPrimera = libro.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  let destino = idPrimera
    ? relaciones.match(new RegExp(`<Relationship\\b[^>]*Id="${idPrimera}"[^>]*Target="([^"]+)"`))?.[1] ||
      relaciones.match(new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${idPrimera}"`))?.[1]
    : null;
  destino = destino
    ? destino.startsWith("/")
      ? destino.slice(1)
      : "xl/" + destino
    : "xl/worksheets/sheet1.xml";
  const hoja = texto(destino);
  if (!hoja) throw Error("La planilla no tiene hojas.");
  const compartidos = [...texto("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => desescapar(t[1])).join(""),
  );
  const filas = [];
  for (const fila of hoja.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const celdas = [];
    for (const celda of (fila[1] || "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const atributos = celda[1];
      const ref = atributos.match(/\br="([A-Z]+)\d+"/)?.[1];
      const tipo = atributos.match(/\bt="([^"]+)"/)?.[1];
      const contenido = celda[2] || "";
      let valor = "";
      if (tipo === "inlineStr")
        valor = [...contenido.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => desescapar(t[1])).join("");
      else {
        const v = contenido.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
        valor = tipo === "s" ? (compartidos[Number(v)] ?? "") : desescapar(v);
      }
      const indice = ref ? columnaANumero(ref) : celdas.length;
      celdas[indice] = valor;
    }
    filas.push(Array.from(celdas, (valor) => valor ?? ""));
  }
  return filas;
}

/** Lee un CSV (separado por ";" o ","), por si la planilla se guardó así. */
export function leerCsv(texto) {
  const limpio = texto.replace(/^\uFEFF/, "");
  const primera = limpio.split(/\r?\n/)[0] || "";
  const separador = (primera.match(/;/g) || []).length >= (primera.match(/,/g) || []).length ? ";" : ",";
  const filas = [];
  let fila = [];
  let campo = "";
  let comillas = false;
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    if (comillas) {
      if (c === '"' && limpio[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === separador) {
      fila.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && limpio[i + 1] === "\n") i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else campo += c;
  }
  if (campo || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
}
