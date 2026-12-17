import type { Piece } from '@openpiano/score'
import moodsData from './moods.json'

export type Mood = 'happy' | 'exciting' | 'sad' | 'calm' | 'romantic' | 'dreamy' | 'epic'
export type PlaylistId = 'all' | 'favourites' | Mood

export const PLAYLISTS: { id: PlaylistId; label: string }[] = [
  { id: 'all', label: 'All pieces' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'happy', label: 'Happy' },
  { id: 'exciting', label: 'Exciting' },
  { id: 'sad', label: 'Sad' },
  { id: 'calm', label: 'Calm' },
  { id: 'romantic', label: 'Romantic' },
  { id: 'dreamy', label: 'Dreamy' },
  { id: 'epic', label: 'Epic' },
]

const moods = moodsData.pieces as Record<string, { moods: string[]; basis: string }>

/** Moods of a built-in piece, from the curated mapping (apps/web/src/moods.json). */
export function moodsOf(piece: Piece): string[] {
  const id = /classics\/(\d{3})/.exec(piece.path)?.[1]
  return (id && moods[id]?.moods) || []
}

const FAV_KEY = 'piyaster-piano-favourites'
const LIST_KEY = 'piyaster-piano-playlist'

export const pieceKey = (piece: Piece) => piece.path
/** Uploaded files are remembered by file name (their contents are not stored). */
export const fileKey = (name: string) => 'file:' + name

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage unavailable: favourites then last only for this visit.
  }
}

export class Favourites {
  private set: Set<string>
  private listeners = new Set<() => void>()
  constructor() {
    const list = readJSON<unknown>(FAV_KEY, [])
    this.set = new Set(Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [])
  }
  has(key: string | undefined) {
    return !!key && this.set.has(key)
  }
  toggle(key: string) {
    if (this.set.has(key)) this.set.delete(key)
    else this.set.add(key)
    writeJSON(FAV_KEY, [...this.set])
    for (const fn of this.listeners) fn()
    return this.set.has(key)
  }
  keys() {
    return [...this.set]
  }
  onChange(fn: () => void) {
    this.listeners.add(fn)
  }
}

export function loadPlaylist(): PlaylistId {
  try {
    const v = localStorage.getItem(LIST_KEY)
    if (v && PLAYLISTS.some((p) => p.id === v)) return v as PlaylistId
  } catch {
    // ignore
  }
  return 'all'
}
export function savePlaylist(id: PlaylistId) {
  try {
    localStorage.setItem(LIST_KEY, id)
  } catch {
    // ignore
  }
}

export const HEART_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.6 4.3 13a4.9 4.9 0 0 1 0-6.9 4.8 4.8 0 0 1 6.9 0l.8.8.8-.8a4.8 4.8 0 0 1 6.9 0 4.9 4.9 0 0 1 0 6.9Z"/></svg>'
