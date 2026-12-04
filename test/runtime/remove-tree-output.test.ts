// The removal program past `execFile`'s old output limit: it is not signaled,
// keeps a bounded prefix of a failure, and reports a missing interpreter. Also
// an interpreter without the symlink-attack guarantee (ruling 8), which
// removes nothing and reports it skipped, against the real one.
// Split from remove-tree.test.ts; its full header is in remove-tree.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  chmodSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import {
  diagnosticLimitBytes,
  removeTreeWith,
  TreeRemovalSkipped,
  TreeRemoved,
} from "../../src/runtime/remove-tree.ts"
import {
  testMillis,
  removeTree,
  rootWithSentinel,
  plantTree,
  failureReason,
} from "./remove-tree-fixtures.ts"

/** Node's `execFile` default output limit, 1 MiB, past which it sends SIGTERM
 * (correction 4, finding F2). */
const execFileDefaultLimit = 1024 * 1024

/** Bytes the loud stand-in prints on each of stdout and stderr: three times the
 * old limit. */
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
      `/usr/bin/python3 -I -c 'import sys; sys.stdout.write("o" * ` +
        `${String(loudBytes)}); sys.stdout.flush(); ` +
        `sys.stderr.write("e" * ${String(loudBytes)})'`,
      `echo done > '${root}/finished'`,
      `exit ${String(exitCode)}`,
      "",
    ].join("\n"),
  )
  chmodSync(path, 0o755)
  return path
}

describe(
  "a removal that prints more than execFile's old limit (correction " +
    "4, finding F2)",
  () => {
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
      "keeps a bounded prefix of its diagnostics when it fails, with its own " +
        "exit code",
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
  },
)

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
        "exec /usr/bin/python3 -I -c 'import shutil, sys; " +
          "shutil.rmtree.avoids_symlink_attacks = False; " +
          "program = sys.argv[1]; sys.argv = sys.argv[:1] + sys.argv[2:]; " +
          'exec(program)\' "$3" "$4"',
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
