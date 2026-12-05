// `task ruling add`'s reads of its task file through the production entry
// point, `productionAddTaskRuling` (finding F1 of review mxalsemq-oobj49):
// the check made before the target is settled reads no byte, so with the
// project lock held the command fails with `LockHeld` having read nothing,
// and a ruling that succeeds reads the task file exactly once, under the
// lock. The reads are seen in both phases, before the lock and under it
// (review mxam4umw-8jtrin, F1): this file replaces node:fs with its real
// functions behind a recorder, as codex-home-unread.test.ts does, that
// notes the path of each descriptor `openSync` returns and, for every
// `readFileSync`, the path it reads: the one it is given, or the one its
// descriptor was opened on (review mxamg78u-xwka8m, F1), so a read of the
// task by name before the lock fails too. A read through Bun's own
// `Bun.file` is outside node:fs and not seen here.
import { describe, expect, it } from "@effect/vitest"
import type * as EffectModules from "effect"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { existsSync, realpathSync } from "node:fs"
import { vi } from "vitest"
import { LockHeld, TaskRulingAdded } from "../../src/domain/events.ts"
import { TaskRulingId } from "../../src/domain/ids.ts"
import { productionAddTaskRuling } from "../../src/program/task-ruling.ts"
import { tryLock } from "../../src/runtime/project-lock.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { loggedEvents } from "./production-harness-ledger.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"

// Built in `vi.hoisted`, which runs before the file's imports, so the
// mock's factory hands Effect's modules to the recorder.
const recorder = vi.hoisted(() => {
  /** Each open descriptor's path, and each descriptor read's path, in order. */
  const store: {
    opened: ReadonlyMap<number, string>
    reads: ReadonlyArray<string>
  } = { opened: new Map(), reads: [] }
  /**
   * `module` with `openSync` and `readFileSync` behind the recorder, built
   * with Effect's modules `effect`.
   */
  const wrapped = (
    effect: typeof EffectModules,
    module: Record<string, unknown>,
  ): Record<string, unknown> => {
    const { Array: Arr, Option, Predicate } = effect
    /** The original function `name` of `module` called with `args`. */
    const called = (name: string, args: Array<unknown>): unknown => {
      const original = module[name]
      return Predicate.isFunction(original)
        ? Reflect.apply(original, undefined, args)
        : undefined
    }
    /** Notes that `descriptor` was opened on `path`. */
    const noteOpen = ([path, descriptor]: readonly [string, number]) => {
      store.opened = new Map([...store.opened, [descriptor, path]])
    }
    /** Notes a read of the file at `path`. */
    const noteRead = (path: string) => {
      store.reads = Arr.append(store.reads, path)
    }
    /** `openSync`, noting the descriptor it returns with its path. */
    const openRecorded = (...args: Array<unknown>): unknown => {
      const descriptor = called("openSync", args)
      Option.map(
        Option.all([
          Option.filter(Arr.head(args), Predicate.isString),
          Option.filter(Option.some(descriptor), Predicate.isNumber),
        ]),
        noteOpen,
      )
      return descriptor
    }
    /** The path `descriptor` was last opened on, if the recorder saw it. */
    const openedPath = (descriptor: number) =>
      Option.fromNullishOr(store.opened.get(descriptor))
    /** The path `readFileSync(target)` reads: `target`, or its descriptor's. */
    const readPath = (target: unknown) =>
      Predicate.isNumber(target)
        ? openedPath(target)
        : Option.filter(Option.some(target), Predicate.isString)
    /** `readFileSync`, noting the path it reads, by name or by descriptor. */
    const readRecorded = (...args: Array<unknown>): unknown => {
      Option.map(Option.flatMap(Arr.head(args), readPath), noteRead)
      return called("readFileSync", args)
    }
    return { ...module, openSync: openRecorded, readFileSync: readRecorded }
  }
  /** Forgets every recorded open and read. */
  const forget = () => {
    store.opened = new Map()
    store.reads = []
  }
  return { store, wrapped, forget }
})

vi.mock("node:fs", (importOriginal) =>
  importOriginal<Record<string, unknown>>().then((module) =>
    import("effect").then((effect) => recorder.wrapped(effect, module)),
  ),
)

/** The production `task ruling add` over `layout`, in its own scope. */
const ruling = (layout: Layout) =>
  Effect.scoped(
    productionAddTaskRuling(
      layout.configPath,
      {},
      {
        taskFile: layout.taskFile,
        text: "R.",
        supersedes: Option.none(),
        settles: [],
      },
    ),
  )

/** The real path of `read`, when it names a file that exists. */
const realRead = (read: string) =>
  existsSync(read) ? realpathSync(read) : read

/**
 * The recorded reads of the file at the real path `path`, by descriptor or
 * by any name that resolves to it, each as its real path.
 */
const readsOf = (path: string) =>
  Arr.filter(Arr.map(recorder.store.reads, realRead), (read) => read === path)

/** The task rulings in the layout's log. */
const rulingsOf = (layout: Layout) =>
  Effect.map(loggedEvents(layout), Arr.filter(Schema.is(TaskRulingAdded)))

/**
 * With another holder on the project lock, the command fails with
 * `LockHeld` and reads no byte of the valid task file, which the check
 * before the lock opened under the path filtered on; a read before the
 * lock is taken, through any inspection, fails here.
 */
const lockHeldReadsNothing = (layout: Layout) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* tryLock(`${layout.state}/lock.sqlite`)
      recorder.forget()
      const error = yield* Effect.flip(ruling(layout))
      expect(Schema.is(LockHeld)(error)).toBe(true)
      const taskPath = realpathSync(layout.taskFile)
      expect(Arr.fromIterable(recorder.store.opened.values())).toContain(
        taskPath,
      )
      expect(readsOf(taskPath)).toEqual([])
    }),
  )

/**
 * A ruling that succeeds reads the task file once, which also shows the
 * recorder sees the production read; a read before the lock and another
 * under it fails here.
 */
const addedReadsOnce = (layout: Layout) =>
  Effect.gen(function* () {
    recorder.forget()
    const added = yield* ruling(layout)
    expect(added.rulingId).toBe(TaskRulingId.make("T1"))
    expect(readsOf(added.taskPath)).toEqual([added.taskPath])
    expect(
      Arr.map(yield* rulingsOf(layout), (event) => event.rulingId),
    ).toEqual([TaskRulingId.make("T1")])
  })

describe("task ruling add's reads of its task file in production", () => {
  it.effect(
    "fails with LockHeld under a held lock, reading no byte of the task",
    () => withLayout(lockHeldReadsNothing),
    endToEndMillis,
  )
  it.effect(
    "reads the task file once, under the lock, when the ruling is added",
    () => withLayout(addedReadsOnce),
    endToEndMillis,
  )
})
