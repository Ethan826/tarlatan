// Claude's editing profile for a launch with test commands (design
// 2026-11-30-agent-run-tests-design.md, "The profile"; dogfood-11 ruling
// 5). It is the editing template as it now is (claude-settings.ts, which
// since dogfood-23 also denies the outward tools) with three additions
// and nothing removed: the launcher with arguments as one
// `Bash(...)` rule after the check commands; the sandbox's `allowWrite`,
// the launch's temporary directory and the real paths of the configured
// `writablePaths`, sorted and without repeats; and `denyWrite` extended
// by the launcher, the launch file, the state directory and tarlatan's
// root, which holds `src/` and `node_modules`, both imported by `tl-test`.
// Every existing rule stays, in place. The same inputs give the same
// bytes. A launch without test commands renders `claudeEditingSettings`'
// bytes, the editing template as it now is.
//
// A second guard re-checks what the decoder and the launch checked: the
// test commands (test-commands.ts), every path the additions bind (one
// that is not a plain absolute path, or holds a `.` or `..` component, is
// `ProfilePathUnsafe`; correction 3, finding F4), and a worktree, the
// temporary directory or a `writablePaths` path inside the state
// directory or tarlatan's root, ignoring letter case (owner's ruling R1)
// or by file system identity (owner's ruling R2; correction 5, finding
// F2), whose denial would then cover the worktree or win over the grant
// (review finding F6). The identity lookup is injected, so this module
// still reads no file itself. `testProfileRefusal` runs the same guard
// on what is known before admission (review finding F3).
import { Option, Result, Schema } from "effect"
import type { RecordedGitIdentity } from "../domain/session.ts"
import {
  type CheckCommandRefused,
  claudeEditingSettings,
  ProfilePathUnsafe,
  profileFor,
  settingsText,
} from "./claude-settings.ts"
import { testCommandsRefusal } from "./test-commands.ts"
import {
  pathRefusal,
  boundPaths,
  planPaths,
  sortedUnique,
  type TestProfileInput,
  type TestProfilePlan,
} from "./claude-test-paths.ts"

const testCommandRefusedClass = Schema.TaggedError<TestCommandRefused>()
/**
 * A test command the profile will not allow: one the configuration
 * decoder would refuse, with its reason. Decoding refuses it first; this
 * is the profile's second guard (dogfood-11 ruling 5). A refusal.
 */
export class TestCommandRefused extends testCommandRefusedClass(
  "TestCommandRefused",
  {
    reason: Schema.String,
  },
) {}

/**
 * The settings file's text for the recorded worktree `identity`, the
 * configured `checkCommands` and the launch's test additions `tests`
 * (dogfood-11 ruling 5), with a final newline. Fails as
 * `claudeEditingSettings` fails, then with {@link TestCommandRefused} for
 * a test command the decoder would refuse, then with `ProfilePathUnsafe`
 * naming the first of the launcher, the launch file, the state directory,
 * tarlatan's root, the temporary directory and the `writablePaths` that is
 * not a plain absolute path, or the first of the worktree, the temporary
 * directory and the `writablePaths` that lies in the state directory or
 * tarlatan's root. Nothing is rendered before every check passes.
 */
export const claudeTestSettings = (
  identity: RecordedGitIdentity,
  checkCommands: ReadonlyArray<string>,
  tests: TestProfileInput,
): Result.Result<
  string,
  ProfilePathUnsafe | CheckCommandRefused | TestCommandRefused
> =>
  Result.flatMap(claudeEditingSettings(identity, checkCommands), () =>
    Option.match(
      testsRefusal(identity, tests, boundPaths(tests), [
        tests.tmpDir,
        ...tests.writablePaths,
      ]),
      {
        onSome: Result.fail,
        onNone: () =>
          Result.succeed(
            settingsText(testProfileFor(identity, checkCommands, tests)),
          ),
      },
    ),
  )

/**
 * The refusal {@link claudeTestSettings} would give for every input known
 * before admission, or none (dogfood-11 ruling 3; review finding F3): the
 * check commands, the test commands, an unplain launcher, launch file,
 * state directory, tarlatan's root or `writablePaths` path, and a worktree
 * or `writablePaths` path in the state directory or tarlatan's root. A
 * launch runs it before admission, so these refuse with nothing reserved;
 * the profile's own guard still checks the temporary directory after.
 */
export const testProfileRefusal = (
  identity: RecordedGitIdentity,
  checkCommands: ReadonlyArray<string>,
  plan: TestProfilePlan,
): Option.Option<
  ProfilePathUnsafe | CheckCommandRefused | TestCommandRefused
> =>
  Result.match(claudeEditingSettings(identity, checkCommands), {
    onFailure: (
      refused,
    ): Option.Option<
      ProfilePathUnsafe | CheckCommandRefused | TestCommandRefused
    > => Option.some(refused),
    onSuccess: () =>
      testsRefusal(identity, plan, planPaths(plan), plan.writablePaths),
  })

/**
 * The second guard's first refusal: a test command, an unplain path among
 * `bound`, the worktree in a denied directory, or a path among `granted`
 * in a denied directory.
 */
const testsRefusal = (
  identity: RecordedGitIdentity,
  plan: TestProfilePlan,
  bound: ReadonlyArray<string>,
  granted: ReadonlyArray<string>,
): Option.Option<ProfilePathUnsafe | TestCommandRefused> =>
  Option.orElse(
    Option.map(
      testCommandsRefusal(plan.testCommands),
      (reason) => new TestCommandRefused({ reason }),
    ),
    () => pathRefusal(identity, plan, bound, granted),
  )

/** The template's value with the test additions (see the module comment). */
const testProfileFor = (
  identity: RecordedGitIdentity,
  checkCommands: ReadonlyArray<string>,
  tests: TestProfileInput,
) => {
  const base = profileFor(identity, checkCommands)
  return {
    ...base,
    permissions: {
      ...base.permissions,
      allow: [...base.permissions.allow, `Bash(${tests.launcher} *)`],
    },
    sandbox: {
      ...base.sandbox,
      filesystem: {
        denyWrite: [
          ...base.sandbox.filesystem.denyWrite,
          tests.launcher,
          tests.launchFile,
          tests.stateDir,
          tests.tarlatanRoot,
        ],
        allowWrite: sortedUnique([tests.tmpDir, ...tests.writablePaths]),
      },
    },
  }
}
