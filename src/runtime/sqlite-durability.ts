// The durability settings of a store's writer (dogfood-38 ruling 1; audit
// F1): `synchronous=FULL`, which SQLite documents as syncing the WAL on
// every commit before it returns (sqlite.org/pragma.html#pragma_synchronous),
// and `fullfsync` and `checkpoint_fullfsync`, which it documents as
// selecting `F_FULLFSYNC` for those syncs and a checkpoint's on systems
// that support it (sqlite.org/pragma.html#pragma_fullfsync). Whether
// Apple's SQLite build issues `F_FULLFSYNC` on every WAL commit is not
// verified (an open question, src/runtime/README.md, "Durability").
// SQLite's default in WAL mode is NORMAL, under which the last commits
// can roll back after a power loss. Each setting is read back; one that
// did not take refuses the
// open, as a refused journal mode does (sqlite-wal.ts). On another
// platform than macOS SQLite keeps the two full-sync flags and does
// nothing with them, so they still read back as set.
import type { Database } from "bun:sqlite"
import { Array as Arr, Option, Predicate, String as Str } from "effect"

/** One setting: its pragma, the word that sets it, the value it reads. */
export interface DurabilityPragma {
  readonly name: string
  readonly setting: string
  /** What `PRAGMA <name>` reads back once the setting took. */
  readonly wanted: number
}

/** What `PRAGMA synchronous` reads back for FULL. */
const synchronousFull = 2

/** How a read-back that gave no row, or no such column, is named. */
const noValue = "no value"

/** How a read-back that is neither a number nor text is named. */
const unreadableValue = "an unreadable value"

/** The three settings every writer takes, in the order they are set. */
export const durabilityPragmas: ReadonlyArray<DurabilityPragma> = [
  { name: "synchronous", setting: "FULL", wanted: synchronousFull },
  { name: "fullfsync", setting: "ON", wanted: 1 },
  { name: "checkpoint_fullfsync", setting: "ON", wanted: 1 },
]

/**
 * Why `row`, what `PRAGMA <name>` read back, does not show `pragma` set:
 * none when it holds exactly the wanted value, otherwise the reason,
 * naming the pragma and the value read. A `synchronous` of 1 (NORMAL) or
 * 3 (EXTRA) is refused like 0: only FULL is what was asked for.
 */
export const pragmaRefusal = (
  pragma: DurabilityPragma,
  row: unknown,
): Option.Option<string> =>
  Option.contains(valueRead(pragma.name, row), pragma.wanted)
    ? Option.none()
    : Option.some(
        Str.ReducerConcat.combineAll([
          `PRAGMA ${pragma.name} read back `,
          `${shown(valueRead(pragma.name, row))}, not ${String(pragma.wanted)}`,
        ]),
      )

/**
 * Sets every durability pragma on `db`, then reads each back: none when
 * all took, otherwise the first refusal. Runs outside a transaction,
 * where SQLite applies `synchronous` at once. Throws what SQLite throws.
 */
export const durabilityRefusal = (db: Database): Option.Option<string> => {
  Arr.forEach(durabilityPragmas, (pragma) => {
    db.exec(`PRAGMA ${pragma.name}=${pragma.setting}`)
  })
  return Arr.findFirst(durabilityPragmas, (pragma) =>
    pragmaRefusal(pragma, db.query(`PRAGMA ${pragma.name}`).get()),
  )
}

/** The value in `row`'s column `name`; none for no row or no such column. */
const valueRead = (name: string, row: unknown): Option.Option<unknown> =>
  Predicate.hasProperty(row, name) ? Option.some(row[name]) : Option.none()

/** A read-back as the refusal names it. */
const shown = (value: Option.Option<unknown>): string =>
  Option.match(value, { onNone: () => noValue, onSome: shownValue })

/** A value that was read, as text. */
const shownValue = (value: unknown): string =>
  Predicate.isNumber(value) || Predicate.isString(value)
    ? String(value)
    : unreadableValue
