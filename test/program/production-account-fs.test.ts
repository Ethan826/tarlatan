// What `tl account`'s production entry point touches through node:fs
// (dogfood-40b2; review mxmngsce-r5cvar F1 and the verifier's m16b,
// carried from dogfood-40b1; new behavior). production-account-reads
// .test.ts spies on the modules a lock, a ledger, a client home or a
// worktree read come from; this file puts node:fs itself behind a
// path-aware recorder, as production-task-ruling-reads.test.ts does, which
// notes the path of every lookup, open and read, by name or by
// descriptor. Over a closed session with a correction, whose copy the
// account finds in the state directory, the recorder sees the listing of
// the state directory and the copy's read, so it sees the account's new
// read path; and every path touched is the configuration, the state
// directory or an entry directly in it other than the Codex home. A direct
// node:fs read of the worktree, the ledger or a client home, on this read
// path or any other, fails here; a direct read of the Codex home's config,
// made through the recorder, is shown to be refused (gate mxnuzell-xkvex0
// F4). Counterexamples: such a read; a recorder that sees nothing; a guard
// that allows every descendant of the state directory.
import { describe, expect, it } from "@effect/vitest"
import type * as EffectModules from "effect"
import { Effect, Option } from "effect"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { vi } from "vitest"
import { Revision } from "../../src/domain/ids.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { productionAccount } from "../../src/program/production-account.ts"
import { closed } from "../features/account-fixtures.ts"
import {
  type AccountState,
  implementedEvents,
  logged,
  withAccountState,
} from "../facade/account-cli-fixtures.ts"
import { finding, utf8 } from "./account-copy-fixtures.ts"
import { plain, treeOf } from "./account-git-fixtures.ts"
import { correction, review } from "./account-justify-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"

// Built in `vi.hoisted`, which runs before the file's imports, so the
// mock's factory hands Effect's modules to the recorder.
const recorder = vi.hoisted(() => {
  /** Each path touched, and the path each open descriptor was opened on. */
  const store: {
    paths: ReadonlyArray<string>
    opened: ReadonlyMap<number, string>
  } = { paths: [], opened: new Map() }
  /** The functions that take a path first and are only noted. */
  const byPathNames = [
    "readdirSync",
    "lstatSync",
    "statSync",
    "existsSync",
    "realpathSync",
    "accessSync",
    "readlinkSync",
  ]
  /** `module` with each lookup, open and read behind the recorder. */
  const wrapped = (
    effect: typeof EffectModules,
    module: Record<string, unknown>,
  ): Record<string, unknown> => {
    const { Predicate } = effect
    /** The original function `name` of `module` called with `args`. */
    const called = (name: string, args: Array<unknown>): unknown => {
      const original = module[name]
      return Predicate.isFunction(original)
        ? Reflect.apply(original, undefined, args)
        : undefined
    }
    /** Notes `path` when it is one. */
    const note = (path: unknown) => {
      if (Predicate.isString(path)) store.paths = [...store.paths, path]
    }
    /** Function `name`, noting its first argument. */
    const byPath =
      (name: string) =>
      (...args: Array<unknown>): unknown => {
        note(args[0])
        return called(name, args)
      }
    /** `openSync`, noting the path and the descriptor it returns. */
    const openRecorded = (...args: Array<unknown>): unknown => {
      const descriptor = called("openSync", args)
      note(args[0])
      if (Predicate.isString(args[0]) && Predicate.isNumber(descriptor))
        store.opened = new Map([...store.opened, [descriptor, args[0]]])
      return descriptor
    }
    /** `readFileSync`, noting the path it reads, by name or descriptor. */
    const readRecorded = (...args: Array<unknown>): unknown => {
      const target = args[0]
      note(Predicate.isNumber(target) ? store.opened.get(target) : target)
      return called("readFileSync", args)
    }
    const spies = Object.fromEntries(
      byPathNames.map((name) => [name, byPath(name)]),
    )
    return {
      ...module,
      ...spies,
      openSync: openRecorded,
      readFileSync: readRecorded,
    }
  }
  /** Forgets every recorded path. */
  const forget = () => {
    store.paths = []
  }
  return { store, wrapped, forget }
})

vi.mock("node:fs", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) => recorder.wrapped(effect, module)),
  ),
)

/** The copy the correction was approved with. */
const copy = utf8("Fix F1.\n")

/** Where the copy is kept, under a legacy name. */
const copyName = "s-acct.op-2.findings.md"

/**
 * Whether `path` is one this fixture authorizes the account to touch: the
 * configuration, the state directory, and an entry directly in it (the
 * log, git's HOME, a candidate copy), but not the Codex home's root. Gate
 * mxnuzell-xkvex0 F4: every descendant of the state directory was allowed,
 * the Codex home among them; nothing below an entry is allowed now.
 */
const allowedIn =
  (state: AccountState) =>
  (path: string): boolean =>
    path === state.config ||
    path === state.stateDir ||
    (dirname(path) === state.stateDir &&
      path !== codexHomePaths(state.stateDir).root)

/** The paths among `paths` this fixture does not authorize. */
const forbiddenIn = (state: AccountState, paths: ReadonlyArray<string>) =>
  paths.filter((path) => !allowedIn(state)(path))

/**
 * A direct node:fs read of the Codex home's config, through the recorder:
 * the guard must see it and refuse it (gate mxnuzell-xkvex0 F4).
 */
const readsClientHome = (state: AccountState) => {
  const paths = codexHomePaths(state.stateDir)
  const config = paths.config
  mkdirSync(paths.root)
  mkdirSync(paths.codexHome)
  writeFileSync(config, "model = 'x'\n")
  recorder.forget()
  readFileSync(config)
  expect(forbiddenIn(state, recorder.store.paths)).toEqual([config])
}

const touchesOnlyConfigAndState = (state: AccountState) =>
  Effect.gen(function* () {
    const correctedTree = yield* treeOf(state.repo, {
      "wip.txt": plain("w"),
      "a.txt": plain("a"),
      "b.txt": plain("b"),
    })
    const corrected = Revision.make(correctedTree)
    writeFileSync(`${state.stateDir}/${copyName}`, copy)
    yield* logged(state, [
      ...implementedEvents(state),
      ...review(2, state.implemented, state.implemented, [
        finding("F1", "major"),
      ]),
      ...correction(3, 2, state.implemented, corrected, 1, copy),
      closed(),
    ])
    recorder.forget()
    const built = yield* Effect.scoped(
      productionAccount(state.config, Option.none()),
    )
    expect(built.complete).toBe(true)
    expect(built.justifications[2]).toMatchObject({
      copy: { path: `${state.stateDir}/${copyName}` },
    })
    const paths = recorder.store.paths
    expect(paths).toContain(state.stateDir)
    expect(paths).toContain(`${state.stateDir}/${copyName}`)
    expect(forbiddenIn(state, paths)).toEqual([])
    readsClientHome(state)
  })

describe("tl account's production node:fs reads", () => {
  it.live(
    "touches only the configuration and the state directory",
    () => withAccountState(touchesOnlyConfigAndState),
    endToEndMillis,
  )
})
