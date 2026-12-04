// Shared steps of the restore oracle: the grammar of generated states, writing
// a state, and the ignored and kept files it reports.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { git } from "../runtime/git-repo.ts"
import { type Setting } from "./snapshot-setting.ts"
import { top } from "./restore-fixtures.ts"

// The oracle's grammar v2 (`restore_oracle_v5.py`), fixed before its
// first run: paths `a`, `b`, `d/x`, `d/y`, each absent, a file with v1 or
// v2, an executable v1 or a link to `a`; `e` absent, a file, or a
// directory holding `e/z` (v1 or v2); ignored `k.log`, `d/k.log` and
// `e/k.log`, each absent or a file (none in the base); and `.gitignore`,
// `*.log` or `*.log` plus `b`.

/**
 * A plain path's kind: 0 absent, 1 v1, 2 v2, 3 executable v1, 4 a link to `a`.
 */
const PlainKind = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 4 }))

/** `e`'s kind: 0 absent, 1 a file, 2 a directory holding `e/z`. */
const EKind = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 }))

/** One state of the grammar. */
export const GrammarState = Schema.Struct({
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

export type GrammarState = typeof GrammarState.Type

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

/**
 * Replaces everything under `root` but `.git` with `state`; ignored paths only
 * when `withIgnored`.
 */
export const writeState = (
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

/**
 * The ignored regular files under the worktree, with their contents, as git
 * lists them.
 */
export const ignoredFiles = (setting: Setting) =>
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

/**
 * The regular file at `path` under `root` with its text, or nothing when it is
 * not one.
 */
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
export const keptUnder = (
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
export const keptOrReported = (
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
