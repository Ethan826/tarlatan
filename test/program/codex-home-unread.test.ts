// The reviewer's login is never opened (dogfood-9 owner ruling 5;
// finding D9-REVIEW-9). A login at mode 000 shows only that a read
// would fail, not that none was tried, so this file replaces node:fs and
// node:fs/promises with their real functions behind a recorder: every
// call of a function that opens, reads or copies a file's contents
// notes its path. A control read through the same module shows the
// recorder sees a read; then status's judgment and review's preparation
// of the Codex home, with the login readable and at mode 000, must open
// nothing under `codex-home`. A read through Bun's own `Bun.file` is
// outside node:fs and not seen here.
import { describe, expect, it } from "@effect/vitest"
import type * as EffectModules from "effect"
import { Array as Arr, Effect, String } from "effect"
import { chmodSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { vi } from "vitest"
import {
  type CodexHomePaths,
  judgedCodexHome,
  preparedCodexHome,
} from "../../src/program/codex-home.ts"
import {
  plantedCodexLogin,
  privateMode,
  standInLogin,
} from "./codex-home-fixtures.ts"

// The recorder is built in `vi.hoisted`, which runs before the file's
// imports, so each mock's factory loads Effect's modules beside the
// original module and hands them to the recorder, which uses them for
// every array and string operation (finding D9-REVIEW-14).
const recorder = vi.hoisted(() => {
  /** The path of every recorded call, in the order made. */
  const store: { paths: ReadonlyArray<string> } = { paths: [] }
  /**
   * `module` with each of `names` it has behind a recorder of its first
   * argument, built with Effect's modules `effect`.
   */
  const wrapped = (
    effect: typeof EffectModules,
    module: Record<string, unknown>,
    names: ReadonlyArray<string>,
  ): Record<string, unknown> => {
    const { Array: Arr, Option, Predicate, Record: Rec } = effect
    /** Notes `path` as the last recorded call. */
    const note = (path: string) => {
      store.paths = Arr.append(store.paths, path)
    }
    /**
     * `original` behind a recorder of its first argument when that is a path
     * string; anything else as it is.
     */
    const recorded = (original: unknown): unknown =>
      Predicate.isFunction(original)
        ? (...args: Array<unknown>): unknown => {
            Option.map(Option.filter(Arr.head(args), Predicate.isString), note)
            const result: unknown = Reflect.apply(original, undefined, args)
            return result
          }
        : original
    /** One of `names` and its recorded function. */
    const entryOf = (name: string) => [name, recorded(module[name])] as const
    /** Whether `module` has `name`. */
    const isIn = (name: string) => Predicate.hasProperty(module, name)
    return {
      ...module,
      ...Rec.fromEntries(Arr.map(Arr.filter(names, isIn), entryOf)),
    }
  }
  /** Forgets every recorded call. */
  const forget = () => {
    store.paths = []
  }
  return { store, wrapped, forget }
})

vi.mock("node:fs", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, [
        "openSync",
        "open",
        "readFileSync",
        "readFile",
        "createReadStream",
        "openAsBlob",
        "copyFileSync",
        "copyFile",
        "cpSync",
        "cp",
      ]),
    ),
  ),
)

vi.mock("node:fs/promises", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, ["open", "readFile", "copyFile", "cp"]),
    ),
  ),
)

/** Mode 000: not even its owner may read the file. */
const unreadableMode = 0

/** Runs `use` with a fresh state directory, removed afterwards. */
const inStateDir = <A, E>(use: (stateDir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-codex-unread-`)),
    use,
    (stateDir) =>
      Effect.sync(() => {
        rmSync(stateDir, { recursive: true, force: true })
      }),
  )

/** Forgets every recorded call. */
const forgotten = () => {
  recorder.forget()
}

/** The recorded paths inside the Codex home at `paths`. */
const openedInHome = (paths: CodexHomePaths) =>
  Arr.filter(recorder.store.paths, String.startsWith(`${paths.root}/`))

/**
 * Status's judgment and review's preparation of the home at `paths`, with the
 * login at `mode`, open nothing in it.
 */
const opensNothing = (mode: number) => (stateDir: string) =>
  Effect.gen(function* () {
    const paths = plantedCodexLogin(stateDir)
    forgotten()
    expect(readFileSync(paths.login, "utf8")).toBe(standInLogin)
    expect(openedInHome(paths)).toEqual([paths.login])
    forgotten()
    chmodSync(paths.login, mode)
    const judged = yield* judgedCodexHome(paths)
    yield* preparedCodexHome(paths)
    chmodSync(paths.login, privateMode)
    expect(judged.loginPresent).toBe(true)
    expect(openedInHome(paths)).toEqual([])
  })

describe("the reviewer's login", () => {
  it.effect(
    "is seen by status and review without being opened, readable or not, " +
      "and a control read is recorded",
    () =>
      Effect.andThen(
        inStateDir(opensNothing(privateMode)),
        inStateDir(opensNothing(unreadableMode)),
      ),
  )
})
