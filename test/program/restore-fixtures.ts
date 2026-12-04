// Shared steps of the restore tests: the pre-check and apply over a repository,
// ignore rules, the restore site and target, link bytes, fingerprints and
// the check that a refusal touches nothing, and a helper to write files.
// Split from restore.test.ts; its full header is in restore-exact.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, String as Str } from "effect"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { RestoreRefused } from "../../src/domain/restore.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { applyRestoreWith } from "../../src/program/restore.ts"
import { precheckRestoreWith } from "../../src/program/restore-precheck.ts"
import {
  type RestoreSite,
  type RestoreTarget,
} from "../../src/program/restore-site.ts"
import { startGit } from "../../src/runtime/git.ts"
import { readExcludeDigest } from "../../src/runtime/snapshot-refs.ts"
import { emptyHome, git, withRepo } from "../runtime/git-repo.ts"
import { type Setting, snapshot, supervisor } from "./snapshot-setting.ts"

export const precheck = precheckRestoreWith(
  startGit,
  noAttributeAllowance,
)(emptyHome)

export const apply = applyRestoreWith(startGit, noAttributeAllowance)(emptyHome)

/** The ignore rules every setting's base commits. */
export const ignoreRules = "*.log\nbuild/\n"

/**
 * The restore's site for a setting: its worktree, its base and its state
 * directory.
 */
export const siteOf = (setting: Setting): RestoreSite => ({
  worktree: setting.identity,
  base: setting.base,
  stateDir: setting.state,
})

/** The worktree's top level. */
export const top = (setting: Setting) => setting.identity.path

/**
 * The target as a kept snapshot would record it now: the snapshot's tree and
 * the digest of `info/exclude`.
 */
export const targetNow = (setting: Setting) =>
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
export const inSetting =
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

/** The bytes of the link at `full`, as decimal numbers joined by commas. */
export const linkBytes = (full: string) =>
  Array.from(readlinkSync(full, { encoding: "buffer" })).join(",")

/**
 * Every entry under `root`, `.git` left out, as `path kind mode content`, in
 * name order; links are not followed.
 */
const walk = (root: string, relative: string): ReadonlyArray<string> =>
  Arr.flatMap(
    sortedNames(relative === "" ? root : `${root}/${relative}`),
    (name) => {
      const path = relative === "" ? name : `${relative}/${name}`
      if (path === ".git") return []
      const full = `${root}/${path}`
      const stat = lstatSync(full)
      const mode = (stat.mode % 0o1000).toString(8)
      if (stat.isSymbolicLink()) return [`${path} link ${linkBytes(full)}`]
      if (stat.isDirectory())
        return [`${path} dir ${mode}`, ...walk(root, path)]
      return [
        `${path} file ${mode} ${Array.from(readFileSync(full)).join(",")}`,
      ]
    },
  )

/** HEAD and every ref of the repository: what never moves. */
export const refsAndHead = (setting: Setting) =>
  Effect.all({
    head: git(top(setting), "rev-parse", "HEAD"),
    refs: git(top(setting), "for-each-ref"),
  })

/**
 * What "touching nothing" compares: every path, the worktree's index file, HEAD
 * and every ref.
 */
export const fingerprint = (setting: Setting) =>
  Effect.map(refsAndHead(setting), (moved) => ({
    ...moved,
    paths: walk(top(setting), ""),
    index: Array.from(readFileSync(`${setting.identity.gitDir}/index`)).join(
      ",",
    ),
  }))

/**
 * Runs the pre-checks and requires a refusal with exactly `paths`, touching
 * nothing; returns the refusal.
 */
export const refusedTouchingNothing = (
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

/**
 * Writes `text` at `path` under the worktree, making its one parent directory
 * when missing.
 */
export const put = (setting: Setting, path: string, text: string) => {
  const parts = path.split("/")
  if (parts.length > 1 && !existsSync(`${top(setting)}/${parts[0] ?? ""}`))
    mkdirSync(`${top(setting)}/${parts[0] ?? ""}`)
  writeFileSync(`${top(setting)}/${path}`, text)
}
