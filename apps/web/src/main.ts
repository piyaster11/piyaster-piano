import {
  ChevronsUpDown,
  Clapperboard,
  FileMusic,
  Hand,
  Info,
  ListMusic,
  Maximize,
  Minimize,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
  createIcons,
} from 'lucide'
import { agentTools, connectMcpBridge, shareTools } from '@openpiano/agent'
import { labels } from '@openpiano/motion'
import type { View } from '@openpiano/motion'
import { findPieceFromLocation, firstPiece, pieceQueryPath, pieces } from '@openpiano/score'
import type { Piece } from '@openpiano/score'
import { imageUrl } from '@openpiano/stage'
import { PlayerController } from './app/player'
import { createChrome } from './ui/chrome'
import { button, dialog, el, input } from './ui/dom'
import { bindExportDialog } from './ui/export-dialog'
import { createLibrary } from './ui/library'
import {
  Favourites,
  PLAYLISTS,
  fileKey,
  loadPlaylist,
  moodsOf,
  pieceKey,
  savePlaylist,
} from './favplay'
import type { PlaylistId } from './favplay'
import { bindFileDrop, bindShortcuts } from './ui/shortcuts'
import { bindPopover, createRadioGroup, createTimeline } from './ui/transport'

// (Vercel Web Analytics removed: not available on GitHub Pages.)

const playerRoot = el('player')
const canvas = el<HTMLCanvasElement>('scene')
const detailsDialog = dialog('details')

let player: PlayerController
const favourites = new Favourites()
let playlistId: PlaylistId = loadPlaylist()
const playlistLabel = () => PLAYLISTS.find((p) => p.id === playlistId)?.label ?? 'All pieces'

/** The user's own files that are loaded now and marked as favourites. */
function favouriteFiles(): File[] {
  const seen = new Set<string>()
  return player.userFiles.filter((f) => {
    if (!favourites.has(fileKey(f.name)) || seen.has(f.name)) return false
    seen.add(f.name)
    return true
  })
}
/** Built-in pieces of the chosen playlist, or undefined for "All pieces". */
function playlistPieces(): readonly Piece[] | undefined {
  if (playlistId === 'all') return undefined
  if (playlistId === 'favourites') return pieces.filter((p) => favourites.has(pieceKey(p)))
  return pieces.filter((p) => moodsOf(p).includes(playlistId))
}
/** What next / previous / auto-play move through. "All pieces" keeps the old behaviour. */
function playbackList(): readonly (Piece | File)[] | undefined {
  const list = playlistPieces()
  if (!list) return undefined
  return playlistId === 'favourites' ? [...list, ...favouriteFiles()] : list
}
const library = createLibrary(pieces, (piece) => void player.load(piece, true), {
  isFavourite: (piece) => favourites.has(pieceKey(piece)),
  toggleFavourite: (piece) => toggleFavourite(pieceKey(piece), piece.title),
  playlistPieces,
  emptyText: () =>
    playlistId === 'favourites'
      ? 'No favourites yet. Tap the heart on a piece to add it.'
      : 'No pieces in this playlist.',
  extraRows: () =>
    playlistId === 'favourites'
      ? favouriteFiles().map((file) => ({
          file,
          title: file.name.replace(/\.(mid|midi|kar)$/i, ''),
        }))
      : [],
  chooseFile: (file) => void player.load(file, true, '', true, true),
  isFileFavourite: (file) => favourites.has(fileKey(file.name)),
  toggleFileFavourite: (file) => toggleFavourite(fileKey(file.name), file.name),
})
const closeSpeeds = bindPopover('speed', 'speeds')
const closeCameras = bindPopover('camera', 'cameras')
const chrome = createChrome(
  () => player?.resize(),
  () => {
    library.close()
    closeSpeeds()
  },
)
const timeline = createTimeline()

const SPEED_PRESETS = {
  '0.5': '0.5×',
  '0.75': '0.75×',
  '1.0': '1×',
  '1.25': '1.25×',
  '1.5': '1.5×',
  '2.0': '2×',
} as const
const SPEED_KEYS = Object.keys(SPEED_PRESETS) as (keyof typeof SPEED_PRESETS)[]

const setCameraRadio = createRadioGroup<View>(
  'angles',
  labels,
  chrome.motionReduced ? 'treble' : 'auto',
  (view) => player.setView(view),
  (view) => (view === 'auto' ? '' : imageUrl(view)),
)
const setSpeedRadio = createRadioGroup<keyof typeof SPEED_PRESETS>(
  'rates',
  SPEED_PRESETS,
  '1.0',
  (rate) => player.setSpeed(Number(rate)),
)

let historyMode: 'replace' | 'push' = 'replace'

function syncPieceUrl(piece: Piece | undefined, mode: 'replace' | 'push') {
  const next = new URL(location.href)
  next.searchParams.delete('piece')
  next.searchParams.delete('p')
  next.pathname = import.meta.env.BASE_URL
  const slugParam = piece
    ? new URL(pieceQueryPath(piece), location.href).searchParams.get('piece')
    : null
  if (slugParam) next.searchParams.set('piece', slugParam)
  const target = next.pathname + next.search + next.hash
  const current = location.pathname + location.search + location.hash
  if (target === current) return
  try {
    if (mode === 'push') history.pushState({ piece: piece?.path ?? null }, '', target)
    else history.replaceState({ piece: piece?.path ?? null }, '', target)
  } catch {
    // Ignore restricted history APIs (e.g. opaque origins).
  }
}

player = new PlayerController({
  canvas,
  pieces,
  chrome,
  timeline,
  onEnded: () => {
    if (autoplayOn && !chrome.isAgentMode) player.step(1)
  },
  autoAdvance: () => autoplayOn,
  playlist: () => {
    const list = playbackList()
    return list
  },
  onPieceChange: (piece) => {
    library.setCurrent(piece)
    queueMicrotask(() => paintFavButton())
    syncPieceUrl(piece, historyMode)
    historyMode = 'push'
  },
  onViewChange: setCameraRadio,
  onSpeedChange: (speed) => {
    setSpeedRadio(SPEED_KEYS.find((k) => Number(k) === speed))
  },
})

window.addEventListener('popstate', () => {
  const target = findPieceFromLocation(pieces, location)
  if (!target || target === player.piece) return
  historyMode = 'replace'
  void player.load(target, player.playing)
})

// Transport controls
button('play').onclick = () => void player.toggle()
button('previous').onclick = () => player.step(-1)
button('next').onclick = () => player.step(1)
input('seek').oninput = () => player.seek(input('seek').valueAsNumber)
input('volume').oninput = () => player.setVolume(input('volume').valueAsNumber)
button('mute').onclick = () => player.toggleMute()

button('about').onclick = () => {
  if (player.score) player.stop()
  detailsDialog.showModal()
}
{
  const copyMcp = button('copyMcp')
  let resetTimer = 0
  copyMcp.onclick = async () => {
    try {
      await navigator.clipboard.writeText(el('mcpSnippet').textContent ?? '')
      copyMcp.textContent = 'Copied'
      clearTimeout(resetTimer)
      resetTimer = window.setTimeout(() => {
        copyMcp.textContent = 'Copy'
      }, 1800)
    } catch {
      copyMcp.textContent = 'Copy failed'
    }
  }
}
document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((btn) => {
  const dlg = btn.closest('dialog')
  if (dlg && dlg.id !== 'movie') btn.onclick = () => dlg.close()
})

// Auto-play: when a song ends, the next one starts. The choice is remembered in this browser.
const AUTOPLAY_KEY = 'piyaster-piano-autoplay'
let autoplayOn = false
try {
  autoplayOn = localStorage.getItem(AUTOPLAY_KEY) === 'on'
} catch {
  // Storage can be unavailable (private mode); auto-play then starts off.
}
function setAutoplay(on: boolean, announce = false) {
  autoplayOn = on
  const btn = button('autoplay')
  btn.setAttribute('aria-pressed', String(on))
  btn.title = on
    ? 'Auto-play is on: the next song starts when this one ends (A)'
    : 'Auto-play: when a song ends, play the next one (A)'
  try {
    localStorage.setItem(AUTOPLAY_KEY, on ? 'on' : 'off')
  } catch {
    // Ignore storage errors.
  }
  if (announce)
    chrome.notify(
      on
        ? player.userQueueSize > 1
          ? 'Auto-play on: your MIDI files play one after another, then loop.'
          : 'Auto-play on: the next piece starts when this one ends.'
        : 'Auto-play off',
      2600,
    )
}
button('autoplay').onclick = () => setAutoplay(!autoplayOn, true)
setAutoplay(autoplayOn)

// Display mode toggles
button('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (chrome.isFullscreen) chrome.setFullscreen(false)
    else if (playerRoot.requestFullscreen) await playerRoot.requestFullscreen()
    else chrome.setFullscreen(true)
  } catch {
    chrome.setFullscreen(!chrome.isFullscreen)
  }
}
document.addEventListener('fullscreenchange', () =>
  chrome.setFullscreen(!!document.fullscreenElement),
)
button('frame').onclick = () => chrome.setCinemaFrame(!chrome.isCinemaFrame)
chrome.setCinemaFrame(false)
button('hands').onclick = () => player.setHandsShown(!player.handsShown)

const movieDialog = bindExportDialog(player, chrome)
bindFileDrop({ player, chrome, detailsDialog, movieDialog })
bindShortcuts({
  player,
  chrome,
  library,
  closePopovers: () => {
    library.close()
    closeSpeeds()
    closeCameras()
  },
})

createIcons({
  icons: {
    Upload,
    SkipBack,
    SkipForward,
    Play,
    Pause,
    Volume2,
    VolumeX,
    Maximize,
    Minimize,
    ChevronsUpDown,
    FileMusic,
    Info,
    ListMusic,
    Search,
    X,
    Clapperboard,
    Video,
    Hand,
  },
})

let manualOverride = false
let bridgeWasConnected = false
let webmcpActive = false
const tools = agentTools(player.toAgentPort())
const bridge = connectMcpBridge(tools, {
  onStateChange(state) {
    if (state === 'connected') {
      bridgeWasConnected = true
      chrome.setAgentConnected(true)
      if (!manualOverride && !player.rendering) chrome.setAgentMode(true)
    } else if (state === 'disconnected' || state === 'disabled') {
      if (!bridgeWasConnected) return
      bridgeWasConnected = false
      if (!webmcpActive) {
        manualOverride = false
        chrome.setAgentConnected(false)
        chrome.setAgentMode(false)
      }
    }
  },
})
const READ_ONLY_TOOLS = new Set(tools.filter((t) => t.readOnly).map((t) => t.name))
shareTools(tools, bridge, {
  onToolCall(name) {
    if (READ_ONLY_TOOLS.has(name) || player.rendering) return
    webmcpActive = true
    chrome.setAgentConnected(true)
    if (!manualOverride) chrome.setAgentMode(true)
  },
})
button('exitAgent').onclick = () => {
  manualOverride = true
  chrome.setAgentMode(false)
}
button('enterAgent').onclick = () => {
  manualOverride = false
  chrome.setAgentMode(true)
}

// Show the initial piece name before controls fade in so layout never shifts on load.
const first = findPieceFromLocation(pieces, location) ?? firstPiece()
chrome.showPieceName(first.title, first.composer)
void Promise.race([
  Promise.allSettled(
    ['"DM Sans"', 'Newsreader'].map((family) => document.fonts.load('1em ' + family)),
  ),
  new Promise((done) => setTimeout(done, 3000)),
]).then(() => chrome.setBooted())
void player.load(first)

// ---- Favourites and playlists ----
function currentFavKey(): string | undefined {
  if (player.piece) return pieceKey(player.piece)
  if (player.file) return fileKey(player.file.name)
  return undefined
}
function paintFavButton() {
  const key = currentFavKey()
  const on = favourites.has(key)
  const btn = button('fav')
  btn.classList.toggle('on', on)
  btn.setAttribute('aria-pressed', String(on))
  btn.disabled = !key
  const label = on ? 'Remove from favourites' : 'Add to favourites'
  btn.setAttribute('aria-label', label)
  btn.title = label
}
function toggleFavourite(key: string, name: string) {
  const on = favourites.toggle(key)
  chrome.notify((on ? 'Added to favourites: ' : 'Removed from favourites: ') + name, 2200)
}
favourites.onChange(() => {
  paintFavButton()
  library.refresh()
  paintPlaylists()
})
button('fav').onclick = () => {
  const key = currentFavKey()
  if (!key) return
  toggleFavourite(key, player.piece?.title ?? player.file?.name ?? '')
}

function paintPlaylists() {
  const label = playlistLabel()
  el('playlistName').textContent = label
  button('playlist').title =
    'Playlist: ' + label + '. Choose what next, previous and auto-play play'
  for (const host of [el('playlists'), el('playlistTabs')]) {
    for (const b of host.querySelectorAll<HTMLButtonElement>('button')) {
      const id = b.dataset.playlist as PlaylistId
      b.setAttribute('aria-checked', String(id === playlistId))
      const count = b.querySelector('.pl-count')
      if (count) count.textContent = String(playlistSize(id))
    }
  }
}
function playlistSize(id: PlaylistId): number {
  if (id === 'all') return pieces.length
  if (id === 'favourites') return pieces.filter((p) => favourites.has(pieceKey(p))).length
  return pieces.filter((p) => moodsOf(p).includes(id)).length
}
function choosePlaylist(id: PlaylistId) {
  playlistId = id
  savePlaylist(id)
  paintPlaylists()
  library.refresh()
  const n = playlistSize(id)
  chrome.notify(
    id === 'all'
      ? 'Playlist: all pieces'
      : 'Playlist: ' +
          playlistLabel() +
          ' (' +
          n +
          (n === 1 ? ' piece' : ' pieces') +
          '). Next, previous and auto-play stay in it.',
    3200,
  )
}
for (const host of [el('playlists'), el('playlistTabs')]) {
  if (host.id === 'playlists') {
    const h = document.createElement('h3')
    h.textContent = 'Playlist'
    host.append(h)
  }
  for (const p of PLAYLISTS) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'pl-option'
    b.dataset.playlist = p.id
    b.setAttribute('role', 'radio')
    const name = document.createElement('span')
    name.textContent = p.id === 'favourites' ? '\u2665 ' + p.label : p.label
    const count = document.createElement('span')
    count.className = 'pl-count'
    b.append(name, count)
    b.onclick = () => {
      choosePlaylist(p.id)
      if (host.id === 'playlists') closePlaylists(true)
    }
    host.append(b)
  }
}
const closePlaylists = bindPopover('playlist', 'playlists')
paintPlaylists()
paintFavButton()
