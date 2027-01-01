import floors from '../../bench/floors.json'
import type { Quad } from '../engine/geometry.ts'

export interface Sample {
  id: string
  name: string
  photo: string
  thumb: string
  mark: Quad
  author: string
  licence: string
  source: string
}

const photos = import.meta.glob<string>('../../bench/floors/{dresden,57,07,55,09,03}.jpg', { query: '?url', import: 'default', eager: true })
const thumbs = import.meta.glob<string>('./thumbs/*.jpg', { query: '?url', import: 'default', eager: true })

const ORDER = ['dresden', '57', '7', '55', '9', '3']

export const samples: Sample[] = ORDER.map((id) => {
  const f = floors.find((x) => x.id === id)!
  return {
    id, name: f.name, author: f.author, licence: f.licence, source: f.source,
    photo: photos[`../../bench/floors/${f.file}`], thumb: thumbs[`./thumbs/${f.file}`], mark: f.tile as Quad,
  }
})

/** Where to read each licence. */
export const licenceLinks: Record<string, string> = {
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
}
