// Dogfood-49b2 test fact 3 (task review F6): `bun run recursion` takes the
// approvals manifest only from TARLATAN_RECURSION_APPROVALS and fails
// closed. Unset or empty, the script stops before the audit with a message
// naming the variable; a missing file, an unreadable file or malformed JSON
// fails the audit (exit 2); a valid empty manifest outside the worktree, at
// a path with a space in it, passes over the whole of src/ (exit 0, no
// approvals). Counterexamples: a default manifest used when the variable is
// unset or empty, or a path with a space split into two arguments.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { chmodSync, readFileSync, writeFileSync } from "node:fs"
import {
  type Run,
  approvalsVariable,
  describeRun,
  emptyManifest,
  repositoryRoot,
  runBun,
  runTimeout,
  withDirectory,
} from "./recursion-run.ts"

/** Runs `bun run recursion` at the root with `extra` in its environment. */
const recursion = (extra: Readonly<Record<string, string>>): Run =>
  runBun(["run", "recursion"], repositoryRoot, extra)

/** Runs the script with the variable naming `file`. */
const recursionWith = (file: string): Run =>
  recursion({ [approvalsVariable]: file })

/**
 * The script's run with the variable naming `approvals.json` in a new
 * directory, after `prepare` has made that file.
 */
const withManifest = (
  prefix: string,
  prepare: (file: string) => void,
): Effect.Effect<Run> =>
  withDirectory(prefix, (directory) =>
    Effect.sync(() => {
      const file = `${directory}/approvals.json`
      prepare(file)
      return recursionWith(file)
    }),
  )

/**
 * What package.json's `recursion` script must hold (task ruling 3): the
 * variable with `:?`, so an unset or empty value stops the shell, the
 * scan floor and both named files.
 */
const scriptParts = [
  `\${${approvalsVariable}:?`,
  "--root . --source-root src",
  "--min-files 600",
  "--expect-file src/facade/main.ts",
  "--expect-file src/domain/protected-names.ts",
]

/** Makes no file. */
const nothing = (): void => undefined

/** Writes the empty manifest. */
const valid = (file: string): void => {
  writeFileSync(file, emptyManifest)
}

/** Writes the empty manifest and takes away every permission on it. */
const unreadable = (file: string): void => {
  valid(file)
  chmodSync(file, 0o000)
}

/** Writes a manifest that is not JSON. */
const malformed = (file: string): void => {
  writeFileSync(file, "{")
}

/** The shell stopped the script, naming the variable, before the audit. */
const expectStopped = (result: Run): void => {
  expect(result.status, describeRun(result)).not.toBe(0)
  expect(result.stderr).toContain(approvalsVariable)
  expect(result.stdout).toBeTypeOf("string")
  expect(result.stdout).not.toContain('"outcome"')
}

/** The audit ran and refused its input (exit 2). */
const expectInvalid = (result: Run): void => {
  expect(result.status, describeRun(result)).toBe(2)
  expect(result.stdout).toContain('"outcome":"invalid"')
}

/** The audit passed with no approvals. */
const expectPassed = (result: Run): void => {
  expect(result.status, describeRun(result)).toBe(0)
  expect(result.stdout).toContain('"outcome":"pass"')
  expect(result.stdout).toContain('"approvalCount":0')
}

/** The audit refused malformed JSON. */
const expectMalformed = (result: Run): void => {
  expectInvalid(result)
  expect(result.stdout).toContain("invalid-approvals-json")
}

/** Runs the script on a manifest `prepare` makes; `check` judges the run. */
const scriptOn = (
  prefix: string,
  prepare: (file: string) => void,
  check: (result: Run) => void,
): Effect.Effect<void> => Effect.map(withManifest(prefix, prepare), check)

/** A spawn failure identifies the missing working directory. */
const expectMissingDirectory = (directory: string): Effect.Effect<void> =>
  Effect.sync(() => {
    const result = runBun(["--version"], `${directory}/missing`, {})
    const diagnosis = describeRun(result)
    expect(result.status, describeRun(result)).toBeNull()
    expect(diagnosis).toContain("ENOENT")
    expect(diagnosis).toContain('"signal":')
    expect(diagnosis).toContain('"stderr":')
    expect(diagnosis).toContain('"stderr":null')
  })

describe("recursion subprocess diagnostics", () => {
  it(
    "captures a complete 16 MiB report",
    () => {
      const bytes = 16 * 1024 * 1024
      const result = runBun(
        ["-e", `process.stdout.write("x".repeat(${String(bytes)}))`],
        repositoryRoot,
        {},
      )
      expect(result.status, describeRun(result)).toBe(0)
      expect(result.stdout?.length).toBe(bytes)
      expect(describeRun(result).length).toBeLessThan(1024)
    },
    runTimeout,
  )

  it.effect(
    "names a subprocess error when the working directory is missing",
    () => withDirectory("tl-recursion-", expectMissingDirectory),
    runTimeout,
  )
})

describe("bun run recursion fails closed (dogfood-49b2 fact 3)", () => {
  it("takes the manifest from the variable, with the floor and files", () => {
    const text = readFileSync(`${repositoryRoot}/package.json`, "utf8")
    expect(scriptParts.filter((part) => !text.includes(part))).toEqual([])
  })

  it(
    "stops, naming the variable, when it is unset",
    () => {
      expectStopped(recursion({}))
    },
    runTimeout,
  )

  it(
    "stops, naming the variable, when it is empty",
    () => {
      expectStopped(recursion({ [approvalsVariable]: "" }))
    },
    runTimeout,
  )

  it.effect(
    "fails when the variable names a missing file",
    () => scriptOn("tl-recursion-", nothing, expectInvalid),
    runTimeout,
  )

  it.effect(
    "fails when the manifest is unreadable",
    () => scriptOn("tl-recursion-", unreadable, expectInvalid),
    runTimeout,
  )

  it.effect(
    "fails when the manifest is malformed JSON",
    () => scriptOn("tl-recursion-", malformed, expectMalformed),
    runTimeout,
  )

  it.effect(
    "passes with an empty manifest at a path with a space in it",
    () => scriptOn("tl recursion ", valid, expectPassed),
    runTimeout,
  )
})
