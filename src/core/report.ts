import { csv } from './internal/read/table.ts';
import type {
  CheckResult,
  Finding,
  Language,
  NotCheckedCode,
  Problem,
  ProblemCode,
  ReasonCode,
  RepairCode,
  Severity,
} from './types.ts';

type Pair = [string, string];
const problems: Record<ProblemCode, Pair> = {
  'encoding-guessed': ['Read as Windows-1252. Check the accents.', 'Se usó Windows-1252. Revisa las tildes.'],
  width: [
    'Unequal column counts. Review the separators.',
    'Hay filas de distinto ancho. Revisa los separadores.',
  ],
  'second-header': ['A second heading was skipped.', 'Se omitió un segundo encabezado.'],
  position: [
    'Missing or invalid position. Check the units and range.',
    'Falta la posición o es incorrecta. Revisa las unidades y los límites.',
  ],
  'uncertainty-unread': [
    'Could not read the uncertainty, so these rows count as having none. Write metres as a number, such as 30.',
    'No se pudo leer la incertidumbre y estas filas cuentan como si no la tuvieran. Escribe los metros como número, por ejemplo 30.',
  ],
  comma: [
    'Does the mark in a number such as 15,500 separate thousands or decimals? Choose one.',
    '¿El signo de un número como 15,500 separa miles o decimales? Elige una opción.',
  ],
  swapped: [
    'Latitude and longitude seem reversed. Exchange the columns and reopen.',
    'Parece que la latitud y la longitud están invertidas. Intercambia las columnas y vuelve a abrir.',
  ],
  'date-contradiction': [
    'Dates disagree. The event date took precedence.',
    'Las fechas no coinciden. Se usó la del evento.',
  ],
  'date-order': ['Choose day or month first.', 'Elige si va primero el día o el mes.'],
  'mixed-order': [
    'Date orders conflict. Use year-month-day throughout.',
    'Hay fechas en distinto orden. Usa año-mes-día en todas las filas.',
  ],
  clock: ['Compared local times as written.', 'Se compararon horas locales tal como aparecen.'],
  empty: ['Include a header and at least one record.', 'Incluye un encabezado y al menos un registro.'],
  format: [
    'Use a table or JPEG. In Excel choose Save as, CSV UTF-8.',
    'Usa una tabla o JPEG. En Excel elige Guardar como, CSV UTF-8.',
  ],
  package: [
    'Check the package manifest and its local tables.',
    'Revisa el descriptor del paquete y sus tablas locales.',
  ],
  size: [
    'Split by year. Limit 200,000 rows, 300 MB text or 5,000 photos. Check ZIP expansion.',
    'Divide por año. Máximo de 200 000 filas, 300 MB de texto o 5000 fotos. Revisa el tamaño del ZIP.',
  ],
  one: ['One dataset at a time.', 'Elige un solo conjunto de datos.'],
  original: [
    'This does not look like the original of this file. At least ten IDs must match, and the places must agree with the blur.',
    'No parece el original de este archivo. Deben coincidir al menos diez identificadores, y los lugares deben concordar con el difuminado.',
  ],
  selection: [
    'Choose a species in the file or mark all rows.',
    'Elige una especie del archivo o marca todas las filas.',
  ],
  jpeg: [
    'Cannot read a photograph. Remove it and inspect it separately.',
    'No se puede leer una foto. Retírala y revísala por separado.',
  ],
  option: [
    'Check the options and choose a new output folder.',
    'Revisa las opciones y elige una carpeta nueva.',
  ],
  date: [
    'Could not read a date or time, so nothing was compared by it. Write 2026-03-14 and 04:12.',
    'No se pudo leer una fecha u hora y no se comparó nada con ella. Escribe 2026-03-14 y 04:12.',
  ],
  path: ['Use local files with simple names.', 'Usa archivos locales con nombres sencillos.'],
  repair: [
    'Links remain after ten passes. Withhold the rows for review.',
    'Quedan vínculos tras diez pasadas. Retira las filas para revisarlas.',
  ],
};
const reasons: Record<ReasonCode, Pair> = {
  written: [
    'A field or file name contains a position.',
    'Un campo o nombre de archivo contiene una posición.',
  ],
  words: [
    'A three-word address may identify the place.',
    'Una dirección de tres palabras puede identificar el lugar.',
  ],
  equal: ['Other rows with this value show a place.', 'Otras filas con este valor muestran un lugar.'],
  mention: [
    'This text names a station or place that other rows show.',
    'Este texto nombra una estación o un lugar que otras filas muestran.',
  ],
  order: ['Nearby serial numbers connect records.', 'Los números consecutivos vinculan registros.'],
  'row-order': [
    'Rows on either side show where the team worked.',
    'Las filas contiguas muestran dónde trabajó el equipo.',
  ],
  gap: [
    'A gap in the sequence can reveal an omission.',
    'Un salto en la secuencia puede revelar una omisión.',
  ],
  time: [
    'A nearby observation in time shows a place.',
    'Una observación cercana en el tiempo muestra un lugar.',
  ],
  period: [
    'Other observations in this period show a place.',
    'Otras observaciones del período muestran un lugar.',
  ],
  repeat: [
    'Different blurs of the same place can be combined.',
    'Se pueden combinar varios difuminados distintos del mismo lugar.',
  ],
  precision: [
    'The coordinate is finer than the chosen blur.',
    'La coordenada es más precisa que el nivel elegido.',
  ],
  unblurred: [
    'This row is as precise as the rows you left open. It does not look blurred.',
    'Esta fila es tan precisa como las que dejaste abiertas. No parece difuminada.',
  ],
  uncertainty: [
    'The uncertainty is smaller than half the grid diagonal.',
    'La incertidumbre es menor que media diagonal de la celda.',
  ],
  surroundings: [
    'Other records cluster in a small area.',
    'Otros registros se concentran en un área pequeña.',
  ],
  photo: ['The photograph or its name contains a position.', 'La foto o su nombre contiene una posición.'],
  unmatched: [
    'A photo with a position has no matching sensitive row.',
    'Una foto con posición no tiene fila sensible asociada.',
  ],
  offset: [
    'Distance and direction narrow the search. Place size is excluded.',
    'La distancia y el rumbo acotan la búsqueda. Se excluye el tamaño del lugar.',
  ],
  height: [
    'Exact height may help. We have no terrain model.',
    'La altura exacta puede ayudar. No hay modelo del terreno.',
  ],
  place: [
    'Some locality names occur on hidden rows alone.',
    'Algunas localidades aparecen solo en filas ocultas.',
  ],
  older: [
    'Already public. Ask the portal to withdraw the older copy.',
    'Ya es público. Pide al portal que retire la copia anterior.',
  ],
  deployment: ['The camera deployment gives away the place.', 'La ubicación de la cámara revela el lugar.'],
  overlap: ['Different versions may narrow the search.', 'Dos versiones pueden acotar la búsqueda.'],
};
const missing: Record<NotCheckedCode, Pair> = {
  dates: ['dates we could not read', 'fechas que no pudimos leer'],
  few: [
    'selected rows whose date or number has too few open rows to test',
    'filas elegidas cuya fecha o número tiene muy pocas filas abiertas para probar',
  ],
  terrain: ['terrain and reserve boundaries', 'terreno y límites de reservas'],
  outside: ['outside knowledge', 'información externa'],
  pixels: ['signs and text in pictures', 'señales y texto en fotos'],
  missing: ['missing photographs', 'fotos ausentes'],
  unreadable: ['unreadable pictures', 'fotos ilegibles'],
  unsupported: ['other media', 'otros medios'],
  'private-distance': ['private-original distances withheld', 'distancias al original privado omitidas'],
  'unmatched-original': ['unmatched originals', 'originales sin pareja'],
  'no-photo': ['no photographs supplied', 'sin fotos'],
  'no-open': ['no other row shows a place', 'ninguna otra fila muestra un lugar'],
  'no-older': ['no previous file', 'sin copia anterior'],
  'no-table': ['no selected rows to test', 'sin filas seleccionadas para revisar'],
  'no-match': ['rows with no match in the older copy', 'filas sin pareja en la copia anterior'],
  'no-position': ['rows without usable positions', 'filas sin ubicaciones válidas'],
};
const repairs: Record<RepairCode, Pair> = {
  redact: ['Remove position', 'Quitar posición'],
  cut: ['Withhold field', 'Ocultar campo'],
  name: ['Remove the place name', 'Quitar el nombre del lugar'],
  move: ['Move rows', 'Mover filas'],
  reduce: ['Reduce date precision', 'Reducir precisión de fecha'],
  reuse: ['Use one blur', 'Usar un solo difuminado'],
  grid: ['Review grid size', 'Revisar cuadrícula'],
  strip: ['Remove metadata', 'Quitar metadatos'],
  round: ['Round height', 'Redondear altura'],
  withdraw: ['Request withdrawal', 'Solicitar retirada'],
  review: ['Review manually', 'Revisar a mano'],
};
const severities: Record<Severity, Pair> = {
  leak: ['Leak', 'Fuga'],
  narrows: ['Narrows', 'Acota'],
  look: ['Review', 'Revisar'],
};
/** Clues that are no column of the survey. A reader must never take these codes for headings. */
const elsewhere: Record<string, Pair> = {
  'row-order': ['the order of the rows', 'el orden de las filas'],
  'attached-file': ['a file beside the survey', 'un archivo que acompaña al muestreo'],
  'extension-table': ['an extension table', 'una tabla de extensión'],
};
const word = (pair: Pair, l: Language) => pair[l === 'es' ? 1 : 0];
export const severityText = (f: Finding, l: Language) => word(severities[f.severity], l);
const clue = (names: readonly string[], l: Language) =>
  names
    .map((n) => {
      const pair = elsewhere[n];
      return pair ? word(pair, l) : l === 'es' ? n.replace(/^column (\d+)$/, 'columna $1') : n;
    })
    .join(', ');
/** Where a finding was seen, in words that can open a line. Headings are left as typed. */
export function columnText(f: Finding, l: Language) {
  const text = clue(f.columns, l);
  return elsewhere[f.columns[0] ?? ''] ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
export const repairText = (f: Finding, l: Language) => word(repairs[f.repair ?? 'review'], l);
export const explainProblem = (p: Problem, l: Language) =>
  [
    word(problems[p.code], l),
    p.column ? (l === 'es' ? `Columna: ${p.column}.` : `Column: ${p.column}.`) : '',
    p.rows?.length
      ? (l === 'es' ? 'Fila' : 'Row') +
        (p.rows.length > 1 ? 's ' : ' ') +
        p.rows.slice(0, 20).join(', ') +
        (p.rows.length > 20
          ? l === 'es'
            ? ` y ${p.rows.length - 20} más.`
            : ` and ${p.rows.length - 20} more.`
          : '.')
      : '',
  ]
    .filter(Boolean)
    .join(' ');
export const reasonText = (f: Finding, l: Language) => word(reasons[f.reason], l);
export const explainFinding = (f: Finding, l: Language) =>
  [f.row ? (l === 'es' ? 'Fila ' : 'Row ') + f.row : '', columnText(f, l), reasonText(f, l), repairText(f, l)]
    .filter(Boolean)
    .join(' · ');
export const limitations = (r: CheckResult, l: Language) =>
  (l === 'es' ? 'No se revisó — ' : 'Not checked — ') +
  r.notChecked.map((x) => word(missing[x.code], l) + (x.count ? ` (${x.count})` : '')).join(', ') +
  '.';
export function formatDistance(m: number, l: Language) {
  if (!Number.isFinite(m) || m < 0) return '—';
  if (m < 1) return l === 'es' ? 'menos de 1 m' : 'under 1 m';
  const n =
    m >= 10000
      ? String(Math.round(m / 1000))
      : m >= 1000
        ? (m / 1000).toFixed(1)
        : String(Number(m.toPrecision(2)));
  return (l === 'es' ? n.replace('.', ',') : n) + (m >= 1000 ? ' km' : ' m');
}
/** What an older copy still tells everybody. Null when it was not found to tell anything. */
export function olderText(rows: number | null, l: Language) {
  if (rows === null) return '';
  if (!rows)
    return l === 'es'
      ? 'La copia ya publicada revela un lugar en sus archivos o encabezados.'
      : 'The older published copy gives away a place in its files or headings.';
  if (l === 'es')
    return `La copia ya publicada sigue revelando ${rows} ${rows === 1 ? 'fila elegida' : 'filas elegidas'}.`;
  return `The older published copy still gives away ${rows} selected ${rows === 1 ? 'row' : 'rows'}.`;
}
export function outcome(r: CheckResult, l: Language) {
  const n = r.detectors.filter((x) => x.ran).length;
  if (r.outcome === 'withheld')
    return l === 'es'
      ? 'Se omitieron los registros seleccionados. No quedan registros seleccionados para comprobar.'
      : 'Selected records were omitted. None remain to recheck.';
  if (r.outcome === 'inconclusive' || (!n && r.outcome !== 'leaks-found'))
    return l === 'es'
      ? 'No hay datos suficientes para concluir. Revisa las columnas, las fotos y los avisos.'
      : 'Cannot tell from these files. Review the columns, photos and warnings.';
  if (r.outcome === 'leaks-found') {
    const older = olderText(r.alreadyPublicRows, l),
      own = r.findings.filter((x) => x.severity !== 'look' && !x.alreadyPublic),
      rows = new Set(own.flatMap((x) => (x.row ? [x.row] : []))).size;
    if (!own.length)
      return `${older} ${l === 'es' ? 'Ninguna corrección de este archivo lo cambia.' : 'No repair of this file changes that.'}`;
    const here = rows
      ? l === 'es'
        ? `Fugas en ${rows} de ${r.sensitiveRows} filas o en archivos asociados.`
        : `Leaks in ${rows} of ${r.sensitiveRows} rows or associated files.`
      : l === 'es'
        ? 'Se encontraron fugas en archivos o encabezados.'
        : 'Leaks found in files or headings.';
    return [here, older].filter(Boolean).join(' ');
  }
  return l === 'es'
    ? `Estas ${n} revisiones no encontraron ninguna fuga más fina que una cuadrícula de ${degrees(r.level, l)}.${pointer(r, l)}`
    : `These ${n} checks found no leak finer than a ${degrees(r.level, l)} grid.${pointer(r, l)}`;
}
export const degrees = (level: number, l: Language) =>
  `${l === 'es' ? String(level).replace('.', ',') : level}°`;
// A clean result over a column that finds every other row deserves a warning.
const pointer = (r: CheckResult, l: Language) =>
  r.selfTest?.samePlace && !r.selfTest.columns.includes('row-order')
    ? l === 'es'
      ? ` En este archivo, ${clue(r.selfTest.columns, l)} lleva directamente a otras filas. Revisa qué valor tienen ahí las filas elegidas.`
      : ` In this file, ${clue(r.selfTest.columns, l)} leads straight to other rows. Look at what the selected rows hold there.`
    : '';
/** What happened when the tool played the thief on the rows that were never hidden. */
export function selfTestText(r: CheckResult, l: Language) {
  const x = r.selfTest;
  if (!x)
    return l === 'es'
      ? 'Ninguna pista de las filas elegidas se pudo probar con suficientes filas abiertas.'
      : 'No clue in the selected rows could be tried on enough open rows.';
  const same = x.nineInTen <= (r.openUncertainty ?? 1),
    by = clue(x.columns, l);
  if (l === 'es')
    return `Ocultamos ${x.tested} de tus filas abiertas, una por una, e intentamos encontrarlas con ${by}. ${
      x.samePlace
        ? 'La mitad apareció en la misma posición registrada'
        : `La mitad apareció a menos de ${formatDistance(x.half, l)}`
    }${same ? ', y nueve de cada diez también.' : `; nueve de cada diez, a menos de ${formatDistance(x.nineInTen, l)}.`}`;
  return `We hid ${x.tested} of your open rows one at a time and tried to find each again through ${by}. ${
    x.samePlace
      ? 'Half came back at the same recorded position'
      : `Half were found within ${formatDistance(x.half, l)}`
  }${same ? ', and so did nine in ten.' : `, nine in ten within ${formatDistance(x.nineInTen, l)}.`}`;
}
/** Why a table of leaks shows no metres. */
export const distanceNote = (r: CheckResult, l: Language) =>
  l === 'es'
    ? `No damos una distancia para estas filas, porque una cifra exacta permitiría editar el archivo e ir acercándose. Cada fuga sitúa el registro con más precisión que el difuminado que publicaste.${
        r.openUncertainty ? ` Tus filas abiertas declaran ${formatDistance(r.openUncertainty, l)}.` : ''
      }`
    : `We give no distance for these rows, because an exact figure would let somebody edit the file and home in. Each leak places the record more finely than the blur you published.${
        r.openUncertainty ? ` Your open rows state ${formatDistance(r.openUncertainty, l)}.` : ''
      }`;
export const unreadForms = (l: Language) =>
  l === 'es'
    ? 'En los textos leemos grados decimales, grados con minutos y segundos, UTM y metros planos, MGRS, plus codes y enlaces de mapas. No leemos metros con separador de miles, formas seguidas como 0436N07404W, geohash sin esa palabra ni lugares descritos con palabras.'
    : 'In text we read decimal degrees, degrees with minutes and seconds, UTM and plain metres, MGRS, plus codes and map links. We do not read metres with a thousands mark, run-together forms such as 0436N07404W, a geohash without that word, or a place described in words.';
export const scope = (r: CheckResult, l: Language) =>
  l === 'es'
    ? `Filas elegidas: ${r.sensitiveRows}. Filas abiertas con posición: ${r.openRows}. Cuadrícula: ${degrees(r.level, l)}.`
    : `Selected rows: ${r.sensitiveRows}. Open rows with a position: ${r.openRows}. Grid: ${degrees(r.level, l)}.`;
export function writeReport(
  r: CheckResult,
  o: { format: 'json' | 'csv' | 'text'; language: Language; date?: string },
) {
  const l = o.language;
  if (o.format === 'json') return JSON.stringify(r, null, 2);
  if (o.format === 'csv')
    return csv([
      [
        'row',
        'columns',
        'severity',
        'within_m',
        'usually_m',
        'finer_than_blur',
        'reason',
        'repair',
        'limits',
        'version',
      ],
      ...(r.findings.length
        ? r.findings.map((x) => [
            String(x.row ?? ''),
            columnText(x, l),
            severityText(x, l),
            String(x.within ?? ''),
            String(x.usuallyWithin ?? ''),
            x.finerThanBlur ? (l === 'es' ? 'sí' : 'yes') : '',
            reasonText(x, l),
            repairText(x, l),
            limitations(r, l),
            r.toolVersion,
          ])
        : [['', '', '', '', '', '', outcome(r, l), '', limitations(r, l), r.toolVersion]]),
    ]);
  return [
    [`Still Hidden ${r.toolVersion}`, o.date].filter(Boolean).join(' · '),
    scope(r, l),
    outcome(r, l),
    ...(r.sensitiveRows ? [selfTestText(r, l)] : []),
    ...(r.closest === null && r.findings.some((x) => x.finerThanBlur) ? [distanceNote(r, l)] : []),
    limitations(r, l),
    unreadForms(l),
    ...r.findings.map((x) =>
      [severityText(x, l), x.within === null ? '—' : formatDistance(x.within, l), explainFinding(x, l)].join(
        ' · ',
      ),
    ),
  ].join('\n');
}
