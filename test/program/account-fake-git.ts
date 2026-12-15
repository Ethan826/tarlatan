// A made-up repository for `tl account`'s tests (dogfood-40b1): trees as
// maps from path to mode and object id, `cat-file -e` answered from them,
// and `diff-tree` printed in git's raw `-z` format with no rename found,
// with faults a test chooses per link (a non-zero exit, or bytes of its
// own). Every command is recorded. The account runs over it through
// Program's `account`, with a log read that returns `events`.
import { Effect, Option } from "effect"
import { TextEncoder } from "node:util"
import type { SessionId } from "../../src/domain/session.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { account } from "../../src/program/account.ts"
import type { AccountGit } from "../../src/program/account-git.ts"
import { logOf } from "../features/account-fixtures.ts"
import { constructedFiles } from "./account-copy-fixtures.ts"
import { fakeStateFiles, stateDir } from "./account-state-files.ts"

/** A path's mode and object id. */
export type Entry = readonly [string, string]

/** A tree: each path's entry. */
export type Tree = Readonly<Record<string, Entry>>

/** The faults of a made-up repository, by link `<from>..<to>`. */
export interface Faults {
  readonly exits?: ReadonlyArray<string>
  readonly outputs?: Readonly<Record<string, Uint8Array>>
}

/** A blob id made of one hexadecimal digit, 40 times. */
export const blob = (digit: string) => digit.repeat(40)

/** A regular file's entry. */
export const file = (digit: string): Entry => ["100644", blob(digit)]

/** An executable file's entry. */
export const executable = (digit: string): Entry => ["100755", blob(digit)]

/** The mode and id of an absent side. */
const absent: Entry = ["000000", "0".repeat(40)]

const encoder = new TextEncoder()

/** `text` as UTF-8 bytes. */
export const bytesOf = (text: string) => encoder.encode(text)

/** One raw record of `path`, or nothing when it did not change. */
const recordOf = (
  path: string,
  before: Entry | undefined,
  after: Entry | undefined,
) => {
  const [fromMode, fromId] = before ?? absent
  const [toMode, toId] = after ?? absent
  if (fromMode === toMode && fromId === toId) return ""
  const letter = letterOf(before, after)
  return `:${fromMode} ${toMode} ${fromId} ${toId} ${letter}\0${path}\0`
}

/** git's letter for a path that was added, deleted or changed. */
const letterOf = (before: Entry | undefined, after: Entry | undefined) => {
  if (before === undefined) return "A"
  if (after === undefined) return "D"
  return "M"
}

/** git's raw `-z` output from `from` to `to`, paths in byte order. */
export const rawDiff = (from: Tree, to: Tree) =>
  [...new Set([...Object.keys(from), ...Object.keys(to)])]
    .sort()
    .map((path) => recordOf(path, from[path], to[path]))
    .join("")

/** A run's output. */
const output = (exitCode: number, stdout: Uint8Array, stderr = "") =>
  Effect.succeed({ exitCode, stdout, stderr })

/**
 * The made-up git over `trees` (tree id to tree) with `faults`, and the
 * commands it was asked to run.
 */
export const fakeGit = (
  trees: Readonly<Record<string, Tree>>,
  faults: Faults = {},
) => {
  const calls: Array<ReadonlyArray<string>> = []
  const run = (args: ReadonlyArray<string>) => {
    calls.push(args)
    if (args[0] === "cat-file")
      return output(String(args[2]) in trees ? 0 : 1, new Uint8Array())
    const key = `${String(args[6])}..${String(args[7])}`
    const chosen = faults.outputs?.[key]
    if (chosen !== undefined) return output(0, chosen)
    if (faults.exits?.includes(key) === true)
      return output(128, new Uint8Array(), "fatal: injected")
    const from = trees[String(args[6])] ?? {}
    const to = trees[String(args[7])] ?? {}
    return output(0, bytesOf(rawDiff(from, to)))
  }
  const git: AccountGit = { run }
  return { git, calls }
}

/**
 * The account of `events` over the made-up `trees` with `faults`, for
 * session `named` or the default one, its state directory holding the
 * constructed session's copy (dogfood-40b2).
 */
export const accountOver = (
  events: ReadonlyArray<ProjectEvent>,
  trees: Readonly<Record<string, Tree>>,
  faults: Faults = {},
  named: Option.Option<SessionId> = Option.none(),
) =>
  account(
    {
      capabilities: {
        log: { readFrom: () => Effect.succeed(logOf(events)) },
        prepareGit: Effect.succeed(() => fakeGit(trees, faults).git),
        stateFiles: fakeStateFiles(constructedFiles).files,
      },
      settings: { logPath: "/state/log.sqlite", stateDir },
    },
    named,
  )
