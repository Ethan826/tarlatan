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
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attributes.ts"
import { Revision } from "../../src/domain/ids.ts"
import {
  Restored,
  RestoreIncomplete,
  RestoreRefused,
  RestoreUnverified,
} from "../../src/domain/restore.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  applyRestoreWith,
  precheckRestoreWith,
  type RestoreSite,
  type RestoreTarget,
} from "../../src/program/restore.ts"
import { startGit, type StartGit } from "../../src/runtime/git.ts"
import {
  excludePath,
  readExcludeDigest,
} from "../../src/runtime/snapshot-refs.ts"
import {
  emptyCommit,
  emptyHome,
  git,
  repositoryMillis,
  withRepo,
} from "../runtime/git-repo.ts"
import { type Setting, snapshot, supervisor } from "./snapshot-setting.ts"

const precheck = precheckRestoreWith(startGit, noAttributeAllowance)(emptyHome)
const apply = applyRestoreWith(startGit, noAttributeAllowance)(emptyHome)

/** The ignore rules every setting's base commits. */
const ignoreRules = "*.log\nbuild/\n"

/** The restore's site for a setting: its worktree, its base and its state directory. */
const siteOf = (setting: Setting): RestoreSite => ({
  worktree: setting.identity,
  base: setting.base,
  stateDir: setting.state,
})

/** The worktree's top level. */
const top = (setting: Setting) => setting.identity.path

/** The target as a kept snapshot would record it now: the snapshot's tree and the digest of `info/exclude`. */
const targetNow = (setting: Setting) =>
  Effect.gen(function* () {
    const tree = yield* snapshot(setting)
    const excludeDigest = Sha256.make(
      yield* readExcludeDigest(setting.identity.commonDir),
    )
    return { tree, excludeDigest } satisfies RestoreTarget
  })

/**
 * A setting whose base commits `.gitignore` with {@link ignoreRules},
 * the supervisor fixtures (`a.txt`, `run.sh`, `link`) and whatever
 * `prepare` stages in the owner's repository first.
 */
const inSetting =
  <A, E>(
    use: (setting: Setting, dir: string) => Effect.Effect<A, E>,
    prepare: (owner: string) => Effect.Effect<unknown, unknown> = () =>
      Effect.void,
  ) =>
  () =>
    withRepo((dir, owner) =>
      Effect.gen(function* () {
        writeFileSync(`${owner}/.gitignore`, ignoreRules)
        yield* prepare(owner)
        return yield* use(yield* supervisor(dir, owner), dir)
      }),
    )

/** The names in the directory at `path`, in order. */
const sortedNames = (path: string): ReadonlyArray<string> => {
  const names: ReadonlyArray<string> = readdirSync(path)
  return Arr.sort(names, Str.Order)
}

/** Every entry under `root`, `.git` left out, as `path kind mode content`, in name order; links are not followed. */
const walk = (root: string, relative: string): ReadonlyArray<string> =>
  Arr.flatMap(
    sortedNames(relative === "" ? root : `${root}/${relative}`),
    (name) => {
      const path = relative === "" ? name : `${relative}/${name}`
      if (path === ".git") return []
      const full = `${root}/${path}`
      const stat = lstatSync(full)
      const mode = (stat.mode % 0o1000).toString(8)
      if (stat.isSymbolicLink())
        return [
          `${path} link ${Array.from(readlinkSync(full, { encoding: "buffer" })).join(",")}`,
        ]
      if (stat.isDirectory())
        return [`${path} dir ${mode}`, ...walk(root, path)]
      return [
        `${path} file ${mode} ${Array.from(readFileSync(full)).join(",")}`,
      ]
    },
  )

/** HEAD and every ref of the repository: what never moves. */
const refsAndHead = (setting: Setting) =>
  Effect.all({
    head: git(top(setting), "rev-parse", "HEAD"),
    refs: git(top(setting), "for-each-ref"),
  })

/** What "touching nothing" compares: every path, the worktree's index file, HEAD and every ref. */
const fingerprint = (setting: Setting) =>
  Effect.map(refsAndHead(setting), (moved) => ({
    ...moved,
    paths: walk(top(setting), ""),
    index: Array.from(readFileSync(`${setting.identity.gitDir}/index`)).join(
      ",",
    ),
  }))

/** Runs the pre-checks and requires a refusal with exactly `paths`, touching nothing; returns the refusal. */
const refusedTouchingNothing = (
  setting: Setting,
  target: RestoreTarget,
  paths: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const before = yield* fingerprint(setting)
    const verdict = yield* precheck(siteOf(setting), target)
    expect(yield* fingerprint(setting)).toEqual(before)
    const refusal = yield* Effect.fromOption(verdict)
    expect(refusal).toBeInstanceOf(RestoreRefused)
    expect(refusal.paths).toEqual(paths)
    return refusal
  })

/** Writes `text` at `path` under the worktree, making its one parent directory when missing. */
const put = (setting: Setting, path: string, text: string) => {
  const parts = path.split("/")
  if (parts.length > 1 && !existsSync(`${top(setting)}/${parts[0] ?? ""}`))
    mkdirSync(`${top(setting)}/${parts[0] ?? ""}`)
  writeFileSync(`${top(setting)}/${path}`, text)
}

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

/** The restore is incomplete with `ro/new.txt`, and `git clean`'s failure is among its messages. */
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

/**
 * With `core.ignorecase=true`, the target holds a file `targetName`; the
 * worktree then holds an ignored `<ignoredDir>/keep.log` instead, a name
 * Unicode case folding equates with `targetName` and lowercasing does not.
 * Pre-check 2 refuses, touching nothing, and the ignored file stays.
 */
const foldedCollisionRefused =
  (targetName: string, ignoredDir: string) => (setting: Setting, dir: string) =>
    Effect.gen(function* () {
      yield* git(`${dir}/owner`, "config", "core.ignorecase", "true")
      put(setting, targetName, "file\n")
      const target = yield* targetNow(setting)
      rmSync(`${top(setting)}/${targetName}`, { recursive: true, force: true })
      put(setting, `${ignoredDir}/keep.log`, "ignored\n")
      const refusal = yield* refusedTouchingNothing(setting, target, [
        `${ignoredDir}/keep.log`,
      ])
      expect(refusal.why).toContain("collides")
      expect(
        readFileSync(`${top(setting)}/${ignoredDir}/keep.log`, "utf8"),
      ).toBe("ignored\n")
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
    "a directory in the target where the worktree has a symbolic link to a directory outside, whose files are kept",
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

describe("pre-check 1, the ignore sources, refuses touching nothing", () => {
  it.effect(
    "a .gitignore that differs from the target's",
    inSetting((setting) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        put(setting, ".gitignore", `${ignoreRules}b\n`)
        const refusal = yield* refusedTouchingNothing(setting, target, [
          ".gitignore",
        ])
        expect(refusal.why).toContain(".gitignore differs")
      }),
    ),
    repositoryMillis,
  )

  it.effect(
    "a changed .git/info/exclude",
    inSetting((setting) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        const path = excludePath(setting.identity.commonDir)
        const before = existsSync(path) ? readFileSync(path, "utf8") : ""
        writeFileSync(path, `${before}*.tmp\n`)
        const refusal = yield* refusedTouchingNothing(setting, target, [
          ".git/info/exclude",
        ])
        expect(refusal.why).toContain("info/exclude")
      }),
    ),
    repositoryMillis,
  )

  it.effect(
    "a .gitignore that is itself ignored",
    inSetting((setting) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        put(setting, "build/.gitignore", "*.tmp\n")
        const refusal = yield* refusedTouchingNothing(setting, target, [
          "build/.gitignore",
        ])
        expect(refusal.why).toContain("itself ignored")
      }),
    ),
    repositoryMillis,
  )

  it.effect(
    "core.excludesFile set in the repository's config",
    inSetting((setting, dir) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        writeFileSync(`${dir}/excludes`, "*.tmp\n")
        yield* git(
          `${dir}/owner`,
          "config",
          "core.excludesFile",
          `${dir}/excludes`,
        )
        const refusal = yield* refusedTouchingNothing(setting, target, [
          "core.excludesFile",
        ])
        expect(refusal.why).toContain("core.excludesFile")
      }),
    ),
    repositoryMillis,
  )
})

describe("pre-check 2, an ignored file colliding with the target, refuses touching nothing", () => {
  it.effect(
    "an ignored file inside a directory the target has as a file",
    inSetting((setting) =>
      Effect.gen(function* () {
        put(setting, "e", "file\n")
        const target = yield* targetNow(setting)
        rmSync(`${top(setting)}/e`, { recursive: true, force: true })
        put(setting, "e/k.log", "ignored\n")
        const refusal = yield* refusedTouchingNothing(setting, target, [
          "e/k.log",
        ])
        expect(refusal.why).toContain("collides")
      }),
    ),
    repositoryMillis,
  )

  it.effect(
    "an ignored file whose own path the target has",
    inSetting(
      (setting) =>
        Effect.gen(function* () {
          const target = yield* targetNow(setting)
          yield* git(top(setting), "rm", "--cached", "--quiet", "k.log")
          yield* refusedTouchingNothing(setting, target, ["k.log"])
        }),
      (owner) =>
        Effect.gen(function* () {
          writeFileSync(`${owner}/k.log`, "tracked though ignored\n")
          yield* git(owner, "add", "-f", "k.log")
        }),
    ),
    repositoryMillis,
  )

  it.effect(
    "an ignored file e where the target has e/z",
    inSetting(
      (setting) =>
        Effect.gen(function* () {
          const target = yield* targetNow(setting)
          rmSync(`${top(setting)}/e`, { recursive: true, force: true })
          put(setting, "e", "now a file\n")
          yield* refusedTouchingNothing(setting, target, ["e"])
        }),
      (owner) =>
        Effect.gen(function* () {
          writeFileSync(`${owner}/.gitignore`, `${ignoreRules}e\n`)
          mkdirSync(`${owner}/e`)
          writeFileSync(`${owner}/e/z`, "z\n")
          yield* git(owner, "add", "-f", "e/z")
        }),
    ),
    repositoryMillis,
  )
})

describe("pre-check 2 under core.ignorecase=true compares paths ignoring case (owner ruling R2)", () => {
  it.effect(
    "an ignored E/keep.log where the target has a file e",
    inSetting((setting, dir) =>
      Effect.gen(function* () {
        yield* git(`${dir}/owner`, "config", "core.ignorecase", "true")
        put(setting, "e", "file\n")
        const target = yield* targetNow(setting)
        rmSync(`${top(setting)}/e`, { recursive: true, force: true })
        put(setting, "E/keep.log", "ignored\n")
        const refusal = yield* refusedTouchingNothing(setting, target, [
          "E/keep.log",
        ])
        expect(refusal.why).toContain("collides")
        expect(readFileSync(`${top(setting)}/E/keep.log`, "utf8")).toBe(
          "ignored\n",
        )
      }),
    ),
    repositoryMillis,
  )

  it.effect(
    "an ignored ς/keep.log where the target has a file σ, which lowercasing keeps apart (review 3 F2)",
    inSetting(foldedCollisionRefused("σ", "ς")),
    repositoryMillis,
  )

  it.effect(
    "an ignored ß/keep.log where the target has a file ss, which lowercasing keeps apart (review 3 F2)",
    inSetting(foldedCollisionRefused("ss", "ß")),
    repositoryMillis,
  )
})

/** `é` composed: U+00E9. */
const composedE = "é"

/** `é` decomposed: `e` and U+0301 COMBINING ACUTE ACCENT. */
const decomposedE = "é"

describe("pre-check 2 compares paths in Unicode canonical composition (owner ruling R2)", () => {
  // `core.precomposeunicode=false` makes git list each name as the file
  // system returns it on macOS too, so the refusal names the decomposed
  // spelling whatever the volume.
  it.effect(
    "an ignored keep.log in a decomposed é directory where the target has a composed é file, with core.ignorecase=true",
    inSetting((setting, dir) =>
      Effect.gen(function* () {
        yield* git(`${dir}/owner`, "config", "core.ignorecase", "true")
        yield* git(`${dir}/owner`, "config", "core.precomposeunicode", "false")
        put(setting, composedE, "file\n")
        const target = yield* targetNow(setting)
        rmSync(`${top(setting)}/${composedE}`, { recursive: true, force: true })
        put(setting, `${decomposedE}/keep.log`, "ignored\n")
        const refusal = yield* refusedTouchingNothing(setting, target, [
          `${decomposedE}/keep.log`,
        ])
        expect(refusal.why).toContain("collides")
        expect(
          readFileSync(`${top(setting)}/${decomposedE}/keep.log`, "utf8"),
        ).toBe("ignored\n")
      }),
    ),
    repositoryMillis,
  )
})

/**
 * A target built with git's plumbing that holds a `.gitignore` in a
 * decomposed `é` directory and another in a composed `é` directory, two
 * distinct paths with one NFC key, which no normalization-insensitive
 * volume can hold at once. `core.precomposeunicode=false` keeps git from
 * composing the decomposed spelling in its arguments.
 */
const ambiguousTargetRefused = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    yield* git(`${dir}/owner`, "config", "core.precomposeunicode", "false")
    const current = yield* targetNow(setting)
    const rules = yield* git(
      top(setting),
      "rev-parse",
      `${setting.base}:.gitignore`,
    )
    yield* git(top(setting), "read-tree", current.tree)
    yield* git(
      top(setting),
      "update-index",
      "--add",
      "--cacheinfo",
      `100644,${rules},${decomposedE}/.gitignore`,
    )
    yield* git(
      top(setting),
      "update-index",
      "--add",
      "--cacheinfo",
      `100644,${rules},${composedE}/.gitignore`,
    )
    const tree = Revision.make(yield* git(top(setting), "write-tree"))
    yield* git(top(setting), "read-tree", "HEAD")
    const target = {
      tree,
      excludeDigest: current.excludeDigest,
    } satisfies RestoreTarget
    const refusal = yield* refusedTouchingNothing(setting, target, [
      `${decomposedE}/.gitignore`,
      `${composedE}/.gitignore`,
    ])
    expect(refusal.why).toContain("same path")
  })

describe("pre-check 1 refuses an ambiguous group of .gitignore paths, touching nothing (review 3 F1)", () => {
  it.effect(
    "a target holding a .gitignore in a decomposed é directory and another in a composed é directory",
    inSetting(ambiguousTargetRefused),
    repositoryMillis,
  )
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

/** Real git, except that `diff-tree` and `read-tree --reset` exit 128 without running. */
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
    "a fresh tree that differs from the target, whose paths cannot be read, gives RestoreUnverified with the diagnostic",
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
    "an unremovable untracked file gives RestoreIncomplete with its path, after the fresh snapshot",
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
    "a failed step and a fresh snapshot that cannot be taken give RestoreUnverified with both (review 2 F4)",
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
    "the steps are idempotent: after read-tree alone, and run twice, both restore exactly (C4)",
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

// The oracle's grammar v2 (`restore_oracle_v5.py`), fixed before its
// first run: paths `a`, `b`, `d/x`, `d/y`, each absent, a file with v1 or
// v2, an executable v1 or a link to `a`; `e` absent, a file, or a
// directory holding `e/z` (v1 or v2); ignored `k.log`, `d/k.log` and
// `e/k.log`, each absent or a file (none in the base); and `.gitignore`,
// `*.log` or `*.log` plus `b`.

/** A plain path's kind: 0 absent, 1 v1, 2 v2, 3 executable v1, 4 a link to `a`. */
const PlainKind = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 4 }))

/** `e`'s kind: 0 absent, 1 a file, 2 a directory holding `e/z`. */
const EKind = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 }))

/** One state of the grammar. */
const GrammarState = Schema.Struct({
  a: PlainKind,
  b: PlainKind,
  dx: PlainKind,
  dy: PlainKind,
  e: EKind,
  ezSecond: Schema.Boolean,
  kLog: Schema.Boolean,
  dkLog: Schema.Boolean,
  ekLog: Schema.Boolean,
  ignoresB: Schema.Boolean,
})
type GrammarState = typeof GrammarState.Type

/** Writes one plain path of `kind` under `root`. */
const writePlain = (root: string, path: string, kind: number) => {
  const full = `${root}/${path}`
  const parent = path.includes("/")
    ? `${root}/${path.split("/")[0] ?? ""}`
    : root
  if (kind !== 0 && !existsSync(parent)) mkdirSync(parent)
  if (kind === 4) symlinkSync("a", full)
  if (kind === 1 || kind === 3) writeFileSync(full, `${path}:v1\n`)
  if (kind === 2) writeFileSync(full, `${path}:v2\n`)
  if (kind === 3) chmodSync(full, 0o755)
}

/** Replaces everything under `root` but `.git` with `state`; ignored paths only when `withIgnored`. */
const writeState = (
  root: string,
  state: GrammarState,
  withIgnored: boolean,
) => {
  for (const name of readdirSync(root))
    if (name !== ".git")
      rmSync(`${root}/${name}`, { recursive: true, force: true })
  writeFileSync(`${root}/.gitignore`, `*.log\n${state.ignoresB ? "b\n" : ""}`)
  writePlain(root, "a", state.a)
  writePlain(root, "b", state.b)
  writePlain(root, "d/x", state.dx)
  writePlain(root, "d/y", state.dy)
  if (state.e === 1) writeFileSync(`${root}/e`, "e:v1\n")
  if (state.e === 2) writePlain(root, "e/z", state.ezSecond ? 2 : 1)
  if (!withIgnored) return
  if (state.kLog) writePlain(root, "k.log", 1)
  if (state.dkLog) writePlain(root, "d/k.log", 1)
  if (state.ekLog && state.e !== 1) writePlain(root, "e/k.log", 1)
}

/** The ignored regular files under the worktree, with their contents, as git lists them. */
const ignoredFiles = (setting: Setting) =>
  Effect.map(
    git(
      top(setting),
      "ls-files",
      "--others",
      "--ignored",
      "--exclude-standard",
      "-z",
    ),
    (text) =>
      Arr.flatMap(listedPaths(text), (path) =>
        regularFileAt(top(setting), path),
      ),
  )

/** The paths of a NUL-separated listing. */
const listedPaths = (text: string): ReadonlyArray<string> =>
  text.split("\0").filter((path) => path !== "")

/** The regular file at `path` under `root` with its text, or nothing when it is not one. */
const regularFileAt = (
  root: string,
  path: string,
): ReadonlyArray<{ readonly path: string; readonly text: string }> => {
  const full = `${root}/${path}`
  return existsSync(full) && lstatSync(full).isFile()
    ? [{ path, text: readFileSync(full, "utf8") }]
    : []
}

/** Requires every file of `files` to hold its text still under `root`. */
const keptUnder = (
  root: string,
  files: ReadonlyArray<{ readonly path: string; readonly text: string }>,
) => {
  for (const file of files)
    expect(readFileSync(`${root}/${file.path}`, "utf8")).toBe(file.text)
}

/**
 * Requires every file of `files` to hold its text still under `root`, or
 * its own path to be among `reported`: an ignored file an incomplete
 * restore lost must be named, never lost silently (review F5).
 */
const keptOrReported = (
  root: string,
  files: ReadonlyArray<{ readonly path: string; readonly text: string }>,
  reported: ReadonlyArray<string>,
) => {
  const lost = files.filter((file) => {
    const full = `${root}/${file.path}`
    const intact =
      existsSync(full) &&
      lstatSync(full).isFile() &&
      readFileSync(full, "utf8") === file.text
    return !intact && !reported.includes(file.path)
  })
  expect(lost).toEqual([])
}

/** The repository at `<dir>/owner` itself as the worktree, with its base committed from `base`. */
const oracleSetting = (dir: string, owner: string, base: GrammarState) =>
  Effect.gen(function* () {
    writeState(owner, base, false)
    yield* git(owner, "add", "-A")
    yield* git(owner, "commit", "--quiet", "--allow-empty", "-m", "base")
    mkdirSync(`${dir}/state`)
    const identity = {
      path: yield* git(owner, "rev-parse", "--show-toplevel"),
      gitDir: yield* git(owner, "rev-parse", "--absolute-git-dir"),
      commonDir: yield* git(
        owner,
        "rev-parse",
        "--path-format=absolute",
        "--git-common-dir",
      ),
    }
    return {
      identity,
      base: Revision.make(yield* git(owner, "rev-parse", "HEAD")),
      state: `${dir}/state`,
    } satisfies Setting
  })

/**
 * One oracle trial: the restore of S1's snapshot onto S2 is `Restored`,
 * `RestoreRefused` or `RestoreIncomplete`; a refusal touched nothing; a
 * `Restored` result leaves a fresh snapshot equal to the target and every
 * ignored file of S2 with its contents; a `RestoreIncomplete` result
 * leaves every ignored file of S2 with its contents or names its path;
 * HEAD never moves.
 */
const oracleTrial = ({
  base,
  s1,
  s2,
}: {
  readonly base: GrammarState
  readonly s1: GrammarState
  readonly s2: GrammarState
}) =>
  withRepo((dir, owner) =>
    Effect.gen(function* () {
      const setting = yield* oracleSetting(dir, owner, base)
      writeState(owner, s1, true)
      const target = yield* targetNow(setting)
      writeState(owner, s2, true)
      const ignored = yield* ignoredFiles(setting)
      const before = yield* fingerprint(setting)
      const refused = yield* precheck(siteOf(setting), target)
      if (Option.isSome(refused)) {
        expect(yield* fingerprint(setting)).toEqual(before)
        return
      }
      const result = yield* apply(siteOf(setting), target)
      expect(Schema.is(RestoreUnverified)(result)).toBe(false)
      expect(yield* git(owner, "rev-parse", "HEAD")).toBe(setting.base)
      if (Schema.is(Restored)(result)) {
        expect(yield* snapshot(setting)).toBe(target.tree)
        keptUnder(owner, ignored)
      }
      if (Schema.is(RestoreIncomplete)(result))
        keptOrReported(owner, ignored, result.paths)
    }),
  )

/** The oracle port's runs, seed and the most shrinks a failure may take. */
const oracleRuns = 40
const oracleSeed = 20261125
const oracleShrinks = 10

/** Trials run at once, each in its own repository. */
const oracleConcurrency = 4

/**
 * The oracle port's time budget, in milliseconds: the ceiling every test
 * budget shares (`endToEndMillis`, production-harness.ts). What it bounds,
 * counted from the code: 40 trials, four at a time, each with about 51
 * git starts: the repository (4), the base (5: `add`, `commit` and three
 * identity `rev-parse`), the target's snapshot (7), the ignored listing,
 * HEAD and `for-each-ref` twice (5), the pre-checks (20: `rev-parse
 * HEAD`, `config core.ignorecase`, the attribute checks and snapshot, 13,
 * two `ls-tree`, `ls-files`, `config core.excludesFile`, `ls-tree -t`),
 * the steps (3), their snapshot (13) and the check's snapshot (7), about
 * 2,040 starts, 510 in a row.
 * Not yet measured: the owner's run gives its duration.
 */
const oracleMillis = 60_000

describe("the oracle, ported as a bounded generated test", () => {
  it.effect.prop(
    "restores exactly, refuses touching nothing, or reports, and never loses an ignored file silently",
    { base: GrammarState, s1: GrammarState, s2: GrammarState },
    oracleTrial,
    {
      timeout: oracleMillis,
      arbitrary: {
        runs: oracleRuns,
        seed: oracleSeed,
        maxShrinks: oracleShrinks,
        concurrency: oracleConcurrency,
      },
    },
  )
})
