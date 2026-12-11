// Shared steps of the dogfood-37 ruling 3 tests: a session context whose
// handoff git answers one `(from, to)` pair of `pathChanges` as a test
// says, every other read running real git, with each pair asked recorded;
// the three failures a comparison can meet; and the command run as the
// CLI prints it.
import { Cause, Console, Effect, Option, Result } from "effect"
import type { Revision } from "../../src/domain/ids.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import {
  described,
  printed,
  printedWithStatus,
} from "../../src/facade/cli-print.ts"
import { decodeRawDiff } from "../../src/format/raw-diff.ts"
import { AttemptRecorded } from "../../src/program/attempt.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import type { GitOutput } from "../../src/runtime/git-runners.ts"
import { capturing } from "./production-harness-run.ts"
import type { Harness } from "./session-harness-types.ts"

/** One injected answer of `pathChanges` and the reason it must give. */
export interface Injected {
  readonly name: string
  readonly answer: Effect.Effect<GitOutput, GitCommandFailed>
  readonly reason: string
}

/** What the injected runner's failure says on stderr. */
const runnerStderr = "fatal: injected runner failure"

/** What the injected non-zero exit says on stderr. */
const exitStderr = "fatal: bad object"

/** Output the raw-diff decoder refuses: no closing NUL. */
const undecodable = ":100644 100644 a b M"

/** The decoder's reason for {@link undecodable}; empty if it decodes. */
const undecodableReason = Result.match(decodeRawDiff(undecodable), {
  onSuccess: () => "",
  onFailure: (issue) => issue.reason,
})

/** A non-zero exit of the comparison's `git diff-tree`. */
export const nonZero: Injected = {
  name: "a non-zero exit",
  answer: Effect.succeed({ exitCode: 128, stdout: "", stderr: exitStderr }),
  reason: exitStderr,
}

/** The three ways a comparison's read can fail (ruling 3). */
export const injections: ReadonlyArray<Injected> = [
  {
    name: "the runner failing",
    answer: Effect.fail(
      new GitCommandFailed({
        args: ["diff-tree", "-r"],
        exitCode: Option.some(128),
        stderr: runnerStderr,
      }),
    ),
    reason: `git diff-tree -r failed: ${runnerStderr}`,
  },
  nonZero,
  {
    name: "undecodable output",
    answer: Effect.succeed({ exitCode: 0, stdout: undecodable, stderr: "" }),
    reason: undecodableReason,
  },
]

/** Whether the undecodable output is refused, as the case presumes. */
export const undecodableRefused = undecodableReason !== ""

/**
 * The harness's context, its handoff git answering `pathChanges(from, to)`
 * with `answer`, every other pair with real git; each pair asked is kept
 * in `asked` as `<from> <to>`.
 */
export const injectedAt = (
  harness: Harness,
  pair: { readonly from: Revision; readonly to: Revision },
  answer: Effect.Effect<GitOutput, GitCommandFailed>,
  asked: Array<string>,
): SessionContext => {
  const { capabilities } = harness.context
  return {
    ...harness.context,
    capabilities: {
      ...capabilities,
      handoffGit: (identity) => {
        const real = capabilities.handoffGit(identity)
        return {
          ...real,
          pathChanges: (from, to) => {
            asked.push(`${from} ${to}`)
            return from === pair.from && to === pair.to
              ? answer
              : real.pathChanges(from, to)
          },
        }
      },
    },
  }
}

/**
 * `command` run as the CLI runs a launch, its result printed as JSON: the
 * exit status and the lines printed on stdout and stderr.
 */
export const asTheCli = <E, R>(command: Effect.Effect<AttemptRecorded, E, R>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      printedWithStatus(printed(AttemptRecorded, command)),
      Console.Console,
      capturing(out, err),
    )
    return { status, out, err }
  })

/** What the CLI prints on stderr for the typed failure `error`. */
export const printedFailure = (error: unknown) => described(Cause.fail(error))
