// What `tl account`'s production entry point, `productionAccount`, reads
// (dogfood-40b1 ruling 5; review mxmmlu4z-2f4wyc F4; new behavior). This
// file replaces the modules production takes a lock, a ledger, a client
// home and a worktree read from with their real functions behind a
// recorder, as production-task-ruling-reads.test.ts does for node:fs, and
// runs the account over an open session: none of them is called; the log
// is opened through `openLogReader`, which shows the recorder sees
// production; and every git command runs in the repository's common
// directory, which is also its `GIT_DIR` and `GIT_WORK_TREE`, so no
// worktree is read, with lazy fetching and replacements off (F1, F2). A
// read put into `productionAccount` directly, of a lock, a ledger, a
// client home or the worktree, fails here. Counterexamples: any such read;
// git run in the worktree.
import { describe, expect, it } from "@effect/vitest"
import type * as EffectModules from "effect"
import { Effect, Option } from "effect"
import { vi } from "vitest"
import { productionAccount } from "../../src/program/production-account.ts"
import {
  type AccountState,
  implementedEvents,
  logged,
  withAccountState,
} from "../facade/account-cli-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"

// Built in `vi.hoisted`, which runs before the file's imports, so each
// mock's factory hands Effect's modules to the recorder.
const recorder = vi.hoisted(() => {
  /** Each recorded call: the function's name and its first argument. */
  const store: { calls: ReadonlyArray<readonly [string, unknown]> } = {
    calls: [],
  }
  /**
   * `module` with each function in `names` behind the recorder, built with
   * Effect's modules `effect`.
   */
  const wrapped = (
    effect: typeof EffectModules,
    module: Record<string, unknown>,
    names: ReadonlyArray<string>,
  ): Record<string, unknown> => {
    const { Array: Arr, Predicate } = effect
    /** Function `name` of `module`, noting each call. */
    const spied =
      (name: string) =>
      (...args: Array<unknown>): unknown => {
        const call: readonly [string, unknown] = [name, args[0]]
        store.calls = Arr.append(store.calls, call)
        const original = module[name]
        return Predicate.isFunction(original)
          ? Reflect.apply(original, undefined, args)
          : undefined
      }
    const spies = Object.fromEntries(names.map((name) => [name, spied(name)]))
    return { ...module, ...spies }
  }
  /** Forgets every recorded call. */
  const forget = () => {
    store.calls = []
  }
  return { store, wrapped, forget }
})

vi.mock("../../src/runtime/git.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, ["startGit", "startGitBytes"]),
    ),
  ),
)
vi.mock("../../src/runtime/project-lock.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, ["tryLock", "tryLockWith"]),
    ),
  ),
)
vi.mock("../../src/runtime/ledger-sqlite.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, ["openLedger", "openLedgerWith"]),
    ),
  ),
)
vi.mock("../../src/runtime/state-read.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, [
        "openLogReader",
        "openLedgerReader",
        "openLedgerReading",
      ]),
    ),
  ),
)
vi.mock("../../src/program/codex-home.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, [
        "codexHomePaths",
        "codexLoginCommand",
        "preparedCodexHome",
        "preparedCodexHomeWith",
      ]),
    ),
  ),
)
vi.mock("../../src/program/codex-home-judged.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, [
        "judgedCodexHome",
        "codexHomeJudgedOf",
      ]),
    ),
  ),
)
vi.mock("../../src/program/claude-profile.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, [
        "claudeSettingsPath",
        "claudeReviewSettingsPath",
        "publishClaudeReviewProfile",
        "publishClaudeProfileWith",
      ]),
    ),
  ),
)
vi.mock("../../src/runtime/file-walk.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, ["walkFiles"]),
    ),
  ),
)
vi.mock("../../src/runtime/file-presence.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, [
        "inspectPath",
        "inspectPathWith",
        "regularFilePresent",
      ]),
    ),
  ),
)
vi.mock("../../src/runtime/regular-file-read.ts", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) =>
      recorder.wrapped(effect, module, [
        "readRegularFile",
        "readRegularFileThrough",
        "readRegularFileWithin",
      ]),
    ),
  ),
)

/** The functions the account may call: the log's read and its git. */
const allowed = new Set(["openLogReader", "startGitBytes"])

/** The recorded calls of the functions named `name`'s first arguments. */
const argumentsOf = (name: string) =>
  recorder.store.calls.flatMap(([called, first]) =>
    called === name ? [first] : [],
  )

/** The recorded calls of anything but the allowed functions. */
const forbiddenCalls = () =>
  recorder.store.calls.filter(([called]) => !allowed.has(called))

/** What every account git command must run with, in `commonDir`. */
const pinnedTo = (commonDir: string) => ({
  cwd: commonDir,
  env: {
    GIT_DIR: commonDir,
    GIT_COMMON_DIR: commonDir,
    GIT_WORK_TREE: commonDir,
    GIT_NO_LAZY_FETCH: "1",
    GIT_NO_REPLACE_OBJECTS: "1",
  },
})

const readsOnlyLogAndGit = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, implementedEvents(state))
    recorder.forget()
    const built = yield* Effect.scoped(
      productionAccount(state.config, Option.none()),
    )
    expect(built.complete).toBe(true)
    expect(forbiddenCalls()).toEqual([])
    expect(argumentsOf("openLogReader")).toEqual([
      `${state.stateDir}/log.sqlite`,
    ])
    const runs = argumentsOf("startGitBytes")
    expect(runs.length).toBeGreaterThan(0)
    for (const run of runs)
      expect(run).toMatchObject(pinnedTo(`${state.repo}/.git`))
  })

describe("tl account's production reads", () => {
  it.live(
    "calls no lock, ledger, client home or worktree read",
    () => withAccountState(readsOnlyLogAndGit),
    endToEndMillis,
  )
})
