// Dogfood-38 ruling 1: every writer connection the log and the ledger
// open is set to `synchronous=FULL`, `fullfsync=ON` and
// `checkpoint_fullfsync=ON` and each is read back, before the open's
// `BEGIN IMMEDIATE`; a value that did not take refuses the open with the
// store's refusal, naming the pragma and the value read, with no
// transaction begun, the file not stamped and the connection closed.
// The fixture's connection starts with all three at 0, so a setter left
// out shows (the audited default of `checkpoint_fullfsync` was already 1).
// Counterexamples: set after the initialization commit; set on another
// connection; set only for a new store, or for one store; a check that
// accepts any nonzero `synchronous`; a transaction begun and rolled back;
// a correct error with a leaked connection; a writer returned over a
// fresh connection other than the one verified (each case writes through
// the writer it gets and checks the transaction ran on the traced
// connection). New behavior: at the base
// (v0.3.7) the open sets none of the three, so the read-backs and the
// refusals fail; no base stub is needed.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Predicate } from "effect"
import {
  knownLedgerVersion,
  knownLogVersion,
} from "../../src/domain/store-version.ts"
import { connectSqlite } from "../../src/runtime/sqlite-store.ts"
import { withScratch } from "./scratch-directory.ts"
import {
  busyMillis,
  durabilityOf,
  durable,
  ledgerCase,
  logCase,
  noAnswer,
  startsAt,
  type StoreCase,
  tracedConnect,
} from "./sqlite-durability-fixtures.ts"
import { rawAll, setVersion, versionOf } from "./store-version-fixtures.ts"

/** Each pragma with the value the open sets it to. */
const settings = [
  ["synchronous", "FULL"],
  ["fullfsync", "ON"],
  ["checkpoint_fullfsync", "ON"],
] as const

/** A new store, and an existing one at each version it can carry. */
const openings = [logCase, ledgerCase].flatMap((store) => [
  { store, version: Option.none<number>(), state: "a new store" },
  ...store.versions.map((version) => ({
    store,
    version: Option.some(version),
    state: `an existing store at version ${String(version)}`,
  })),
])

/** The index of the first trace entry `pattern` matches, or -1. */
const indexIn = (trace: ReadonlyArray<string>, pattern: RegExp) =>
  trace.findIndex((entry) => pattern.test(entry))

/** Each pragma is set, then read back, and both before the first BEGIN. */
const expectSetBeforeBegin = (trace: ReadonlyArray<string>) => {
  const begin = indexIn(trace, /^exec BEGIN IMMEDIATE$/)
  expect(begin).toBeGreaterThan(-1)
  for (const [name, value] of settings) {
    const set = indexIn(trace, new RegExp(`^exec PRAGMA ${name}=${value}$`))
    const read = indexIn(trace, new RegExp(`^query PRAGMA ${name}$`))
    expect({ name, set: set > -1 }).toEqual({ name, set: true })
    expect({ name, readAfterSet: read > set }).toEqual({
      name,
      readAfterSet: true,
    })
    expect({ name, readBeforeBegin: read < begin }).toEqual({
      name,
      readBeforeBegin: true,
    })
  }
}

/** What an open gave: "opened", or the error it failed with. */
const outcomeOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isSuccess(exit) ? "opened" : Exit.findErrorOption(exit)

const opensDurably =
  (store: StoreCase, version: Option.Option<number>) => (dir: string) =>
    Effect.gen(function* () {
      const path = `${dir}/${store.name}.sqlite`
      if (Option.isSome(version)) {
        yield* Effect.scoped(store.openWith(connectSqlite)(path, busyMillis))
        yield* setVersion(path, version.value)
      }
      const traced = tracedConnect(noAnswer)
      const openedAt: Array<number> = []
      const afterOpen = Effect.gen(function* () {
        expect(traced.started).toEqual([startsAt])
        const db = yield* Effect.fromOption(Arr.head(traced.raw))
        expect(durabilityOf(db)).toEqual(durable)
        expectSetBeforeBegin(traced.trace)
        openedAt.push(traced.trace.length)
      }).pipe(Effect.orDie)
      yield* Effect.scoped(
        Effect.gen(function* () {
          const written = yield* Effect.exit(
            store.openAndWrite(traced.connect)(path, busyMillis, afterOpen),
          )
          expect(outcomeOf(written)).toBe("opened")
          // Review mxjvnw55-k2rhra F4: the write through the returned
          // writer ran its transaction on the one traced connection, the
          // one whose settings were verified, and they still read back.
          expect(openedAt).toHaveLength(1)
          expect(traced.started).toEqual([startsAt])
          expect(traced.raw).toHaveLength(1)
          const writes = traced.trace
            .slice(openedAt[0])
            .filter((entry) => /^exec (BEGIN|COMMIT|ROLLBACK)/.test(entry))
          expect(writes).toEqual(["exec BEGIN IMMEDIATE", "exec COMMIT"])
          const db = yield* Effect.fromOption(Arr.head(traced.raw))
          expect(durabilityOf(db)).toEqual(durable)
        }),
      )
    })

describe("a writer's durability settings (dogfood-38 ruling 1)", () => {
  it("covers every version each store knows", () => {
    // dogfood-55 ("Rules"): the list gains 6 and keeps 5.
    expect(logCase.versions).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(logCase.versions.at(-1)).toBe(knownLogVersion)
    expect(ledgerCase.versions).toEqual([0, 1])
    expect(ledgerCase.versions.at(-1)).toBe(knownLedgerVersion)
  })

  it.effect.each(openings)(
    "the $store.name writer on $state reads back FULL, fullfsync and " +
      "checkpoint_fullfsync, each set and read before BEGIN IMMEDIATE, " +
      "and a write through it commits on that connection",
    ({ store, version }) => withScratch(opensDurably(store, version)),
  )
})

/** A read-back a test injects: the pragma, its row and how it is named. */
const injected = [
  ["synchronous", { synchronous: 0 }, "0", 2],
  ["synchronous", { synchronous: 1 }, "1", 2],
  ["synchronous", null, "no value", 2],
  ["fullfsync", { fullfsync: 0 }, "0", 1],
  ["fullfsync", null, "no value", 1],
  ["checkpoint_fullfsync", { checkpoint_fullfsync: 0 }, "0", 1],
  ["checkpoint_fullfsync", null, "no value", 1],
] as const

const refusals = [logCase, ledgerCase].flatMap((store) =>
  injected.map(([name, row, shown, wanted]) => ({
    store,
    name,
    row,
    shown,
    wanted,
  })),
)

/** An error's `reason`, when it has one. */
const reasonOf = (error: unknown) =>
  Predicate.hasProperty(error, "reason") ? error.reason : undefined

const refusesTheOpen =
  (refusal: (typeof refusals)[number]) => (directory: string) =>
    Effect.gen(function* () {
      const { store, name, row, shown, wanted } = refusal
      const path = `${directory}/${store.name}.sqlite`
      const reason = `PRAGMA ${name} read back ${shown}, not ${String(wanted)}`
      const readBack = new RegExp(`^PRAGMA ${name}$`)
      const traced = tracedConnect((sql) =>
        readBack.test(sql) ? Option.some(row) : Option.none(),
      )
      const exit = yield* Effect.exit(
        Effect.scoped(store.openWith(traced.connect)(path, busyMillis)),
      )
      const error = Exit.isFailure(exit)
        ? Exit.findErrorOption(exit)
        : Option.none()
      expect(Option.exists(error, store.isRefusal)).toBe(true)
      expect(Option.map(error, reasonOf)).toEqual(Option.some(reason))
      expect(traced.trace.filter((entry) => /BEGIN/i.test(entry))).toEqual([])
      expect(traced.trace.filter((entry) => entry === "close")).toEqual([
        "close",
      ])
      expect(traced.trace.at(-1)).toBe("close")
      const db = yield* Effect.fromOption(Arr.head(traced.raw))
      expect(() => db.query("SELECT 1").get()).toThrow()
      expect(yield* versionOf(path)).toBe(0)
      expect(yield* rawAll(path, "SELECT name FROM sqlite_master")).toEqual([])
    })

describe("a durability setting that does not take (ruling 1)", () => {
  it.effect.each(refusals)(
    "refuses the $store.name open when $name reads back $shown: no " +
      "BEGIN, no stamp, the connection closed",
    (refusal) => withScratch(refusesTheOpen(refusal)),
  )
})
