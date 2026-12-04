// How a git child's output becomes a result (dogfood-15; review finding
// B17; dogfood-18a ruling 1). git.ts starts every git process through its
// one `spawn` call and hands the child here. Both pipes are read to their
// end, keeping every byte, and each stream's chunks are joined before
// anything is decoded, so a character split across chunks decodes whole.
// The text adapter decodes stdout and stderr as strict UTF-8; the raw
// adapter returns stdout as the bytes git printed, never decoded, and
// decodes stderr alone. Both fail the same way: bytes in a decoded stream
// that are not UTF-8 fail the run with git's exit code and
// {@link undecodableOutput}, a git that could not start fails with no
// exit code and the start failure's reason, and a git that a signal ended
// fails with no exit code, how it ended and its stderr. This module
// starts no process: it imports no process module.
import { Effect, Option } from "effect"
import { GitCommandFailed } from "../domain/worktree-errors.ts"
import {
  type ChildNotStarted,
  type DrainableChild,
  type DrainedChild,
  drainChild,
  endingOf,
} from "./child-output.ts"
import { type KeptBytes } from "./child-pipe.ts"
import type { GitBytesOutput, GitOutput } from "./git-runners.ts"
import { strictUtf8 } from "./strict-utf8.ts"

/**
 * The `stderr` of the {@link GitCommandFailed} for a run that printed
 * bytes which are not UTF-8 in a stream that is decoded (review finding
 * B17).
 */
export const undecodableOutput = "git printed output that is not valid UTF-8"

/**
 * Every byte git prints is kept: its output has no bound (dogfood-15, owner
 * ruling 3).
 */
const keepEveryByte: KeptBytes = Option.none()

/**
 * The text adapter of `startGit`: reads the git child that `start`
 * returns to its end and decodes both streams once as strict UTF-8, a
 * leading byte order mark kept (see the module comment). `startGit` passes
 * a `spawn` of git; a test passes a fake child that delivers chosen
 * chunks, such as a character split between two of them.
 */
export const readGitChild = (
  args: ReadonlyArray<string>,
  start: () => DrainableChild,
) => Effect.flatMap(drained(args, start), gitOutcome(args, decodedWith(args)))

/**
 * The raw adapter of `startGitBytes` (dogfood-18a ruling 1): as
 * {@link readGitChild}, but stdout is returned as the bytes git printed,
 * joined and never decoded, and only stderr is decoded. A non-zero exit
 * returns its stdout and exit code, as the text adapter does.
 */
export const readGitChildBytes = (
  args: ReadonlyArray<string>,
  start: () => DrainableChild,
) => Effect.flatMap(drained(args, start), gitOutcome(args, rawWith(args)))

/** The child read to its end, or the failure for one that could not start. */
const drained = (args: ReadonlyArray<string>, start: () => DrainableChild) =>
  Effect.mapError(drainChild(start, keepEveryByte), notStarted(args))

/**
 * The output, by `exited`, of a git that exited; the failure for one a signal
 * ended.
 */
const gitOutcome =
  <Output>(
    args: ReadonlyArray<string>,
    exited: (
      child: DrainedChild,
    ) => (exitCode: number) => Effect.Effect<Output, GitCommandFailed>,
  ) =>
  (child: DrainedChild): Effect.Effect<Output, GitCommandFailed> =>
    Option.match(child.code, {
      onNone: () => Effect.fail(signaled(args, child)),
      onSome: exited(child),
    })

/**
 * The run's output with both streams decoded, or the undecodable failure with
 * git's exit code.
 */
const decodedWith =
  (args: ReadonlyArray<string>) =>
  (child: DrainedChild) =>
  (exitCode: number): Effect.Effect<GitOutput, GitCommandFailed> =>
    Option.match(
      Option.all({
        stdout: strictUtf8(child.stdout.kept),
        stderr: strictUtf8(child.stderr.kept),
      }),
      {
        onNone: () => Effect.fail(undecodable(args, exitCode)),
        onSome: (streams) => Effect.succeed({ exitCode, ...streams }),
      },
    )

/**
 * The run's stdout as bytes and its stderr decoded, or the undecodable failure
 * with git's exit code.
 */
const rawWith =
  (args: ReadonlyArray<string>) =>
  (child: DrainedChild) =>
  (exitCode: number): Effect.Effect<GitBytesOutput, GitCommandFailed> =>
    Option.match(strictUtf8(child.stderr.kept), {
      onNone: () => Effect.fail(undecodable(args, exitCode)),
      onSome: (stderr) =>
        Effect.succeed({ exitCode, stdout: child.stdout.kept, stderr }),
    })

/**
 * The failure for a git that exited and printed bytes that are not UTF-8 in a
 * decoded stream.
 */
const undecodable = (args: ReadonlyArray<string>, exitCode: number) =>
  new GitCommandFailed({
    args,
    exitCode: Option.some(exitCode),
    stderr: undecodableOutput,
  })

/**
 * The stderr of a git that did not exit, or {@link undecodableOutput} when it
 * is not UTF-8.
 */
const diagnostic = (stderr: Uint8Array): string =>
  Option.getOrElse(strictUtf8(stderr), () => undecodableOutput)

/** The failure for a git that could not start: no exit code, and why. */
const notStarted =
  (args: ReadonlyArray<string>) => (failure: ChildNotStarted) =>
    new GitCommandFailed({
      args,
      exitCode: Option.none(),
      stderr: failure.reason,
    })

/** The failure for a git that a signal ended: how it ended, then its stderr. */
const signaled = (args: ReadonlyArray<string>, child: DrainedChild) =>
  new GitCommandFailed({
    args,
    exitCode: Option.none(),
    stderr: `git ${endingOf(child)}\n${diagnostic(child.stderr.kept)}`,
  })
