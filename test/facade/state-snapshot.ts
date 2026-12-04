// The comparison the read-only tests make of a directory before and after
// a command (`status`, review item B11; `next`, dogfood-14 owner ruling
// 1): every entry with its modification time, and each file's bytes.
import { Array as Arr } from "effect"
import { readdirSync, readFileSync, statSync } from "node:fs"

/**
 * Every entry of `dir` with its modification time, and each regular
 * file's bytes; any other non-directory is listed as special, never opened.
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
    // A FIFO, socket or device is listed without opening it: reading a FIFO
    // blocks until a writer appears (dogfood-17, the FIFO include test).
    if (!status.isFile())
      return { name, mtime: status.mtimeMs, kind: "special" }
    return {
      name,
      mtime: status.mtimeMs,
      bytes: Array.from(readFileSync(path)),
    }
  })
