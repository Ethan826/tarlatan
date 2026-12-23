// A launch with test commands, after admission (design
// 2026-11-30-agent-run-tests-design.md, "The profile", "Configuration and
// the binding", "Removing the temporary directory"; dogfood-11 rulings 3,
// 4, 5 and 8). The op id exists only from admission on, and the profile
// names the launch's temporary directory, so these run after it, under the
// project lock: the temporary directory
// `<scratch>/<sessionId>.<opId>.<unique>`, mode 0700; the fixed launch
// file `<stateDir>/tl-test.json` and its kept copy
// `<stateDir>/<sessionId>.<opId>.tl-test.json`, both naming that
// directory; the launcher `<stateDir>/tl-test.sh`; and the profile with
// test commands. A failure here leaves the grant to the next settle step,
// as a failed brief publication does.
//
// Once the directory is made its release is a finalizer of the command's
// scope (launch-scratch.ts; dogfood-33 ruling 2): when the client never
// started or has exited, whatever ended the command, the directory is
// removed; while the client may still run, as after an interruption, it is
// left in place and named in one line on stderr. Removal: its identity is
// read without following a link and compared with the one it was made
// with (a mismatch leaves it and warns), it is renamed into the scratch
// directory's `removed` directory, out of the sandbox's reach, and then
// removed by `shutil.rmtree` (remove-tree.ts). A removal that fails or is
// skipped is one warning line on the command's error output, never an
// event and never a failure of the step.
import { Array as Arr, Effect, Option, type Scope } from "effect"
import type { OpId } from "../domain/ids.ts"
import { TestLaunchFilesFailed } from "../domain/test-commands.ts"
import type { OpenSession } from "../domain/session-state.ts"
import type { ClientWatch } from "./client-watch.ts"
import { scopedTemporaryDirectory } from "./launch-scratch.ts"
import {
  clientEnvironment,
  testingEnvironment,
} from "../features/client-environment.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import type { TestCommandRefused } from "../format/claude-test-settings.ts"
import type { TestBrief } from "../format/test-brief.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { type AdmittedLaunch, nothingAdmitted } from "./launch-plan.ts"
import type { SessionContext } from "./session-context.ts"
import {
  type CheckedTestLaunch,
  checkedTestLaunch,
  testBriefOf,
  type TestLaunchRefusal,
} from "./test-launch.ts"
import { launchFilesWritten, profilePublished } from "./test-launch-writing.ts"

/**
 * Why the post-admission step of a launch with test commands stopped; none of
 * these is a check.
 */
export type TestLaunchFailure =
  | TestLaunchFilesFailed
  | TestCommandRefused
  | ProfilePathUnsafe
  | CheckCommandRefused
  | StateFileFailed

/**
 * What `implement` and `correct` prepare for an editing launch before admission
 * (ruling 3).
 */
export interface EditingLaunch {
  /**
   * What the brief says of the test commands; none without them, so the brief
   * is v0.2.1's.
   */
  readonly tests: Option.Option<TestBrief>
  /**
   * The post-admission step; makes nothing without test commands. The
   * temporary directory it makes is released with the scope, by `watch`
   * (launch-scratch.ts).
   */
  readonly admitted: (
    opId: OpId,
    watch: ClientWatch,
  ) => Effect.Effect<AdmittedLaunch, TestLaunchFailure, Scope.Scope>
}

/** An editing launch without test commands. */
const withoutTests: EditingLaunch = {
  tests: Option.none(),
  admitted: nothingAdmitted,
}

/**
 * The editing client's environment from tarlatan's own, by the configured
 * test commands (ruling 6): `clientEnvironment` without them, as v0.2.1
 * gave it, and `testingEnvironment`, which raises the default Bash
 * timeout, with them.
 */
export const editingEnvironment = (
  context: SessionContext,
): ((
  parent: Readonly<Record<string, string>>,
) => Readonly<Record<string, string>>) =>
  Arr.isReadonlyArrayEmpty(context.settings.testCommands)
    ? clientEnvironment
    : testingEnvironment

/**
 * The brief's `tests` input: absent without test commands, so the brief is
 * v0.2.1's byte for byte.
 */
export const briefTests = (
  launch: EditingLaunch,
): { readonly tests?: TestBrief } =>
  Option.match(launch.tests, {
    onNone: () => ({}),
    onSome: (tests) => ({ tests }),
  })

/**
 * The editing launch's preparation before admission. Without test
 * commands it publishes v0.2.1's profile for the session's worktree and
 * the check commands, exactly as before, and looks nothing else up. With
 * them it runs every check (`checkedTestLaunch`) and leaves the profile to
 * the post-admission step, since the profile names the launch's temporary
 * directory.
 */
export const preparedEditingLaunch = (
  context: SessionContext,
  session: OpenSession,
): Effect.Effect<
  EditingLaunch,
  TestLaunchRefusal | ProfilePathUnsafe | CheckCommandRefused | StateFileFailed
> =>
  Arr.isReadonlyArrayEmpty(context.settings.testCommands)
    ? Effect.as(
        context.capabilities.publishClaudeProfile(
          session.opened.worktree,
          context.settings.checkCommands,
        ),
        withoutTests,
      )
    : Effect.map(checkedTestLaunch(context, session), (checked) =>
        withTests(context, session, checked),
      )

/**
 * The post-admission step of a checked launch for the op `opId` (see the
 * module comment): makes the temporary directory, its release in the
 * scope read by `watch` (launch-scratch.ts), then writes both launch
 * files, the launcher and the profile. Fails with `TestLaunchFilesFailed`
 * for a file it could not make, and as `claudeTestSettings` fails; the
 * directory, once made, is removed on either.
 */
export const admittedTestLaunch = (
  context: SessionContext,
  session: OpenSession,
  checked: CheckedTestLaunch,
  opId: OpId,
  watch: ClientWatch,
) =>
  Effect.gen(function* () {
    const { sessionId } = session.opened
    const made = yield* scopedTemporaryDirectory(
      context,
      watch,
      checked.scratchRoot,
      `${sessionId}.${opId}.`,
    )
    yield* launchFilesWritten(context, checked, {
      sessionId,
      opId,
      tmpDir: made.path,
    })
    yield* profilePublished(context, checked, made.path)
    return {
      environment: {},
      permissions: Arr.empty(),
    } satisfies AdmittedLaunch
  })

/** An editing launch with the checked test commands. */
const withTests = (
  context: SessionContext,
  session: OpenSession,
  checked: CheckedTestLaunch,
): EditingLaunch => ({
  tests: Option.some(testBriefOf(checked)),
  admitted: (opId, watch) =>
    admittedTestLaunch(context, session, checked, opId, watch),
})
