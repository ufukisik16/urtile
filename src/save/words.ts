/** What the saved files say about themselves. They travel without the page, so they carry the credit and any doubt. */

export interface Origin {
  /** The photo's author, licence and addresses, for a sample. Nothing is known about a person's own photo. */
  photo?: { author: string; licence: string; source: string; terms: string }
  /** The corners may not fit one tile. */
  doubt: boolean
}

/** Licences marked SA ask that changed versions stay under the same licence. */
export const sharesAlike = (licence: string): boolean => /-SA\b/.test(licence)

const DOUBT = 'Uncertain result: the marked corners may not fit one tile.'
const bare = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** One or more sentences for the print, and for the file details of the tile. */
export function about({ photo, doubt }: Origin): string {
  return [
    doubt ? DOUBT : '',
    photo ? `Photo: ${photo.author}, ${photo.licence} (${bare(photo.terms)}).` : 'Rebuilt from a photo of the floor.',
    photo ? (sharesAlike(photo.licence) ? 'This tile was rebuilt from it and is under the same licence.' : 'This tile was rebuilt from it.') : '',
    photo ? `Source: ${bare(photo.source)}` : '',
  ].filter(Boolean).join(' ')
}

/** Two short lines under the picture to share. */
export function caption({ photo, doubt }: Origin): [string, string] {
  const second = doubt ? DOUBT : 'The right half shows the tile rebuilt from all the others.'
  return photo ? [`Photo: ${photo.author}, Wikimedia Commons, ${photo.licence}, ${bare(photo.terms)}`, `Changed. ${second}`] : ['The same floor, before and after.', second]
}
