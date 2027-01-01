import '@fontsource-variable/bricolage-grotesque/wdth.css'
import './style.css'
import EngineWorker from '../worker/engine.worker.ts?worker&inline'
import { convex } from '../engine/geometry.ts'
import type { Point, Quad } from '../engine/geometry.ts'
import type { Wear } from '../engine/wear.ts'
import type { FromWorker, Picture, Piece, ToWorker } from '../worker/messages.ts'
import { cut, Haul } from './cut.ts'
import { Proof, wearColour, wearWords } from './evidence.ts'
import { drawPattern } from './pattern.ts'
import { openFile, openLink, PhotoError, pixels } from './photo.ts'
import type { Floor } from './photo.ts'
import { licenceLinks, samples } from './samples.ts'
import type { Sample } from './samples.ts'
import { Saving } from './save.ts'
import { Stage } from './stage.ts'
import type { Scene } from './stage.ts'

type State = 'loading' | 'ready' | 'place' | 'adjust' | 'run' | 'done' | 'sorry'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const app = $('app'), stage = new Stage($('stage')), live = $('live')
const go = $<HTMLButtonElement>('go'), which = $<HTMLInputElement>('which'), wipe = $<HTMLInputElement>('wipe'), bar = $<HTMLProgressElement>('bar')
const haul = new Haul($<HTMLCanvasElement>('haul'))
const hint = $('hint'), firstHint = hint.textContent!

let floor: Floor | null = null
let chosen: Sample | undefined
let worker: Worker | null = null
let count = 0
/** A doubtful result, kept back until the person asks for it. */
let waiting: Extract<FromWorker, { type: 'done' }> | null = null
let result: { tile: HTMLCanvasElement; pieces: Piece[]; used: number[]; wear: Wear } | null = null
/** Goes up with every photo asked for, so a slow one cannot replace a newer one. */
let asked = 0

/** Where the keyboard goes when the button that was pressed disappears. */
const NEXT: Record<State, string> = { loading: 'go', ready: 'go', place: 'square', adjust: 'go', run: 'stop', done: 'wipe', sorry: 'retry' }

const now = () => app.dataset.state as State

function enter(state: State) {
  app.dataset.state = state
  $('back').hidden = !trail.length
  $('back-to').textContent = trail.at(-1)?.state === 'done' ? 'Back to the result' : 'Back'
  const held = document.activeElement
  document.querySelectorAll<HTMLElement>('[data-when]').forEach((el) => { el.hidden = !el.dataset.when!.split(' ').includes(state) })
  // On a phone the photo may have been scrolled away. From here on it is where things happen.
  // Not a smooth scroll: buttons that come and go would cut it short. And a moment later, when they have.
  if (state !== 'loading') requestAnimationFrame(() => { if ($('stage').getBoundingClientRect().top < 0) $('stage').scrollIntoView() })
  stage.setMode(({ loading: 'look', ready: 'look', place: 'place', adjust: 'adjust', run: 'watch', done: 'compare', sorry: 'adjust' } as const)[state])
  if (state === 'done') scene()
  if (held?.closest('[hidden]')) $(state === 'done' && tab !== 'tile' ? `tab-${tab}` : NEXT[state]).focus({ preventScroll: true })
  follow()
}

/** Say that something did not work, and leave everything else as it is. */
function notice(text = '') {
  $('notice').textContent = text
  $('notice').hidden = !text
}

function halt() {
  worker?.terminate()
  worker = null
  result = null
  waiting = null
}

// ---- Going back

/** A screen to go back to: the start with a photo and a mark, or a result. */
interface Place {
  state: 'ready' | 'done'
  floor: Floor | null
  chosen?: Sample
  scene: Scene
}
/** The screens behind this one. Never more than two: the start, and a result while a new tile is being marked. */
let trail: Place[] = []
/** True while the browser is on its way to another entry of its history. */
let moving = false

const here = (state: Place['state']): Place => ({ state, floor, chosen, scene: stage.keep() })

/** Before marking starts. Only the start and a result are worth coming back to. */
function leave() {
  const state = now()
  if (state === 'ready' || state === 'done') trail.push(here(state))
  else if (state === 'run' || state === 'sorry') halt()
}

/** Go back until `left` screens are behind this one. */
function back(left = trail.length - 1) {
  const to = trail[left]
  if (!to) return
  trail.length = left
  // A photo that is still being opened must not take over the screen that was asked for.
  asked++
  notice()
  floor = to.floor
  chosen = to.chosen
  label()
  stage.bringBack(to.scene)
  if (to.state === 'done' && result) enter('done')
  else { halt(); stage.clear(); rest() }
  live.textContent = now() === 'done' ? 'Back at the result.' : 'Back at the start. The photo and corners are still here.'
}

/** Keep one entry in the browser's history for every screen behind this one, so that its own back button works too. */
function follow() {
  if (moving) return
  const depth = history.state?.depth ?? 0
  if (trail.length > depth) { history.pushState({ depth: depth + 1 }, ''); follow() }
  else if (trail.length < depth) { moving = true; history.go(trail.length - depth) }
}

history.replaceState({ depth: 0 }, '')
addEventListener('popstate', () => {
  if (moving) moving = false
  else if ((history.state?.depth ?? 0) < trail.length) return back(history.state?.depth ?? 0)
  // Going forward is not possible, because that screen is gone. This returns to where the page is.
  follow()
})
$('back').addEventListener('click', () => back())

// ---- Choosing a floor

const link = (text: string, href: string) => { const a = document.createElement('a'); a.href = href; a.textContent = text; return a }
const source = (s: Sample) => [link(s.author, s.source), ', ', link(s.licence, licenceLinks[s.licence])]

const credit = (s?: Sample) => $('credit').replaceChildren(...(s ? ['Photo: ', ...source(s), '.'] : []))
$('people').append(...samples.map((s) => { const li = document.createElement('li'); li.append(`${s.name}: `, ...source(s)); return li }))
$('credits').addEventListener('click', () => $<HTMLDialogElement>('sources').showModal())

/** Show which floor is open, and whose photo it is. */
function label() {
  document.querySelectorAll('#samples button').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === chosen?.id)))
  $('own').classList.toggle('active', !chosen)
  credit(chosen)
}

async function choose(open: () => Promise<Floor>, sample?: Sample) {
  const mine = ++asked
  notice()
  try {
    const next = await open()
    if (mine !== asked) return
    if (sample) { halt(); trail = [] }
    else leave()
    floor = next
    chosen = sample
    label()
    stage.show(floor, sample ? sample.mark.map(([x, y]) => [x * next.scale, y * next.scale] as Point) : [])
    if (sample) rest()
    else clean()
    live.textContent = sample ? `${sample.name}. One tile is already marked.` : 'Your photo is open. Mark the four corners of one tile.'
  } catch (e) {
    if (mine === asked) notice(e instanceof PhotoError ? e.message : 'That photo didn’t open. Try another one.')
  }
}

for (const s of samples) {
  const li = document.createElement('li'), b = document.createElement('button'), img = document.createElement('img')
  b.type = 'button'
  b.dataset.id = s.id
  b.setAttribute('aria-pressed', 'false')
  img.src = s.thumb; img.alt = s.name; img.width = img.height = 240
  b.append(img)
  b.addEventListener('click', () => void choose(() => openLink(s.photo), s))
  li.append(b)
  $('samples').append(li)
}
const file = $<HTMLInputElement>('file')
file.addEventListener('change', () => { const f = file.files?.[0]; file.value = ''; if (f) void choose(() => openFile(f)) })
$('own-too').addEventListener('click', () => file.click())
for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
  document.addEventListener(type, (e) => {
    e.preventDefault()
    app.classList.toggle('dropping', type === 'dragenter' || type === 'dragover')
    const f = type === 'drop' && e.dataTransfer?.files[0]
    if (f) void choose(() => openFile(f))
  })

// ---- Marking a tile

const marked = () => stage.marks.length === 4 && convex(stage.marks as Quad)

const ADJUST = 'Drag the corners until they sit exactly on the tile. You can also select a corner and use the arrow keys.'
const CROSSED = 'These corners don’t go round a tile yet. Drag them apart, one to each corner.'

function ready() {
  go.disabled = !floor || !marked()
  $('adjust').hidden = now() === 'adjust'
  $<HTMLButtonElement>('adjust').disabled = $<HTMLButtonElement>('other').disabled = !floor
  if (now() === 'adjust') hint.textContent = marked() ? ADJUST : CROSSED
  $<HTMLButtonElement>('undo').disabled = !stage.marks.length
  const left = 4 - stage.marks.length
  $('placed').textContent = left === 4 ? 'Any order works.' : `${left} to go.`
  const canvas = $<HTMLCanvasElement>('marked'), tile = floor && marked() ? cut(floor, stage.marks, 320) : null
  canvas.parentElement!.hidden = !tile
  if (tile) { canvas.width = canvas.height = 320; canvas.getContext('2d')!.putImageData(tile, 0, 0) }
}

/** The photo with its mark, before anything has started. */
function rest() {
  hint.textContent = firstHint
  enter('ready')
  ready()
}

/** Start marking a new tile on the same photo. */
function place() {
  leave()
  clean()
}

function clean() {
  notice()
  stage.marks = []
  stage.clear()
  enter('place')
  ready()
}

function adjust() {
  leave()
  stage.clear()
  enter('adjust')
  stage.closeUp()
  ready()
}

stage.onMarks = () => {
  if (now() === 'place' && stage.marks.length === 4) {
    adjust()
    live.textContent = marked() ? 'All four corners are placed. Adjust them, or rebuild the tile.' : CROSSED
  }
  ready()
}
$('adjust').addEventListener('click', () => { adjust(); stage.focusCorner() })
$('retry').addEventListener('click', () => { if (stage.marks.length === 4) { adjust(); stage.focusCorner() } else place() })
$('anyway').addEventListener('click', () => { if (waiting) done(waiting) })
$('undo').addEventListener('click', () => { stage.marks = stage.marks.slice(0, -1); ready(); stage.draw() })
$('square').addEventListener('click', () => { stage.placeSquare(); stage.focusCorner() })
document.querySelectorAll('[data-do="another"]').forEach((b) => b.addEventListener('click', () => { place(); stage.fit() }))

$('closer').addEventListener('click', () => stage.zoom(1.6))
$('further').addEventListener('click', () => stage.zoom(1 / 1.6))
$('whole').addEventListener('click', () => stage.fit())
stage.onZoom = (zoomed) => { $('whole').hidden = !zoomed; $<HTMLButtonElement>('further').disabled = !zoomed }

// ---- Rebuilding

const tell = (m: ToWorker, move: Transferable[] = []) => worker?.postMessage(m, move)

go.addEventListener('click', () => {
  if (!floor || !marked()) return
  halt()
  notice()
  stage.clear()
  trail = [here('ready')]
  count = 0
  counted()
  progress('find', 0)
  stage.fit()
  enter('run')
  haul.empty()
  live.textContent = 'Looking for the other tiles.'
  const mine = worker = new EngineWorker()
  mine.onmessage = ({ data }: MessageEvent<FromWorker>) => { if (worker === mine) hear(data) }
  mine.onerror = () => {
    if (worker !== mine) return
    // The tile is safe once it is on the page. Only the question that was open is lost.
    if (result) return stuck()
    halt()
    sorry('Something went wrong', 'The tile could not be rebuilt on this device. A smaller photo may work.', [])
  }
  const rgba = pixels(floor)
  tell({ type: 'rebuild', rgba, w: floor.w, h: floor.h, mark: stage.marks as Quad }, [rgba.buffer])
})
$('stop').addEventListener('click', () => { back(); live.textContent = 'Stopped. The photo and corners are still here.' })

function counted() {
  $('count').textContent = String(count)
  $('counted').textContent = count === 1 ? 'tile found' : 'tiles found'
}

function progress(step: string, share: number) {
  const [from, size] = ({ find: [0, 0.3], align: [0.3, 0.45], combine: [0.75, 0.25] } as Record<string, [number, number]>)[step]
  bar.value = from + size * share
  document.querySelectorAll<HTMLElement>('#steps li').forEach((li) => {
    if (li.dataset.step === step) li.setAttribute('aria-current', 'step')
    else li.removeAttribute('aria-current')
  })
}

function hear(m: FromWorker) {
  if (m.type === 'found') {
    count++
    counted()
    stage.add(m.quad)
    if (floor) haul.add(floor, m.quad)
    progress('find', 1 - Math.exp(-count / 40))
  } else if (m.type === 'step') {
    // How many tiles there are is unknown while searching, so the count drives the bar until then.
    if (m.step !== 'find') progress(m.step, m.share)
  } else if (m.type === 'tile') {
    if (m.at === Number(which.value)) paint($<HTMLCanvasElement>('real'), m.tile)
  } else if (m.type === 'spot') {
    if (result) stage.frame(result.used, m.shows ?? [])
    proof.answer(m)
  } else if (m.type === 'agree') {
    proof.doubts(m.map)
  } else if (m.type === 'failed') {
    halt()
    refuse(m.reason, m.found)
  } else if (m.type === 'done' && m.doubt) {
    waiting = m
    sorry('These corners may not fit one tile', 'Matching tiles turned up only here and there, not side by side as they should.', [
      'Put the corners on the edges of one tile.', 'If several tiles make up one picture, mark the whole picture.'])
    $('anyway').hidden = false
    stage.clear()
    stage.closeUp()
  } else done(m)
}

function paint(canvas: HTMLCanvasElement, { n, rgba }: Picture) {
  canvas.width = canvas.height = n
  canvas.getContext('2d')!.putImageData(new ImageData(rgba, n, n), 0, 0)
}

function done(m: Extract<FromWorker, { type: 'done' }>) {
  const tile = $<HTMLCanvasElement>('tile')
  paint(tile, m.tile)
  result = { tile, pieces: m.pieces, used: m.used, wear: m.wear }
  stage.colours = m.wear.kept.map(wearColour)
  stage.settle(m.pieces.map((p) => p.quad))
  stage.frame(m.used, m.used)
  open('tile')
  enter('done')
  stage.reveal(m.laid)
  const used = m.used.length
  which.max = String(used - 1)
  which.value = String(Math.round((used - 1) * 0.9))
  look()
  const text = `Rebuilt from ${used} tiles in ${m.seconds.toFixed(1)} seconds. Drag across the photo to compare.`
  $('sum').textContent = text
  $('doubtful').hidden = !m.doubt
  live.textContent = text
  drawPattern($<HTMLCanvasElement>('pattern'), tile, m.pieces)
  proof.start(tile, used)
  saving.start(m.tile, m.side, { photo: chosen && { ...chosen, terms: licenceLinks[chosen.licence] }, doubt: m.doubt })
  worn(m)
}

// ---- The three views of a result

type Tab = 'tile' | 'proof' | 'wear' | 'save'
const TABS: Tab[] = ['tile', 'proof', 'wear', 'save']
let tab: Tab = 'tile'

const proof = new Proof((u, v) => { stage.point(u, v); tell({ type: 'spot', u, v, n: 96 }) }, (text) => { live.textContent = text })

const saving = new Saving(() => stage.halves(1600), notice, (text) => { live.textContent = text })

function open(next: Tab) {
  tab = next
  for (const t of TABS) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === next))
    $(`tab-${t}`).tabIndex = t === next ? 0 : -1
    $(`show-${t}`).hidden = t !== next
  }
  scene()
}

/** Show on the photo what the open tab is about. */
function scene() {
  if (now() !== 'done') return
  stage.setMode(tab === 'proof' ? 'spots' : tab === 'wear' && result && !result.wear.doubt ? 'wear' : 'compare')
}

/** The worker ran into an error after the tile was done. */
function stuck() {
  notice('That did not work on this device. A smaller photo may help.')
  proof.drop()
}

/** Fill in the view Wear. */
function worn({ pieces, wear }: { pieces: Piece[]; wear: Wear }) {
  const [fact, why] = wearWords(wear)
  $('worn').textContent = fact
  $('worn-why').textContent = why
  $('legend').hidden = $('extremes').hidden = !!wear.doubt
  if (!wear.doubt && floor) for (const [id, at] of [['kept', wear.best], ['gone', wear.worst]] as const) {
    const real = cut(floor, pieces[at].quad, 320), canvas = $<HTMLCanvasElement>(id)
    canvas.width = canvas.height = 320
    if (real) canvas.getContext('2d')!.putImageData(real, 0, 0)
  }
}

for (const [i, t] of TABS.entries()) {
  $(`tab-${t}`).addEventListener('click', () => open(t))
  $(`tab-${t}`).addEventListener('keydown', (e) => {
    const to = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 } as Record<string, number>)[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = TABS[(to + TABS.length) % TABS.length]
    open(next)
    $(`tab-${next}`).focus()
  })
}

const look = () => {
  which.setAttribute('aria-valuetext', `Tile ${Number(which.value) + 1} of ${Number(which.max) + 1}, from clearest to least clear`)
  tell({ type: 'tile', at: Number(which.value), n: Math.max(320, result!.tile.width) })
}
which.addEventListener('input', look)
new ResizeObserver(() => { if (result) drawPattern($<HTMLCanvasElement>('pattern'), result.tile, result.pieces) }).observe($('pattern'))

stage.onWipe = (share) => { wipe.value = String(Math.round(share * 100)) }
// A key that cannot move the divider any further sends no input, and still means: hands off.
wipe.addEventListener('keydown', (e) => { if (e.key !== 'Tab' && e.key !== 'Shift') stage.wipeBy(Number(wipe.value) / 100) })
wipe.addEventListener('input', () => stage.wipeBy(Number(wipe.value) / 100))
for (const type of ['focus', 'blur'] as const) wipe.addEventListener(type, () => { stage.focused = type === 'focus' && wipe.matches(':focus-visible'); stage.draw() })

// ---- When it does not work

function sorry(title: string, why: string, tips: string[]) {
  $('sorry').textContent = title
  $('why').textContent = why
  $('tips').replaceChildren(...tips.map((t) => { const li = document.createElement('li'); li.textContent = t; return li }))
  $('retry').hidden = stage.marks.length < 4
  $('anyway').hidden = true
  enter('sorry')
  live.textContent = `${title}. ${why}`
}

function refuse(reason: 'mark' | 'few', found: number) {
  if (reason === 'mark') sorry('Those corners don’t fit a tile', 'The marked area is too small or too thin to read.', ['Put one corner on each corner of the tile.', 'Pick a tile closer to the camera.'])
  else sorry(`Only ${found} matching ${found === 1 ? 'tile' : 'tiles'}`, 'Urtile needs at least 12 to rebuild a tile. Your photo and corners are still here.', [
    'Check that the corners sit exactly on the tile.', 'If several tiles make up one picture, mark the whole picture.', 'Pick a clean tile that is close to the camera.', 'Use a photo that shows more of the floor.'])
  stage.clear()
  stage.closeUp()
}

void choose(() => openLink(samples[0].photo), samples[0])
