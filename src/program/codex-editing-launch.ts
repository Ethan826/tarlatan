// A Codex editor's preparation (Codex editing design, "The named profile",
// "Delivering the profile", "Environment and `HOME`" and "`tl-test` under
// Codex"; owner, D1, D5, D6 and D9). Before admission, in this order: a
// test command naming `writablePaths` is refused
// (`WritablePathsNeedClaude`); the Codex home is prepared and the login
// checked, as for a review; the start tree is listed with directories
// (`git ls-tree -r -t`) for its nested protected paths; with test commands
// every check of a launch with them runs (test-launch.ts), Claude's
// profile checks included, the stricter option; the scratch directory is
// prepared; and the profile is rendered once against a stand-in temporary
// directory in the scratch directory, so every refusal it can make but the
// directory's own name is made before admission. After admission: the
// temporary directory `<scratch>/<sessionId>.<opId>.<unique>`, mode 0700,
// made with or without test commands; with them the launch files and the
// launcher, naming it; then the profile, written to the Codex home's
// `config.toml` with the state files' atomic write (0600), read back and
// compared byte for byte, a mismatch `StateFileFailed`. The launch's
// environment gains `TMPDIR`, `TMP` and `TEMP`, the directory, and
// `TMPPREFIX`, `<directory>/zsh` (dogfood-52 ruling 1); the directory's
// release is a finalizer of the command's scope, as `tl-test`'s is: removed
// once the client never started or has exited, otherwise left and named
// (launch-scratch.ts; dogfood-33 ruling 2).
import { Array as Arr, Effect, Equivalence, Option, Record } from "effect"
import type { OpId } from "../domain/ids.ts"
import { WritablePathsNeedClaude } from "../domain/test-commands.ts"
import type { Revision } from "../domain/ids.ts"
import { zshPrefixVariable } from "../domain/review-temporary.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  type CodexEditingConfigInput,
  codexEditingConfig,
  temporaryVariables,
  zshPrefixOf,
} from "../format/codex-editing-config.ts"
import { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { ClientWatch } from "./client-watch.ts"
import { scopedTemporaryDirectory } from "./launch-scratch.ts"
import { utf8Bytes } from "./client-output.ts"
import { codexHomePaths } from "./codex-home.ts"
import type { SessionContext } from "./session-context.ts"
import { startTreePaths } from "./start-tree.ts"
import type { EditingLaunch } from "./test-launch-admitted.ts"
import {
  type CheckedTestLaunch,
  checkedTestLaunch,
  testBriefOf,
} from "./test-launch.ts"
import { launchFilesWritten } from "./test-launch-writing.ts"
import { preparedScratchRoot } from "./test-scratch.ts"

/** What the post-admission step binds, every check passed. */
interface CodexLaunchPlan {
  readonly session: OpenSession
  readonly checked: Option.Option<CheckedTestLaunch>
  readonly scratchRoot: string
  readonly startTree: ReadonlyArray<string>
}

/** Whether two byte lists are equal, byte by byte. */
const sameBytes = Arr.makeEquivalence(Equivalence.strictEqual<number>())

/** The stand-in temporary directory's name the profile is checked with. */
const profileCheckName = "profile-check"

/**
 * The Codex editor's launch for `session` from the start tree `start`
 * (see the module comment): every check before admission, and the
 * post-admission step.
 */
export const preparedCodexEditing = (
  context: SessionContext,
  session: OpenSession,
  start: Revision,
) =>
  Effect.gen(function* () {
    yield* writablePathsRefused(context)
    yield* context.capabilities.prepareCodexHome
    const identity = session.opened.worktree
    const startTree = yield* startTreePaths(
      context.capabilities.handoffGit(identity),
      start,
    )
    const checked = Arr.isReadonlyArrayEmpty(context.settings.testCommands)
      ? Option.none<CheckedTestLaunch>()
      : Option.some(yield* checkedTestLaunch(context, session))
    const scratchRoot = yield* Option.match(checked, {
      onNone: () => preparedScratchRoot(context.settings.testRoots.scratchRoot),
      onSome: (launch) => Effect.succeed(launch.scratchRoot),
    })
    const plan = { session, checked, scratchRoot, startTree }
    yield* profileChecked(context, plan)
    const launch: EditingLaunch = {
      tests: Option.map(checked, testBriefOf),
      admitted: (opId, watch) =>
        admittedCodexEditing(context, plan, opId, watch),
    }
    return launch
  })

/**
 * The variables a Codex editor's launch adds to its environment: each of
 * `TMPDIR`, `TMP` and `TEMP` set to `tmpDir` (D6), and `TMPPREFIX` set to
 * `<tmpDir>/zsh` (dogfood-52 ruling 1).
 */
export const temporaryEnvironment = (
  tmpDir: string,
): Readonly<Record<string, string>> =>
  Record.fromEntries([
    ...Arr.map(temporaryVariables, (name) => [name, tmpDir] as const),
    [zshPrefixVariable, zshPrefixOf(tmpDir)] as const,
  ])

/**
 * Renders the profile against a stand-in temporary directory in the
 * scratch directory, so every refusal but the directory's own name comes
 * before admission.
 */
const profileChecked = (context: SessionContext, plan: CodexLaunchPlan) =>
  Effect.fromResult(
    codexEditingConfig(configInput(context, plan, standInOf(plan))),
  )

/** The stand-in: `<scratch>/<sessionId>.profile-check`, never made. */
const standInOf = (plan: CodexLaunchPlan): string =>
  `${plan.scratchRoot}/${plan.session.opened.sessionId}.${profileCheckName}`

/** Refuses test commands that name `writablePaths` (D5). */
const writablePathsRefused = (context: SessionContext) =>
  Arr.match(
    Arr.flatMap(
      context.settings.testCommands,
      (command) => command.writablePaths,
    ),
    {
      onEmpty: () => Effect.void,
      onNonEmpty: (paths) =>
        Effect.fail(new WritablePathsNeedClaude({ paths })),
    },
  )

/**
 * The post-admission step for the op `opId` (see the module comment); the
 * directory's release is in the scope, read by `watch`.
 */
const admittedCodexEditing = (
  context: SessionContext,
  plan: CodexLaunchPlan,
  opId: OpId,
  watch: ClientWatch,
) =>
  Effect.gen(function* () {
    const { sessionId } = plan.session.opened
    const made = yield* scopedTemporaryDirectory(
      context,
      watch,
      plan.scratchRoot,
      `${sessionId}.${opId}.`,
    )
    yield* Option.match(plan.checked, {
      onNone: () => Effect.void,
      onSome: (checked) =>
        launchFilesWritten(context, checked, {
          sessionId,
          opId,
          tmpDir: made.path,
        }),
    })
    yield* profileWritten(context, configInput(context, plan, made.path))
    return {
      environment: temporaryEnvironment(made.path),
      permissions: Arr.empty(),
    }
  })

/** The profile's inputs for the launch with temporary directory `tmpDir`. */
const configInput = (
  context: SessionContext,
  plan: CodexLaunchPlan,
  tmpDir: string,
): CodexEditingConfigInput => ({
  identity: plan.session.opened.worktree,
  codexHome: codexHomePaths(context.settings.stateDir).codexHome,
  tmpDir,
  startTree: plan.startTree,
})

/**
 * Renders the profile, publishes it as the Codex home's `config.toml`,
 * reads it back and compares the bytes (D1); a mismatch is
 * `StateFileFailed`, and nothing launches.
 */
const profileWritten = (
  context: SessionContext,
  input: CodexEditingConfigInput,
) =>
  Effect.gen(function* () {
    const { stateFiles } = context.capabilities
    const path = codexHomePaths(context.settings.stateDir).config
    const bytes = yield* utf8Bytes(
      yield* Effect.fromResult(codexEditingConfig(input)),
    )
    yield* stateFiles.publish(path, bytes)
    const read = yield* stateFiles.read(path)
    if (!sameBytes(Arr.fromIterable(read), Arr.fromIterable(bytes))) {
      return yield* new StateFileFailed({
        path,
        reason: "the profile read back differs from the bytes written",
      })
    }
  })
