// Removing a launch's temporary directory (dogfood-11 ruling 8; design
// A8, CVE-2022-21658): `shutil.rmtree` never follows a link, whether one
// was planted before the removal or an escaped writer swaps a
// subdirectory for one during it, and the program removes nothing when
// the interpreter's `rmtree` does not avoid symlink attacks.
//
// The escaped writer's swap is placed at a known point of the walk
// (review finding F8; correction 2, finding F5), so no run depends on
// which process the machine schedules first. The removal runs the
// production program on macOS's own Python and its real `shutil.rmtree`,
// through a stand-in interpreter that only wraps `os.unlink` after
// `shutil` is imported (so `avoids_symlink_attacks` is computed on the
// real functions): when the remover is about to unlink the file `gate`
// inside the contested directory `sub`, holding `sub`'s descriptor, it
// marks `reached` and waits for `swapped`. The test, which is the
// writer, then renames `sub` aside, puts a link to the sentinel in its
// place, and marks `swapped`. The remover goes on: it empties the
// directory it holds, now `sub-aside`, through that descriptor, and its
// `rmdir` of `sub` meets the link and fails with `NotADirectoryError`;
// nothing follows the link. Each run requires that failure, an empty
// `sub-aside`, the link still there, and the sentinel's one file intact.
// The coordinator's `/bin/rm -rf` reproduction lost the sentinel within
// 10 runs; this test records {@link raceIterations}.
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect, Schema } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  diagnosticLimitBytes,
  removeTreeWith,
  systemPython,
  type TreeRemoval,
  TreeRemovalFailed,
  TreeRemovalSkipped,
  TreeRemoved,
} from "../../src/runtime/remove-tree.ts"

/** The removal runs with the writer's swap: twice the iterations the `/bin/rm` reproduction needed. */
const raceIterations = 20

/** Directories in a tree, each with {@link filesPerDirectory} files. */
const directoriesPerTree = 10

/** Files in each directory of a tree. */
const filesPerDirectory = 25

/** Files in the contested directory besides `gate`, so the remover has work left in it after the swap. */
const contestedFiles = 50

/** How often the test looks for the remover's `reached` mark, in milliseconds. */
const pollMillis = 5

/** How many looks before the remover counts as never reaching `gate`. */
const pollLimit = 2000

/** The bound on each test here, in milliseconds. */
const testMillis = 120_000

const removeTree = removeTreeWith(systemPython)

/** A fresh root holding a sentinel directory with one file that must survive. */
const rootWithSentinel = () => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-remove-`))
  mkdirSync(`${root}/sentinel`)
  writeFileSync(`${root}/sentinel/keep`, "keep")
  return root
}

/** A tree at `path` with many directories and files. */
const plantTree = (path: string) => {
  mkdirSync(path)
  for (let directory = 0; directory < directoriesPerTree; directory += 1) {
    mkdirSync(`${path}/d${String(directory)}`)
    for (let file = 0; file < filesPerDirectory; file += 1)
      writeFileSync(`${path}/d${String(directory)}/f${String(file)}`, "x")
  }
  mkdirSync(`${path}/sub`)
}

/** A tree at `path` as {@link plantTree} makes it, whose `sub` holds files and the file `gate`. */
const plantContestedTree = (path: string) => {
  plantTree(path)
  for (let file = 0; file < contestedFiles; file += 1)
    writeFileSync(`${path}/sub/f${String(file)}`, "x")
  writeFileSync(`${path}/sub/gate`, "x")
}

/** The seconds the paused remover waits for `swapped` before it goes on regardless, so it never outlives a failed test. */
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
    '        while not os.path.exists(os.path.join(marks, "swapped")) and time.time() < deadline:',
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
    `leaves the sentinel while an escaped writer swaps a subdirectory for a link to it, ${String(raceIterations)} runs`,
    () => racedRemovals,
    testMillis,
  )

  it.live(
    "reports a failed removal on one line, a traceback's line breaks made spaces (review finding F7)",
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

/** Waits until the file `path` exists, looking every {@link pollMillis}; dies after {@link pollLimit} looks. */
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

/** What one swapped removal left: its outcome and what the test reads of the tree and the sentinel after it. */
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

/** The reason a failed removal gives, empty for any other outcome. */
const failureReason = (removal: TreeRemoval): string =>
  Schema.is(TreeRemovalFailed)(removal) ? removal.reason : ""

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

/** Node's `execFile` default output limit, 1 MiB, past which it sends SIGTERM (correction 4, finding F2). */
const execFileDefaultLimit = 1024 * 1024

/** Bytes the loud stand-in prints on each of stdout and stderr: three times the old limit. */
const loudBytes = 3 * execFileDefaultLimit

/**
 * A stand-in interpreter that prints {@link loudBytes} on stdout and on
 * stderr, then, if it was not signaled, marks `finished` and exits with
 * `exitCode` (correction 4, finding F2).
 */
const loudInterpreter = (root: string, exitCode: number) => {
  const path = `${root}/python-loud-${String(exitCode)}`
  writeFileSync(
    path,
    [
      "#!/bin/sh",
      `/usr/bin/python3 -I -c 'import sys; sys.stdout.write("o" * ${String(loudBytes)}); sys.stdout.flush(); sys.stderr.write("e" * ${String(loudBytes)})'`,
      `echo done > '${root}/finished'`,
      `exit ${String(exitCode)}`,
      "",
    ].join("\n"),
  )
  chmodSync(path, 0o755)
  return path
}

describe("a removal that prints more than execFile's old limit (correction 4, finding F2)", () => {
  it.live(
    "is not signaled: it runs to its own exit 0 and is reported removed",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        expect(
          yield* removeTreeWith(loudInterpreter(root, 0))(`${root}/tree`),
        ).toEqual(new TreeRemoved())
        expect(readFileSync(`${root}/finished`, "utf8")).toBe("done\n")
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.live(
    "keeps a bounded prefix of its diagnostics when it fails, with its own exit code",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        const removal = yield* removeTreeWith(loudInterpreter(root, 1))(
          `${root}/tree`,
        )
        expect(readFileSync(`${root}/finished`, "utf8")).toBe("done\n")
        expect(failureReason(removal)).toBe(
          `1: ${"e".repeat(diagnosticLimitBytes)}`,
        )
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.live(
    "reports an interpreter that cannot start as a failure",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        const removal = yield* removeTreeWith(`${root}/no-such-interpreter`)(
          `${root}/tree`,
        )
        expect(failureReason(removal)).toContain(
          "the interpreter did not start",
        )
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )
})

describe("the removal program without the guarantee (ruling 8)", () => {
  /**
   * A stand-in interpreter: macOS's Python, with
   * `shutil.rmtree.avoids_symlink_attacks` set false before the program
   * runs, given the program's own arguments.
   */
  const standIn = (root: string) => {
    const path = `${root}/python-stand-in`
    writeFileSync(
      path,
      [
        "#!/bin/sh",
        "exec /usr/bin/python3 -I -c 'import shutil, sys; shutil.rmtree.avoids_symlink_attacks = False; " +
          'program = sys.argv[1]; sys.argv = sys.argv[:1] + sys.argv[2:]; exec(program)\' "$3" "$4"',
        "",
      ].join("\n"),
    )
    chmodSync(path, 0o755)
    return path
  }

  it.live(
    "removes nothing and reports it skipped",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        plantTree(`${root}/tree`)
        expect(yield* removeTreeWith(standIn(root))(`${root}/tree`)).toEqual(
          new TreeRemovalSkipped(),
        )
        expect(existsSync(`${root}/tree/d0/f0`)).toBe(true)
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.live(
    "while the real interpreter removes the same tree",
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
})
