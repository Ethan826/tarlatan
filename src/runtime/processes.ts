// The process listing for advisory process evidence (plan "Process
// evidence") and for `tl await` (dogfood-21): `ps -A -o
// pid,pgid,stat,lstart,command`, returned as raw text; Format decodes it
// (`src/format/ps.ts`). `ps` runs by absolute path with exactly `LC_ALL=C`
// in its environment, so the lstart layout and the header are the C
// locale's and nothing from tarlatan's environment reaches it. The caller
// names the zone start times are rendered in (dogfood-21 owner ruling 1):
// the local zone, with no `TZ`, which `status` and the client leader's
// start reading use; or UTC, with `TZ=UTC0` beside `LC_ALL=C`, which only
// the launcher record and `await` use, so a change of the machine's zone
// never changes a recorded start. When stdout is not a terminal, BSD ps
// and procps print the whole command line. Both pipes are read to their
// end and only a bounded prefix is kept (dogfood-15): a listing past the
// bound fails, and `ps` is never signaled.
import { Effect, Match, Option, String as Str } from "effect"
import { spawn } from "node:child_process"
import type { ListingZone } from "../domain/launcher.ts"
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
 * Reads the process listing as raw text, its start times rendered in
 * `zone`. Program receives {@link readProcesses}; a test may inject another.
 */
export type ReadProcesses = (
  zone: ListingZone,
) => Effect.Effect<string, ProcessReadFailed>

/**
 * The listing's arguments: every process, with pid, group, state, start and
 * command.
 */
export const processListingArgs = [
  "-A",
  "-o",
  "pid,pgid,stat,lstart,command",
] as const

/** The whole environment `ps` runs with for a local-zone listing. */
export const localListingEnvironment: Readonly<Record<string, string>> = {
  LC_ALL: "C",
}

/**
 * The whole environment `ps` runs with for a UTC listing: `TZ=UTC0`, the
 * POSIX form of UTC with no zone file to look up.
 */
export const utcListingEnvironment: Readonly<Record<string, string>> = {
  LC_ALL: "C",
  TZ: "UTC0",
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

/** The whole environment `ps` runs with for a listing in `zone`. */
export const processListingEnvironment = (
  zone: ListingZone,
): Readonly<Record<string, string>> =>
  Match.valueTags(zone, {
    LocalZone: () => localListingEnvironment,
    UtcZone: () => utcListingEnvironment,
  })

/**
 * Reads the listing with the `ps` at `ps`, keeping at most `maxBytes` of
 * each stream: {@link maxListingBytes} unless the caller passes a bound,
 * as a test does with a small one. The listing's zone is the argument of
 * the returned {@link ReadProcesses}. Succeeds with stdout, read as UTF-8
 * with any invalid bytes replaced, when `ps` exits 0 within the bound.
 * Fails with {@link ProcessReadFailed} when it cannot start, prints more
 * than `maxBytes` on either stream (the reason names the bound; `ps` still
 * runs to its own end), exits non-zero, or is ended by a signal from
 * another process.
 */
export const readProcessesAt =
  (ps: string, maxBytes: number = maxListingBytes): ReadProcesses =>
  (zone) =>
    Effect.flatMap(
      Effect.mapError(
        drainChild(
          () =>
            spawn(ps, processListingArgs, {
              cwd: listingDirectory,
              env: processListingEnvironment(zone),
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

/**
 * The pid of this `tl` process, the one that runs a launch and appends its
 * end (dogfood-21 owner ruling 3): the wrappers `exec` bun, so it is the
 * process the owner started.
 */
export const ownProcessId: Effect.Effect<number> = Effect.sync(
  () => process.pid,
)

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
        Str.ReducerConcat.combineAll([
          `ps printed more than the ${String(maxBytes)} bytes kept `,
          `and ${endingOf(child)}`,
        ]),
      )
    : Option.contains(child.code, 0)
      ? Option.none()
      : Option.some(`ps ${endingOf(child)}`)
