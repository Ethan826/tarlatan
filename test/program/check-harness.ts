// The harness of the `tl check` Program tests (dogfood-26): a check's
// context over the session harness's capabilities, with the real export
// over the harness's repository, the real check files and either the real
// holder (Node and `tl-test`'s holder script) or a stand-in run; the
// `checks` blocks the tests configure; and the steps every test takes.
import { Effect, Option } from "effect"
import { Exited, type ChecksSetting } from "../../src/domain/check-endings.ts"
import { RunEnded, CommandExited } from "../../src/domain/test-holder.ts"
import { testLimits } from "../../src/domain/test-runs.ts"
import { runCheck } from "../../src/program/check.ts"
import type {
  CheckCapabilities,
  CheckContext,
  RunEntry,
} from "../../src/program/check-context.ts"
import { exportTreeWith } from "../../src/program/check-export.ts"
import { outputFollower } from "../../src/program/check-follow.ts"
import { waiveCheck } from "../../src/program/check-waive.ts"
import { checkFiles } from "../../src/runtime/check-files.ts"
import { startGit } from "../../src/runtime/git.ts"
import {
  runTestGroup,
  watchInterruptions,
} from "../../src/runtime/test-group.ts"
import { node } from "../facade/tl-test-environment.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import { implementerEdit, implemented } from "./handoff-steps.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** `tl-test`'s holder script, as production starts it. */
const holderScript = `${import.meta.dirname}/../../src/runtime/test-holder.ts`

/** The real run of one entry under the holder, as production runs it. */
export const realRunEntry: RunEntry = (run, started) =>
  Effect.scoped(
    Effect.flatMap(watchInterruptions, (watch) =>
      runTestGroup(
        {
          ...run,
          node: node.path,
          holderScript,
          graceAfterExitSeconds: testLimits.graceAfterExitSeconds,
          graceAtEndSeconds: testLimits.graceAtEndSeconds,
        },
        watch,
        started,
      ),
    ),
  )

/** A stand-in run: every entry exits 0 at once, and no holder is started. */
export const exitsZero: RunEntry = () =>
  Effect.succeed(
    new RunEnded({
      end: new CommandExited({ code: 0 }),
      limitSignalFirst: false,
      elapsedMillis: 5,
    }),
  )

/** A stand-in run: every entry exits 1 at once. */
export const exitsOne: RunEntry = () =>
  Effect.succeed(
    new RunEnded({
      end: new CommandExited({ code: 1 }),
      limitSignalFirst: false,
      elapsedMillis: 5,
    }),
  )

/** One command, `test`, running `argv` within `timeoutSeconds`. */
export const oneCommand = (
  argv: readonly [string, ...Array<string>] = ["true"],
  timeoutSeconds = 30,
): ChecksSetting => ({
  setup: Option.none(),
  commands: [{ name: "test", argv, timeoutSeconds, stopOnFailure: false }],
})

/** The ending a stand-in run that exits 0 gives. */
export const exitedZero = new Exited({ code: 0 })

/**
 * A check's context over `harness`, with `checks` configured and the
 * capabilities `overrides` gives in place of the defaults: the stand-in
 * run that exits 0, the real export, the real files, and the follower of
 * `--follow` over the files and `show` in force, so a test that passes its
 * own `show` sees what `--follow` shows.
 */
export const checkContextOf = (
  harness: Harness,
  checks: Option.Option<ChecksSetting>,
  overrides: Partial<CheckCapabilities> = {},
): CheckContext => {
  const files = overrides.checkFiles ?? checkFiles
  const show = overrides.show ?? harness.context.capabilities.show
  return {
    capabilities: {
      ...harness.context.capabilities,
      exportTree: exportTreeWith(startGit)(emptyHome, harness.dir),
      runEntry: exitsZero,
      checkFiles,
      followEntry: outputFollower(files, show),
      ...overrides,
    },
    settings: { stateDir: harness.dir, checks },
  }
}

/**
 * Opens a session and runs the implementer with `--waive`, so a live test,
 * whose real clock leaves the harness's usage readings stale, never meets
 * a quota hold (correction F11).
 */
export const afterWaivedImplement = (harness: Harness) =>
  Effect.andThen(opened(harness), implemented(harness, implementerEdit, true))

/** `tl check` over `context`, with `--again` when `again`. */
export const checked = (context: CheckContext, again = false) =>
  runCheck(context, { again })

/** `tl check waive --note <note>` over `context`. */
export const waived = (context: CheckContext, note = "tools are down") =>
  waiveCheck(context, note)
