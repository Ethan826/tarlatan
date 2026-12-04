// The restore's HEAD pre-check and the results of its steps: a HEAD that is
// not the base is refused; an unremovable file gives `RestoreIncomplete`; a
// differing tree whose paths cannot be read, a setting that refuses the
// fresh snapshot, and a failed step beside a snapshot that cannot be taken
// give `RestoreUnverified`; and the steps are idempotent (C4).
// Split from restore.test.ts; its full header is in restore-exact.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import {
  Restored,
  RestoreIncomplete,
  RestoreUnverified,
} from "../../src/domain/restore.ts"
import { applyRestoreWith } from "../../src/program/restore.ts"
import { type RestoreTarget } from "../../src/program/restore-site.ts"
import { startGit } from "../../src/runtime/git.ts"
import { type StartGit } from "../../src/runtime/git-runners.ts"
import {
  emptyCommit,
  emptyHome,
  git,
  repositoryMillis,
} from "../runtime/git-repo.ts"
import { type Setting, snapshot } from "./snapshot-setting.ts"
import {
  apply,
  siteOf,
  top,
  targetNow,
  inSetting,
  refusedTouchingNothing,
  put,
} from "./restore-fixtures.ts"

/**
 * The target is the base; then an untracked file is written in `ro`,
 * which is made read-only, so `git clean` cannot remove it. Its mode is
 * restored afterwards so the directory can be removed.
 */
const unremovableReported = (setting: Setting) =>
  Effect.acquireUseRelease(
    Effect.gen(function* () {
      const target = yield* targetNow(setting)
      put(setting, "ro/new.txt", "cannot go\n")
      chmodSync(`${top(setting)}/ro`, 0o555)
      return target
    }),
    (target) => incompleteFor(setting, target),
    () =>
      Effect.sync(() => {
        chmodSync(`${top(setting)}/ro`, 0o755)
      }),
  )

/**
 * The restore is incomplete with `ro/new.txt`, and `git clean`'s failure is
 * among its messages.
 */
const incompleteFor = (setting: Setting, target: RestoreTarget) =>
  Effect.gen(function* () {
    const result = yield* apply(siteOf(setting), target)
    expect(result).toBeInstanceOf(RestoreIncomplete)
    const incomplete = Schema.is(RestoreIncomplete)(result)
      ? result
      : new RestoreIncomplete({ paths: [], messages: [] })
    expect(incomplete.paths).toEqual(["ro/new.txt"])
    expect(
      incomplete.messages.some((message) => message.includes("clean")),
    ).toBe(true)
  })

/** Real git, except that `git clean` exits 1 without running. */
const cleanFailing: StartGit = (invocation) =>
  invocation.args.includes("clean")
    ? Effect.succeed({
        exitCode: 1,
        stdout: "",
        stderr: "fatal: clean made to fail\n",
      })
    : startGit(invocation)

/**
 * Real git, except that `diff-tree` and `read-tree --reset` exit 128 without
 * running.
 */
const diffAndResetFailing: StartGit = (invocation) =>
  invocation.args.includes("diff-tree") ||
  (invocation.args.includes("read-tree") && invocation.args.includes("--reset"))
    ? Effect.succeed({
        exitCode: 128,
        stdout: "",
        stderr: "fatal: made to fail\n",
      })
    : startGit(invocation)

describe("the other pre-check and the steps' results", () => {
  it.effect(
    "a fresh tree that differs from the target, whose paths cannot be " +
      "read, gives RestoreUnverified with the diagnostic",
    inSetting((setting) =>
      Effect.gen(function* () {
        put(setting, "a.txt", "beta\n")
        const target = yield* targetNow(setting)
        put(setting, "a.txt", "gamma\n")
        const result = yield* applyRestoreWith(
          diffAndResetFailing,
          noAttributeAllowance,
        )(emptyHome)(siteOf(setting), target)
        expect(result).toBeInstanceOf(RestoreUnverified)
        const reason = Schema.is(RestoreUnverified)(result) ? result.reason : ""
        expect(reason).toContain("diff-tree")
        expect(reason).toContain("made to fail")
        expect(reason).toContain("read-tree --reset")
        expect(readFileSync(`${top(setting)}/a.txt`, "utf8")).toBe("gamma\n")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "precheckRestore refuses when HEAD is not the base, touching nothing",
    inSetting((setting) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        yield* emptyCommit(top(setting), "moved by the agent")
        const refusal = yield* refusedTouchingNothing(setting, target, [])
        expect(refusal.why).toContain("is not the session's base")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "an unremovable untracked file gives RestoreIncomplete with its " +
      "path, after the fresh snapshot",
    inSetting(unremovableReported, (owner) =>
      Effect.sync(() => {
        mkdirSync(`${owner}/ro`)
        writeFileSync(`${owner}/ro/keep.txt`, "kept\n")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a setting that makes the fresh snapshot refuse gives RestoreUnverified",
    inSetting((setting, dir) =>
      Effect.gen(function* () {
        put(setting, "t.txt", "line\n")
        const target = yield* targetNow(setting)
        yield* git(`${dir}/owner`, "config", "core.autocrlf", "true")
        rmSync(`${top(setting)}/t.txt`, { recursive: true, force: true })
        const result = yield* apply(siteOf(setting), target)
        expect(result).toBeInstanceOf(RestoreUnverified)
        expect(readFileSync(`${top(setting)}/t.txt`, "utf8")).toBe("line\r\n")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a failed step and a fresh snapshot that cannot be taken give " +
      "RestoreUnverified with both (review 2 F4)",
    inSetting((setting, dir) =>
      Effect.gen(function* () {
        put(setting, "t.txt", "line\n")
        const target = yield* targetNow(setting)
        yield* git(`${dir}/owner`, "config", "core.autocrlf", "true")
        rmSync(`${top(setting)}/t.txt`, { recursive: true, force: true })
        const result = yield* applyRestoreWith(
          cleanFailing,
          noAttributeAllowance,
        )(emptyHome)(siteOf(setting), target)
        expect(result).toBeInstanceOf(RestoreUnverified)
        const reason = Schema.is(RestoreUnverified)(result) ? result.reason : ""
        expect(reason).toContain("the fresh snapshot could not be taken")
        expect(reason).toContain("git clean -fd exited 1")
        expect(reason).toContain("clean made to fail")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "the steps are idempotent: after read-tree alone, and run twice, " +
      "both restore exactly (C4)",
    inSetting((setting) =>
      Effect.gen(function* () {
        put(setting, "a.txt", "beta\n")
        put(setting, "new.txt", "one\n")
        const target = yield* targetNow(setting)
        put(setting, "a.txt", "gamma\n")
        put(setting, "other.txt", "other\n")
        rmSync(`${top(setting)}/new.txt`, { recursive: true, force: true })
        yield* git(top(setting), "read-tree", "--reset", "-u", target.tree)
        expect(yield* apply(siteOf(setting), target)).toEqual(new Restored())
        expect(yield* apply(siteOf(setting), target)).toEqual(new Restored())
        expect(yield* snapshot(setting)).toBe(target.tree)
        expect(yield* git(top(setting), "rev-parse", "HEAD")).toBe(setting.base)
      }),
    ),
    repositoryMillis,
  )
})
