// Test helper: a fake git and a fake entry reader for the observation of
// what a worktree holds beyond HEAD (dogfood-18a). The fake git answers
// the observation's four commands, `status`, `diff`, `ls-files` and
// `rev-parse`, with chosen output, records every invocation it is given
// in order on either process call, and lets a test change its HEAD answer
// mid-observation.
import { Effect } from "effect"
import { TextDecoder, TextEncoder } from "node:util"
import type { Revision } from "../../src/domain/ids.ts"
import { cleanGitOverrides } from "../../src/runtime/git-environment.ts"
import {
  type GitInvocation,
  type StartGit,
  type StartGitBytes,
} from "../../src/runtime/git-runners.ts"
import type {
  ReadWorktreeEntry,
  WorktreeEntryReading,
} from "../../src/runtime/worktree-entries.ts"

/** One answer of the fake git: its exit code, stdout as bytes and stderr. */
export interface FakeAnswer {
  readonly exitCode: number
  readonly stdout: Uint8Array
  readonly stderr: string
}

/** What the fake git prints for each of the observation's commands. */
export interface FakeAnswers {
  readonly status: string
  readonly diff: Uint8Array
  readonly untracked: string
  /**
   * Called for each `rev-parse`, so a test can answer differently as the
   * observation goes on.
   */
  readonly head: () => FakeAnswer
}

/** A fake git: both process calls and the invocations they received. */
export interface FakeGit {
  readonly invocations: Array<GitInvocation>
  readonly start: StartGit
  readonly startBytes: StartGitBytes
}

const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** `text` as an answer of exit 0 with no stderr. */
export const printed = (text: string): FakeAnswer => ({
  exitCode: 0,
  stdout: encoder.encode(text),
  stderr: "",
})

/** A `rev-parse` answer printing `revision` and a newline. */
export const headAnswer = (revision: Revision): FakeAnswer =>
  printed(`${revision}\n`)

/** A status answer naming one modified file, so the worktree is not clean. */
export const dirtyStatus = " M greeting.txt\u0000"

/** The command's args without the clean overrides every runner puts first. */
export const ownArgs = (invocation: GitInvocation) =>
  invocation.args.slice(cleanGitOverrides.length)

/** The fake git over `answers`. */
export const fakeGit = (answers: FakeAnswers): FakeGit => {
  const invocations: Array<GitInvocation> = []
  const answer = (invocation: GitInvocation): FakeAnswer => {
    invocations.push(invocation)
    const args = invocation.args
    if (args.includes("status")) return printed(answers.status)
    if (args.includes("diff"))
      return { exitCode: 0, stdout: answers.diff, stderr: "" }
    if (args.includes("ls-files")) return printed(answers.untracked)
    return answers.head()
  }
  return {
    invocations,
    start: (invocation) =>
      Effect.sync(() => {
        const answered = answer(invocation)
        return {
          exitCode: answered.exitCode,
          stdout: decoder.decode(answered.stdout),
          stderr: answered.stderr,
        }
      }),
    startBytes: (invocation) => Effect.sync(() => answer(invocation)),
  }
}

/**
 * A fake entry reader: the reading chosen for each path's last component, and
 * every path read, in order.
 */
export const fakeEntries = (
  readings: Readonly<Record<string, WorktreeEntryReading>>,
) => {
  const read: Array<string> = []
  const readEntry: ReadWorktreeEntry = (path) =>
    Effect.suspend(() => {
      read.push(path)
      const name = path.slice(path.lastIndexOf("/") + 1)
      const reading = readings[name]
      return reading === undefined
        ? Effect.die(`no reading for ${name}`)
        : Effect.succeed(reading)
    })
  return { read, readEntry }
}
