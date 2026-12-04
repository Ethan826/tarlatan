import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect, Schema } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import {
  removeTreeWith,
  type TreeRemoval,
  TreeRemovalFailed,
  TreeRemoved,
} from "../../src/runtime/remove-tree.ts"
import {
  testMillis,
  removeTree,
  rootWithSentinel,
  plantTree,
  failureReason,
} from "./remove-tree-fixtures.ts"

/** The removal runs with the writer's swap: twice the iterations the `/bin/rm`
 * reproduction needed. */
const raceIterations = 20

/** Files in the contested directory besides `gate`, so the remover has work
 * left in it after the swap. */
const contestedFiles = 50

/** How often the test looks for the remover's `reached` mark, in milliseconds.
 * */
const pollMillis = 5

/** How many looks before the remover counts as never reaching `gate`. */
const pollLimit = 2000

/** A tree at `path` as {@link plantTree} makes it, whose `sub` holds files and
 * the file `gate`. */
const plantContestedTree = (path: string) => {
  plantTree(path)
  for (let file = 0; file < contestedFiles; file += 1)
    writeFileSync(`${path}/sub/f${String(file)}`, "x")
  writeFileSync(`${path}/sub/gate`, "x")
}

/** The seconds the paused remover waits for `swapped` before it goes on
 * regardless, so it never outlives a failed test. */
const pauseLimitSeconds = 30

/**
 * A stand-in interpreter (see the module comment) whose remover pauses
 * at the unlink of `gate` until the mark `swapped` is in `marks`. It is
 * macOS's Python, given the production program and path as
 * {@link removeTreeWith} passes them (`-I -c <program> <path>`).
 */
const pausingInterpreter = (root: string, marks: string) => {
  const path = `${root}/python-pausing`
  const prelude = [
    "import os, shutil, sys, time",
    `marks = ${JSON.stringify(marks)}`,
    "unlinked = os.unlink",
    "def pausing_unlink(name, *args, **kwargs):",
    '    if name == "gate":',
    '        open(os.path.join(marks, "reached"), "w").close()',
    `        deadline = time.time() + ${String(pauseLimitSeconds)}`,
    '        while not os.path.exists(os.path.join(marks, "swapped")) and ' +
      "time.time() < deadline:",
    "            time.sleep(0.001)",
    "    return unlinked(name, *args, **kwargs)",
    "os.unlink = pausing_unlink",
    "program = sys.argv[1]",
    "sys.argv = sys.argv[:1] + sys.argv[2:]",
    "exec(program)",
  ].join("\n")
  writeFileSync(
    path,
    [
      "#!/bin/sh",
      `exec /usr/bin/python3 -I -c '${prelude}' "$3" "$4"`,
      "",
    ].join("\n"),
  )
  chmodSync(path, 0o755)
  return path
}

describe("removeTreeWith(/usr/bin/python3) (ruling 8)", () => {
  it.live(
    "removes a tree with no writer and no link",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        plantTree(`${root}/tree`)
        expect(yield* removeTree(`${root}/tree`)).toEqual(new TreeRemoved())
        expect(existsSync(`${root}/tree`)).toBe(false)
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.live(
    "leaves the sentinel behind a link planted in the tree",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        plantTree(`${root}/tree`)
        symlinkSync(`${root}/sentinel`, `${root}/tree/link`)
        symlinkSync(`${root}/sentinel/keep`, `${root}/tree/d0/file-link`)
        expect(yield* removeTree(`${root}/tree`)).toEqual(new TreeRemoved())
        expect(existsSync(`${root}/tree`)).toBe(false)
        expect(readFileSync(`${root}/sentinel/keep`, "utf8")).toBe("keep")
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.live(
    `leaves the sentinel while an escaped writer swaps a subdirectory for a ` +
      `link to it, ${String(raceIterations)} runs`,
    () => racedRemovals,
    testMillis,
  )

  it.live(
    "reports a failed removal on one line, a traceback's line breaks made " +
      "spaces (review finding F7)",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        plantTree(`${root}/tree`)
        chmodSync(`${root}/tree/d0`, 0o500)
        const removal = yield* removeTree(`${root}/tree`)
        chmodSync(`${root}/tree/d0`, 0o755)
        expect(Schema.is(TreeRemovalFailed)(removal)).toBe(true)
        const reason = Schema.is(TreeRemovalFailed)(removal)
          ? removal.reason
          : ""
        expect(reason).toContain("PermissionError")
        expect(reason.split("\n")).toHaveLength(1)
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )
})

/** Waits until the file `path` exists, looking every {@link pollMillis}; dies
 * after {@link pollLimit} looks. */
const awaitMark = (path: string, looks: number): Effect.Effect<void> =>
  Effect.suspend(() =>
    existsSync(path)
      ? Effect.void
      : looks >= pollLimit
        ? Effect.die(`the remover never wrote ${path}`)
        : Effect.andThen(
            Effect.sleep(Duration.millis(pollMillis)),
            awaitMark(path, looks + 1),
          ),
  )

/**
 * The escaped writer's swap, once the remover holds `sub` and is paused
 * at `gate`: `sub` renamed aside, a link to the sentinel in its place,
 * then the mark that lets the remover go on.
 */
const swapWhenReached = (root: string, tree: string, marks: string) =>
  Effect.andThen(
    awaitMark(`${marks}/reached`, 0),
    Effect.sync(() => {
      renameSync(`${tree}/sub`, `${tree}/sub-aside`)
      symlinkSync(`${root}/sentinel`, `${tree}/sub`)
      writeFileSync(`${marks}/swapped`, "")
    }),
  )

/** What one swapped removal left: its outcome and what the test reads of the
 * tree and the sentinel after it. */
interface SwappedRun {
  readonly removal: TreeRemoval
  readonly asideEntries: ReadonlyArray<string>
  readonly linkKept: boolean
  readonly sentinelEntries: ReadonlyArray<string>
  readonly kept: string
}

/** One removal of a fresh tree with the swap at the known point. */
const swappedRemoval = (root: string, iteration: number) =>
  Effect.gen(function* () {
    const tree = `${root}/tree-${String(iteration)}`
    const marks = `${root}/marks-${String(iteration)}`
    plantContestedTree(tree)
    mkdirSync(marks)
    const [removal] = yield* Effect.all(
      [
        removeTreeWith(pausingInterpreter(root, marks))(tree),
        swapWhenReached(root, tree, marks),
      ],
      { concurrency: 2 },
    )
    return {
      removal,
      asideEntries: readdirSync(`${tree}/sub-aside`),
      linkKept: lstatSync(`${tree}/sub`).isSymbolicLink(),
      sentinelEntries: readdirSync(`${root}/sentinel`),
      kept: readFileSync(`${root}/sentinel/keep`, "utf8"),
    } satisfies SwappedRun
  })

/**
 * {@link raceIterations} swapped removals, one after another, each
 * recorded and then each required to have failed at `rmdir` of the
 * link, emptied the directory it held, left the link, and left the
 * sentinel's one file intact.
 */
const racedRemovals = Effect.gen(function* () {
  const root = rootWithSentinel()
  const runs: Array<SwappedRun> = []
  for (let iteration = 0; iteration < raceIterations; iteration += 1)
    runs.push(yield* swappedRemoval(root, iteration))
  expect(runs).toHaveLength(raceIterations)
  for (const run of runs) {
    expect(Schema.is(TreeRemovalFailed)(run.removal)).toBe(true)
    expect(failureReason(run.removal)).toContain(
      "NotADirectoryError: [Errno 20] Not a directory:",
    )
    expect(failureReason(run.removal)).toContain("sub'")
    expect(run.asideEntries).toEqual([])
    expect(run.linkKept).toBe(true)
    expect(run.sentinelEntries).toEqual(["keep"])
    expect(run.kept).toBe("keep")
  }
  rmSync(root, { recursive: true, force: true })
})
