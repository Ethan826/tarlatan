// The comparison the read-only tests make of a directory before and after
// a command (`status`, review item B11; `next`, dogfood-14 owner ruling
// 1): every entry with its modification time, and each file's bytes.
import { Array as Arr } from "effect"
import { readdirSync, readFileSync, statSync } from "node:fs"

/**
 * Every entry of `dir` with its modification time, and each file's bytes.
 * SQLite's shared-memory index (`-shm`) is listed by name only: every
 * WAL reader records its read mark there (sqlite.org/wal.html), and the
 * owner's ruling on B11 (2026-11-20) allows that one file to change.
 */
export const filesOf = (dir: string) =>
  Arr.map(readdirSync(dir).sort(), (name) => {
    const path = `${dir}/${name}`
    if (name.endsWith("-shm")) return { name }
    const status = statSync(path, { bigint: false })
    if (status.isDirectory()) return { name, mtime: status.mtimeMs }
    return { name, mtime: status.mtimeMs, bytes: Array.from(readFileSync(path)) }
  })
