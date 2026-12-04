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
// as a failed brief publication does, and the directory in the scratch
// directory for the owner to remove.
//
// Once the attempt has settled, after batch F and step 8 and never on an
// interruption, the directory is removed: its identity is read without
// following a link and compared with the one it was made with (a
// mismatch leaves it and warns), it is renamed into the scratch
// directory's `removed` directory, out of the sandbox's reach, and then
// removed by `shutil.rmtree` (remove-tree.ts). A removal that fails or is
// skipped is one warning line on the command's error output, never an
// event and never a failure of the step.
import {
  Array as Arr,
  Effect,
  Match,
  Option,
  Result,
  String,
  pipe,
} from "effect"
import { basename } from "node:path"
import type { OpId } from "../domain/ids.ts"
import {
  type ConfiguredTestCommand,
  TestLaunchFilesFailed,
} from "../domain/test-commands.ts"
import type { TestCommandSpec } from "../domain/test-runs.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { claudeTestSettings } from "../format/claude-test-settings.ts"
import { testLauncherText, testLaunchText } from "../format/test-launcher.ts"
import type { TreeRemoval } from "../runtime/remove-tree.ts"
import {
  type EntryIdentity,
  entryIdentity,
  makeTemporaryDirectory,
  type MadeDirectory,
  renameEntry,
  writeLauncher,
} from "../runtime/test-launch-files.ts"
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
import type { StateFileFailed } from "../runtime/state-files.ts"
import { type AdmittedLaunch, nothingAdmitted } from "./attempt.ts"
import { claudeSettingsPath } from "./claude-profile.ts"
import { utf8Bytes } from "./client-output.ts"
import type { SessionContext } from "./session-context.ts"
import {
  type CheckedTestLaunch,
  checkedTestLaunch,
  keptLaunchPath,
  profilePlanOf,
  removedDirectoryName,
  testBriefOf,
  type TestLaunchRefusal,
  testLauncherPath,
  testLaunchFilePath,
} from "./test-launch.ts"

/** Why the post-admission step of a launch with test commands stopped; none of these is a check. */
export type TestLaunchFailure =
  | TestLaunchFilesFailed
  | TestCommandRefused
  | ProfilePathUnsafe
  | CheckCommandRefused
  | StateFileFailed

/** What `implement` and `correct` prepare for an editing launch before admission (ruling 3). */
export interface EditingLaunch {
  /** What the brief says of the test commands; none without them, so the brief is v0.2.1's. */
  readonly tests: Option.Option<TestBrief>
  /** The post-admission step; makes nothing without test commands. */
  readonly admitted: (
    opId: OpId,
  ) => Effect.Effect<AdmittedLaunch, TestLaunchFailure>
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

/** The brief's `tests` input: absent without test commands, so the brief is v0.2.1's byte for byte. */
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

/** An editing launch without test commands. */
const withoutTests: EditingLaunch = {
  tests: Option.none(),
  admitted: nothingAdmitted,
}

/** An editing launch with the checked test commands. */
const withTests = (
  context: SessionContext,
  session: OpenSession,
  checked: CheckedTestLaunch,
): EditingLaunch => ({
  tests: Option.some(testBriefOf(checked)),
  admitted: (opId) => admittedTestLaunch(context, session, checked, opId),
})

/**
 * The post-admission step of a checked launch for the op `opId` (see the
 * module comment): makes the temporary directory, writes both launch
 * files, the launcher and the profile, and returns the removal to run once
 * the attempt has settled. Fails with `TestLaunchFilesFailed` for a file
 * it could not make, and as `claudeTestSettings` fails.
 */
export const admittedTestLaunch = (
  context: SessionContext,
  session: OpenSession,
  checked: CheckedTestLaunch,
  opId: OpId,
) =>
  Effect.gen(function* () {
    const { sessionId } = session.opened
    const made = yield* makeTemporaryDirectory(
      checked.scratchRoot,
      `${sessionId}.${opId}.`,
    )
    const launchFile = testLaunchFilePath(checked.stateDir)
    const launch = testLaunchText({
      worktree: checked.identity.path,
      tmpDir: made.path,
      testCommands: Arr.map(checked.testCommands, specOf),
    })
    const bytes = yield* utf8Bytes(launch)
    yield* publishedLaunch(context, launchFile, bytes)
    yield* publishedLaunch(
      context,
      keptLaunchPath(checked.stateDir, sessionId, opId),
      bytes,
    )
    const launcher = testLauncherPath(checked.stateDir)
    yield* writeLauncher(
      launcher,
      testLauncherText({
        node: checked.node,
        script: checked.script,
        launchFile,
      }),
    )
    const settings = yield* Effect.fromResult(
      claudeTestSettings(checked.identity, context.settings.checkCommands, {
        ...profilePlanOf(checked),
        tmpDir: made.path,
      }),
    )
    yield* context.capabilities.stateFiles.publish(
      claudeSettingsPath(context.settings.stateDir),
      yield* utf8Bytes(settings),
    )
    return {
      afterSettled: removedScratch(context, checked.scratchRoot, made),
    } satisfies AdmittedLaunch
  })

/**
 * Removes a launch's temporary directory `made` once the attempt has
 * settled (ruling 8; see the module comment). Never fails: what it could
 * not do is one warning line.
 */
export const removedScratch = (
  context: SessionContext,
  scratchRoot: string,
  made: MadeDirectory,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const { removeTree } = context.capabilities
    const warn = oneLineWarning(context)
    const now = yield* entryIdentity(made.path)
    if (!Option.exists(now, isSameDirectory(made))) {
      return yield* warn(
        `tarlatan: left ${made.path} in place: it is not the directory this launch made`,
      )
    }
    const target = `${scratchRoot}/${removedDirectoryName}/${basename(made.path)}`
    const renamed = yield* Effect.result(renameEntry(made.path, target))
    return yield* Result.match(renamed, {
      onFailure: (failed) =>
        warn(
          `tarlatan: left ${made.path} in place: it could not be moved aside (${failed.reason})`,
        ),
      onSuccess: () =>
        Effect.flatMap(removeTree(target), warnedRemoval(context, target)),
    })
  })

/** The warning, if any, for how the removal of `target` ended. */
const warnedRemoval =
  (context: SessionContext, target: string) => (removal: TreeRemoval) =>
    Match.valueTags(removal, {
      TreeRemoved: () => Effect.void,
      TreeRemovalSkipped: () =>
        oneLineWarning(context)(
          `tarlatan: left ${target}: this Python's shutil.rmtree does not avoid symlink attacks`,
        ),
      TreeRemovalFailed: (failed) =>
        oneLineWarning(context)(
          `tarlatan: could not remove ${target}: ${failed.reason}`,
        ),
    })

/** Any run of whitespace, line breaks included. */
const whitespaceRun = /\s+/g

/**
 * The context's warning, given one line: every run of whitespace, a line
 * break included, becomes one space, so a removal's warning is one line on
 * the command's error output whatever a reason holds (ruling 8; review
 * finding F7).
 */
const oneLineWarning = (context: SessionContext) => (line: string) =>
  context.capabilities.warn(
    pipe(line, String.replace(whitespaceRun, " "), String.trim),
  )

/** Whether an entry is still the directory `made`: the same device and inode, a directory and not a link. */
const isSameDirectory =
  (made: MadeDirectory) =>
  (entry: EntryIdentity): boolean =>
    entry.device === made.device &&
    entry.inode === made.inode &&
    entry.directory &&
    !entry.link

/** A configured command as the launch file holds it: Domain's spec, without `writablePaths`. */
const specOf = (command: ConfiguredTestCommand): TestCommandSpec => ({
  name: command.name,
  command: command.command,
  files: command.files,
  env: command.env,
  timeLimitSeconds: command.timeLimitSeconds,
  maxFiles: command.maxFiles,
})

/** Publishes a launch file at `path`; a failure is `TestLaunchFilesFailed`. */
const publishedLaunch = (
  context: SessionContext,
  path: string,
  bytes: Uint8Array,
) =>
  Effect.mapError(
    context.capabilities.stateFiles.publish(path, bytes),
    (failed) => new TestLaunchFilesFailed({ path, reason: failed.reason }),
  )
