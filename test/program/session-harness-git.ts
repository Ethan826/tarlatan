// The made-up worktree's handoff git work (dogfood-22): `implement` now
// takes its start snapshot through the handoff's git, so a made-up
// worktree, where no git can run, answers the attribute checks, the
// snapshot and the drift paths from a script, and records each snapshot it
// takes. HEAD and the brief's changed paths still run real git, as before.
// Also the harness's settings, apart so the builder stays within its size.
import { Effect, Option } from "effect"
import { userInfo } from "node:os"
import { Clients } from "../../src/domain/clients.ts"
import { defaultClientModels } from "../../src/domain/codex-model.ts"
import { type Revision } from "../../src/domain/ids.ts"
import {
  defaultSourcedPolicy,
  noPolicySettings,
  PolicySources,
  plainSettings,
  resolvedPolicy,
  type SourcedPolicy,
} from "../../src/domain/policy-sources.ts"
import { defaultPolicy } from "../../src/domain/policy.ts"
import { Roles } from "../../src/domain/roles.ts"
import { SnapshotRefused } from "../../src/domain/snapshot.ts"
import type { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { defaultTaskReviewSetting } from "../../src/domain/task-rulings.ts"
import { allocationsInFallback } from "../../src/features/admission.ts"
import { ownerOnly } from "../../src/features/counting.ts"
import { clientAreaOf } from "../../src/features/test-launch-paths.ts"
import type {
  SessionContext,
  SessionSettings,
} from "../../src/program/session-context.ts"
import type { ChangedPathsUnread } from "../../src/program/session-errors.ts"
import type { HandoffGit } from "../../src/program/session-git.ts"
import type { GitOutput } from "../../src/runtime/git-runners.ts"
import { fakeKeptTree } from "./session-harness-fakes.ts"
import { pins, project, repositoryRoot } from "./session-harness-constants.ts"

/**
 * What the made-up worktree's snapshot answers; a test changes it before a
 * command. `tree` none is {@link fakeKeptTree}, the tree the fake keeper
 * keeps, so a session's snapshot equals its current tree by default;
 * `refused` fails the snapshot's raw checks; `pathChanges` is the raw
 * `diff-tree` output the drift paths decode, empty output when none;
 * `pathChangesFail`, when some, is the failure the pinned runner itself
 * returns instead, as it does for output that is not UTF-8;
 * `ignoredFail`, when some, is the failure of the ignored protected paths'
 * read, which otherwise finds none.
 */
export interface SnapshotScript {
  tree: Option.Option<Revision>
  refused: boolean
  pathChanges: Option.Option<GitOutput>
  pathChangesFail: Option.Option<GitCommandFailed>
  ignoredFail: Option.Option<ChangedPathsUnread>
}

/** A fresh script: the fake tree, passing, no differing path. */
export const freshSnapshotScript = (): SnapshotScript => ({
  tree: Option.none(),
  refused: false,
  pathChanges: Option.none(),
  pathChangesFail: Option.none(),
  ignoredFail: Option.none(),
})

/** Empty, successful `diff-tree` output. */
const noPaths: GitOutput = { exitCode: 0, stdout: "", stderr: "" }

/**
 * The made-up worktree's handoff git over `real`: the attribute checks
 * pass, the snapshot answers by `script` and records its base in `calls`,
 * the drift paths and the ignored protected paths answer by `script`;
 * HEAD and the changed paths are `real`'s.
 */
export const madeUpHandoffGit =
  (
    real: SessionContext["capabilities"]["handoffGit"],
    script: SnapshotScript,
    calls: Array<Revision>,
  ): SessionContext["capabilities"]["handoffGit"] =>
  (identity): HandoffGit => ({
    ...real(identity),
    checkAttributes: () => Effect.void,
    ignoredProtected: () =>
      Effect.suspend(() =>
        Option.match(script.ignoredFail, {
          onNone: () => Effect.succeed([]),
          onSome: Effect.fail,
        }),
      ),
    snapshot: (base) =>
      Effect.suspend(() => {
        calls.push(base)
        const tree = Option.getOrElse(script.tree, () => fakeKeptTree)
        return script.refused
          ? Effect.fail(new SnapshotRefused({ tree, mismatches: [] }))
          : Effect.succeed(tree)
      }),
    pathChanges: () =>
      Effect.suspend(() =>
        Option.match(script.pathChangesFail, {
          onNone: () =>
            Effect.succeed(Option.getOrElse(script.pathChanges, () => noPaths)),
          onSome: Effect.fail,
        }),
      ),
  })

/**
 * The clients of a configuration naming `"clients": { "reviewer": "codex"
 * }` (dogfood-24 owner ruling 9): Codex reviews every round on the whole
 * tree, as every session did before dogfood-24, each review setting from
 * the configuration. The harness's default, so the Program tests written
 * before the default schedule keep their Codex reviews; a test of the
 * default schedule passes `defaultSourcedPolicy`.
 */
export const plainCodexClients: SourcedPolicy = resolvedPolicy(
  defaultSourcedPolicy,
  { ...noPolicySettings, ...plainSettings(Clients.Codex, Option.none()) },
  PolicySources.Configuration,
)

/**
 * The harness's settings over the state directory `dir`, the
 * configuration's clients resolving to `clients` (dogfood-24 owner ruling
 * 18).
 */
export const harnessSettings = (
  dir: string,
  clients: SourcedPolicy = plainCodexClients,
): SessionSettings => ({
  project,
  stateDir: dir,
  pins,
  acceptedPins: [],
  models: defaultClientModels,
  estimates: {
    [Roles.Implementer]: 15,
    [Roles.Reviewer]: 15,
    [Roles.Corrector]: 15,
  },
  admission: {
    policy: defaultPolicy,
    retirement: ownerOnly,
    allocations: allocationsInFallback,
  },
  checkCommands: [],
  testCommands: [],
  testRoots: {
    home: Option.none(),
    scratchRoot: Option.some(`${dir}/scratch`),
    tarlatanRoot: repositoryRoot,
    workingDirectory: Effect.succeed(dir),
    clientArea: Effect.succeed(clientAreaOf(userInfo().uid)),
  },
  taskReview: defaultTaskReviewSetting,
  clients,
  checks: Option.none(),
  reviewerCacheVariables: [],
})
