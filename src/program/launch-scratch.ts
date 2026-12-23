// A launch's temporary directory as a scoped resource (dogfood-33 ruling
// 2; owner, F4 and task review 2, F1): once `mkdtemp` has made it, its
// release runs as a finalizer whatever ends the launch, success, a failed
// step after it, a client that failed to start or a failure after the
// client's exit. The release removes it as `tl-test`'s is removed
// (`removedScratch`) when the client never started or has exited, and
// otherwise leaves it in place with one line on stderr naming it: the
// client is detached by design and may still be using it. One rule for
// every launch that makes one: the Codex editor, Claude editing with test
// commands and the Codex reviews.
import { Boolean as Bool, Effect, String } from "effect"
import type { TestLaunchFilesFailed } from "../domain/test-commands.ts"
import { makeTemporaryDirectory } from "../runtime/test-launch-files.ts"
import type { MadeDirectory } from "../runtime/test-launch-files.ts"
import type { ClientWatch } from "./client-watch.ts"
import type { LaunchCapabilities } from "./session-context.ts"
import { removedScratch } from "./test-scratch-removal.ts"

/** What the release reads: the removal and the warning line. */
export interface ScratchRelease {
  readonly capabilities: Pick<LaunchCapabilities, "removeTree" | "warn">
}

/**
 * Makes the launch's temporary directory `<root>/<prefix><unique>` with
 * `make` and registers its release in the scope (see the module comment).
 * Fails as `make` fails, having made nothing.
 */
export const scopedTemporaryDirectoryWith =
  (
    make: (
      root: string,
      prefix: string,
    ) => Effect.Effect<MadeDirectory, TestLaunchFilesFailed>,
  ) =>
  (context: ScratchRelease, watch: ClientWatch, root: string, prefix: string) =>
    Effect.acquireRelease(make(root, prefix), (made) =>
      released(context, watch, root, made),
    )

/** {@link scopedTemporaryDirectoryWith} the disk's `mkdtemp`. */
export const scopedTemporaryDirectory = scopedTemporaryDirectoryWith(
  makeTemporaryDirectory,
)

/**
 * The release of `made`: removed when the client never started or has
 * exited, otherwise left with its one warning line.
 */
const released = (
  context: ScratchRelease,
  watch: ClientWatch,
  root: string,
  made: MadeDirectory,
) =>
  Effect.flatMap(watch.mayRun, (mayRun) =>
    Bool.match(mayRun, {
      onTrue: () =>
        context.capabilities.warn(
          String.ReducerConcat.combineAll([
            `tarlatan: left ${made.path} in place: `,
            "the client may still be running",
          ]),
        ),
      onFalse: () => removedScratch(context, root, made),
    }),
  )
