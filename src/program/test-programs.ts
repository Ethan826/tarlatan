// The programs a launch with test commands runs: each command's program
// found by preflight, Node found on the client's PATH and its version read.
import { Array as Arr, Effect, Option } from "effect"
import {
  type ConfiguredTestCommand,
  NodeUnusable,
  TestProgramMissing,
} from "../domain/test-commands.ts"
import {
  nodeCandidates,
  nodeVersionVerdict,
  programCandidates,
} from "../features/test-launch-node.ts"
import { isExecutableFile } from "../runtime/test-launch-files.ts"
import type { SessionContext } from "./session-context.ts"
import { realOf } from "./test-real-paths.ts"

/**
 * Preflight of one command (design "Preflight"; ruling 7): its program,
 * an absolute path, a name on the client's `PATH` or a path relative to
 * the worktree, must be an executable regular file, else
 * {@link TestProgramMissing}. Nothing is started.
 */
export const preflight =
  (searchPath: Option.Option<string>, worktree: string) =>
  (command: ConfiguredTestCommand) =>
    Effect.flatMap(
      Effect.findFirst(
        programCandidates(
          Arr.headNonEmpty(command.command),
          searchPath,
          worktree,
        ),
        isExecutableFile,
      ),
      Option.match({
        onNone: () =>
          Effect.fail(
            new TestProgramMissing({
              command: command.name,
              program: Arr.headNonEmpty(command.command),
            }),
          ),
        onSome: () => Effect.void,
      }),
    )

/**
 * Node for `tl-test` (ruling 4): the real path of the first executable
 * `node` on the client environment's `PATH`, a relative or empty entry
 * resolved from tarlatan's working directory `workingDirectory`
 * (correction 3, finding F3), else {@link NodeUnusable}. Nothing is run:
 * its version is read only after its real path passed every check, so a
 * Node found in the worktree is refused first (review finding F1).
 */
export const foundNode = (
  searchPath: Option.Option<string>,
  workingDirectory: string,
) =>
  Effect.gen(function* () {
    const found = yield* Effect.findFirst(
      nodeCandidates(searchPath, workingDirectory),
      isExecutableFile,
    )
    const path = yield* Effect.fromOption(
      found,
      () =>
        new NodeUnusable({
          reason: "no node is on the client environment's PATH",
        }),
    )
    return yield* realOf("Node", path)
  })

/**
 * Requires that `<node> --version`, read with every `NODE_*` and `BUN_*`
 * variable cleared, reports 26 or later (ruling 4), else
 * {@link NodeUnusable}. It runs `node` outside the sandbox, so it is the
 * last check, after Node's real path has been refused anywhere the agent
 * may write (review finding F1).
 */
export const nodeVersionChecked = (context: SessionContext, node: string) =>
  Effect.gen(function* () {
    const version = yield* Effect.mapError(
      context.capabilities.readNodeVersion(node),
      (failed) =>
        new NodeUnusable({
          reason: `${node} --version did not run: ${failed.reason}`,
        }),
    )
    yield* Effect.fromResult(
      nodeVersionVerdict(node, version.exitCode, version.stdout),
    )
  })
