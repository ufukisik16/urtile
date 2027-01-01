/** One PDF page with the tile at its real size, marks for cutting, and a line to check the print with. */

import { join, pack } from './pixels.ts'
import type { Image } from './pixels.ts'

/** Points in a centimetre. PDF measures in points, 72 to an inch. */
const CM = 72 / 2.54
/** White space round the tile, in centimetres. Below the tile there is room for the text. */
export const MARGIN = 1, FOOT = 3.6
/** A page needs this width, in centimetres, so that the check line and the text fit. */
const NARROW = 14
const SMALL = 6.5, LINE = 8

/** The page round a tile, in centimetres. */
export const pageSize = (width: number, height: number): [number, number] => [Math.max(NARROW, width + 2 * MARGIN), height + MARGIN + FOOT]

const n = (v: number) => v.toFixed(3)

/** PDF's plain fonts know the Western European letters. Anything else becomes a question mark. */
function letters(s: string): string {
  return [...s].map((c) => {
    const at = c.codePointAt(0)!
    if ('()\\'.includes(c)) return '\\' + c
    if (c === '×') return '\\327'
    return at < 127 && at > 31 ? c : at > 159 && at < 256 ? '\\' + at.toString(8) : '?'
  }).join('')
}

/** Break a text into lines that fit. Helvetica letters are about half as wide as they are high. */
function wrap(s: string, points: number): string[] {
  const most = Math.floor(points / (SMALL * 0.53)), lines = ['']
  // An address can be longer than a line, and is cut where the line ends.
  for (const word of s.split(' ').flatMap((w) => w.match(new RegExp(`.{1,${most}}`, 'g')) ?? [])) {
    const last = lines[lines.length - 1]
    if (last && last.length + word.length + 1 > most) lines.push(word)
    else lines[lines.length - 1] = last ? `${last} ${word}` : word
  }
  return lines
}

export interface Print {
  image: Image
  /** Real size of the tile, in centimetres. */
  width: number
  height: number
  title: string
  /** Printed small under the tile. */
  notes: string[]
}

export async function pdf({ image, width, height, title, notes }: Print): Promise<Uint8Array<ArrayBuffer>> {
  const [pageW, pageH] = pageSize(width, height).map((v) => v * CM), w = width * CM, h = height * CM
  const left = (pageW - w) / 2, low = FOOT * CM, right = left + w, high = low + h, near = 0.2 * CM, far = 0.8 * CM
  const marks = [left, right].flatMap((x) => [[x, low - near, x, low - far], [x, high + near, x, high + far]])
    .concat([low, high].flatMap((y) => [[left - near, y, left - far, y], [right + near, y, right + far, y]]))
  // The check line stands at the left, the text beside it.
  const ruler = CM, foot = 2.2 * CM, beside = ruler + 5 * CM + 12
  const lines = notes.flatMap((t) => wrap(t, pageW - beside - 0.4 * CM))
  const strokes = [...marks, [ruler, foot, ruler + 5 * CM, foot], [ruler, foot - 4, ruler, foot + 4], [ruler + 5 * CM, foot - 4, ruler + 5 * CM, foot + 4]]
  const write = (s: string, x: number, y: number) => `BT /F ${SMALL} Tf ${n(x)} ${n(y)} Td (${letters(s)}) Tj ET`
  const page = [
    `q ${n(w)} 0 0 ${n(h)} ${n(left)} ${n(low)} cm /Tile Do Q`,
    '0.4 w', ...strokes.map(([a, b, c, d]) => `${n(a)} ${n(b)} m ${n(c)} ${n(d)} l S`),
    write('This line is 5 cm long in a correct print.', ruler, foot - 13),
    ...lines.map((s, i) => write(s, beside, foot + LINE - i * LINE)),
  ].join('\n')

  const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0)), data = await pack(image)
  const objects = [
    // Asks the print window not to shrink the page.
    [bytes('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>')],
    [bytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')],
    [bytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(pageW)} ${n(pageH)}] /TrimBox [${n(left)} ${n(low)} ${n(right)} ${n(high)}] /Contents 4 0 R /Resources << /XObject << /Tile 5 0 R >> /Font << /F 6 0 R >> >> >>`)],
    [bytes(`<< /Length ${page.length} >>\nstream\n${page}\nendstream`)],
    [bytes(`<< /Type /XObject /Subtype /Image /Width ${image.w} /Height ${image.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${image.w} >> /Length ${data.length} >>\nstream\n`), data, bytes('\nendstream')],
    [bytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')],
    [bytes(`<< /Title (${letters(title)}) /Creator (Urtile) >>`)],
  ]
  const parts: Uint8Array[] = [bytes('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')], starts: number[] = []
  let at = parts[0].length
  objects.forEach((o, i) => {
    starts.push(at)
    for (const p of [bytes(`${i + 1} 0 obj\n`), ...o, bytes('\nendobj\n')]) { parts.push(p); at += p.length }
  })
  const table = starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')
  parts.push(bytes(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${at}\n%%EOF\n`))
  return join(parts)
}
