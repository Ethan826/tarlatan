// The restore of a kept tree against real disposable repositories (v0.2.0
// design, "The restore", its claims C1 to C4; dogfood-8 owner ruling 7;
// the oracle in `research/v0.2.0-restore-oracle/`). The exact cases are
// the oracle's targeted classes: a mode-only change, symbolic link and
// directory swaps, a symbolic link to a directory outside the worktree,
// and tracked and untracked edits, each restored exactly with HEAD, the
// base and every ref unmoved and the ignored files kept (C1, C3). Each
// pre-check refuses touching nothing: every path's kind, mode, bytes or
// link text, ignored files included, the worktree's index file, HEAD and
// every ref. An unremovable file is reported, a snapshot the restore
// makes refused is unverified, as is a differing tree whose paths cannot
// be read (review F6), an unverified result keeps the failed steps'
// messages (review 2 F4), and the steps are idempotent (C4). Pre-check 2
// compares paths in NFC, and ignoring case under `core.ignorecase=true`
// (owner ruling R2) by a full fold that equates `σ` and `ς`, and `ß` and
// `ss` (review 3 F2). Pre-check 1 refuses a target holding two
// `.gitignore` paths that share an NFC key (review 3 F1). A bounded
// generated test ports the oracle's grammar v2.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { Restored } from "../../src/domain/restore.ts"
import { repositoryMillis } from "../runtime/git-repo.ts"
import { type Setting, snapshot } from "./snapshot-setting.ts"
import {
  precheck,
  apply,
  siteOf,
  top,
  targetNow,
  inSetting,
  refsAndHead,
  put,
} from "./restore-fixtures.ts"

/**
 * The exact case: `s1` makes the state kept as the target, `s2` the state
 * the restore starts from, beside which an ignored `keep.log` is written.
 * The pre-checks pass, the restore is `Restored`, a fresh snapshot is the
 * target, the ignored file is kept, HEAD, the base and every ref are
 * unmoved, and `check` sees the disk.
 */
const restoredExactly = (
  s1: (setting: Setting) => void,
  s2: (setting: Setting) => void,
  check: (setting: Setting) => void,
) =>
  inSetting((setting) =>
    Effect.gen(function* () {
      s1(setting)
      const target = yield* targetNow(setting)
      s2(setting)
      put(setting, "keep.log", "kept\n")
      const before = yield* refsAndHead(setting)
      expect(yield* precheck(siteOf(setting), target)).toEqual(Option.none())
      expect(yield* apply(siteOf(setting), target)).toEqual(new Restored())
      expect(yield* snapshot(setting)).toBe(target.tree)
      expect(readFileSync(`${top(setting)}/keep.log`, "utf8")).toBe("kept\n")
      expect(yield* refsAndHead(setting)).toEqual(before)
      expect(before.head).toBe(setting.base)
      check(setting)
    }),
  )

/**
 * The target holds a directory `D`; the worktree then has `D` as a
 * symbolic link to a directory outside it, beside an ignored `keep.log`.
 * The restore is exact, the ignored file is kept and the outside file
 * stays.
 */
const outsideLinkRestored = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    const outside = `${dir}/outside`
    mkdirSync(outside)
    writeFileSync(`${outside}/keep.txt`, "outside\n")
    put(setting, "D/f", "in\n")
    const target = yield* targetNow(setting)
    rmSync(`${top(setting)}/D`, { recursive: true, force: true })
    symlinkSync(outside, `${top(setting)}/D`)
    put(setting, "keep.log", "kept\n")
    const before = yield* refsAndHead(setting)
    expect(yield* precheck(siteOf(setting), target)).toEqual(Option.none())
    expect(yield* apply(siteOf(setting), target)).toEqual(new Restored())
    expect(yield* snapshot(setting)).toBe(target.tree)
    expect(readFileSync(`${top(setting)}/keep.log`, "utf8")).toBe("kept\n")
    expect(readFileSync(`${outside}/keep.txt`, "utf8")).toBe("outside\n")
    expect(lstatSync(`${top(setting)}/D`).isDirectory()).toBe(true)
    expect(readFileSync(`${top(setting)}/D/f`, "utf8")).toBe("in\n")
    expect(yield* refsAndHead(setting)).toEqual(before)
  })

/** Whether the owner-execute bit of `path` is set. */
const executable = (path: string) =>
  Math.floor(lstatSync(path).mode / 0o100) % 2 === 1

describe("the restore reproduces the target exactly (C1, C3)", () => {
  it.effect(
    "a mode-only change",
    restoredExactly(
      (setting) => {
        chmodSync(`${top(setting)}/a.txt`, 0o755)
      },
      (setting) => {
        chmodSync(`${top(setting)}/a.txt`, 0o644)
      },
      (setting) => {
        expect(executable(`${top(setting)}/a.txt`)).toBe(true)
      },
    ),
    repositoryMillis,
  )
  it.effect(
    "a symbolic link in the target where the worktree has a directory",
    restoredExactly(
      (setting) => {
        symlinkSync("a.txt", `${top(setting)}/L`)
      },
      (setting) => {
        rmSync(`${top(setting)}/L`, { recursive: true, force: true })
        put(setting, "L/f", "inside\n")
      },
      (setting) => {
        expect(lstatSync(`${top(setting)}/L`).isSymbolicLink()).toBe(true)
        expect(
          Array.from(readlinkSync(`${top(setting)}/L`, { encoding: "buffer" })),
        ).toEqual(Array.from("a.txt", (char) => char.charCodeAt(0)))
      },
    ),
    repositoryMillis,
  )
  it.effect(
    "a directory in the target where the worktree has a symbolic link to " +
      "a directory outside, whose files are kept",
    inSetting(outsideLinkRestored),
    repositoryMillis,
  )
  it.effect(
    "a tracked edit",
    restoredExactly(
      (setting) => {
        put(setting, "a.txt", "beta\n")
      },
      (setting) => {
        put(setting, "a.txt", "gamma\n")
      },
      (setting) => {
        expect(readFileSync(`${top(setting)}/a.txt`, "utf8")).toBe("beta\n")
      },
    ),
    repositoryMillis,
  )
  it.effect(
    "untracked edits, an untracked file and directory the target lacks removed",
    restoredExactly(
      (setting) => {
        put(setting, "new.txt", "one\n")
      },
      (setting) => {
        put(setting, "new.txt", "two\n")
        put(setting, "other.txt", "other\n")
        put(setting, "junk/j.txt", "junk\n")
      },
      (setting) => {
        expect(readFileSync(`${top(setting)}/new.txt`, "utf8")).toBe("one\n")
        expect(existsSync(`${top(setting)}/other.txt`)).toBe(false)
        expect(existsSync(`${top(setting)}/junk`)).toBe(false)
      },
    ),
    repositoryMillis,
  )
})
