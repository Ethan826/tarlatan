// The process listing for advisory process evidence (plan "Process
// evidence"): `ps -A -o pid,pgid,lstart,command`, returned as raw text;
// Format decodes it (`src/format/ps.ts`). `ps` runs by absolute path with
// exactly `LC_ALL=C` in its environment, so the lstart layout and the
// header are the C locale's and nothing from tarlatan's environment
// reaches it. Without `TZ`, start times are in the system's local time,
// the same for every reading. When stdout is not a terminal, BSD ps and
// procps print the whole command line. Both pipes are read to their end
// and only a bounded prefix is kept (dogfood-15): a listing past the
// bound fails, and `ps` is never signaled.
import { Effect, Option } from "effect"
import { spawn } from "node:child_process"
import { ProcessReadFailed } from "../domain/process.ts"
import {
  type ChildNotStarted,
  type DrainedChild,
  drainChild,
  drainedStdio,
  endingOf,
  lenientUtf8,
  overflowed,
} from "./child-output.ts"

/**
 * Reads the process listing as raw text. Program receives
 * {@link readProcesses}; a test may inject another.
 */
export type ReadProcesses = () => Effect.Effect<string, ProcessReadFailed>

/**
 * The listing's arguments: every process, with pid, group, start and command.
 */
export const processListingArgs = [
  "-A",
  "-o",
  "pid,pgid,lstart,command",
] as const

/** The whole environment `ps` runs with. */
export const processListingEnvironment: Readonly<Record<string, string>> = {
  LC_ALL: "C",
}

/** Where `ps` is on macOS and on Linux. */
export const psPath = "/bin/ps"

/**
 * The most bytes of stdout, and of stderr, kept: 64 MiB, far above a busy
 * machine's listing. A memory bound only: more is read and dropped, and
 * the listing then fails (dogfood-15, owner ruling 3).
 */
export const maxListingBytes = 67_108_864

/** The directory `ps` runs in; the listing does not depend on it. */
const listingDirectory = "/"

/**
 * Reads the listing with the `ps` at `ps`, keeping at most `maxBytes` of
 * each stream: {@link maxListingBytes} unless the caller passes a bound,
 * as a test does with a small one. Succeeds with stdout, read as UTF-8
 * with any invalid bytes replaced, when `ps` exits 0 within the bound.
 * Fails with {@link ProcessReadFailed} when it cannot start, prints more
 * than `maxBytes` on either stream (the reason names the bound; `ps` still
 * runs to its own end), exits non-zero, or is ended by a signal from
 * another process.
 */
export const readProcessesAt =
  (ps: string, maxBytes: number = maxListingBytes): ReadProcesses =>
  () =>
    Effect.flatMap(
      Effect.mapError(
        drainChild(
          () =>
            spawn(ps, processListingArgs, {
              cwd: listingDirectory,
              env: processListingEnvironment,
              stdio: drainedStdio,
            }),
          Option.some(maxBytes),
        ),
        listingNotStarted,
      ),
      listingOutcome(maxBytes),
    )

/** The production listing: {@link readProcessesAt} {@link psPath}. */
export const readProcesses: ReadProcesses = readProcessesAt(psPath)

/** The failure for a `ps` that could not start. */
const listingNotStarted = (failure: ChildNotStarted) =>
  new ProcessReadFailed({ reason: failure.reason })

/**
 * Stdout when `ps` exited 0 within the bound, or the failure saying why not.
 */
const listingOutcome = (maxBytes: number) => (child: DrainedChild) =>
  Option.match(failureReason(maxBytes, child), {
    onNone: () => Effect.succeed(lenientUtf8(child.stdout.kept)),
    onSome: (reason) =>
      Effect.fail(
        new ProcessReadFailed({
          reason: `${reason}\n${lenientUtf8(child.stderr.kept)}`,
        }),
      ),
  })

/**
 * Why a finished `ps` gives no listing, with how it ended: past the
 * bound, or anything but exit 0; none when it exited 0 within the bound.
 */
const failureReason = (
  maxBytes: number,
  child: DrainedChild,
): Option.Option<string> =>
  overflowed(child)
    ? Option.some(
        `ps printed more than the ${String(maxBytes)} bytes kept ` +
          `and ${endingOf(child)}`,
      )
    : Option.contains(child.code, 0)
      ? Option.none()
      : Option.some(`ps ${endingOf(child)}`)
