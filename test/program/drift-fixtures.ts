// Shared steps of the drift and current-tree Program tests (dogfood-22
// owner rulings 4 to 8): trees distinct from the made-up worktree's kept
// tree, git's raw `diff-tree` records, a made-up worktree whose snapshot
// drifted, attempts appended by hand with or without a kept end, and the
// reasons a refusal carried.
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Finished, Intended, SnapshotKept } from "../../src/domain/events.ts"
import { GrantId, OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import type { StepOutcome } from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { legacyPolicy } from "../../src/domain/client-policy.ts"
import { memberName } from "../../src/domain/member-name.ts"
import { Refusal } from "../../src/features/command-rules.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import { type Harness } from "./session-harness-types.ts"
import { emptyDigest } from "./session-harness-fakes.ts"
import { append, tranche } from "./session-steps.ts"

/** A tree the made-up worktree's snapshot may report instead of its own. */
export const editedTree = Revision.make("1".repeat(40))

/** A second such tree. */
export const secondTree = Revision.make("2".repeat(40))

/** An object id for a raw record's blob. */
const blobA = "a".repeat(40)

/** A second object id. */
const blobB = "b".repeat(40)

/**
 * One raw `diff-tree -z` record: a modification of `path`, its contents
 * changed, as git prints it.
 */
export const modifiedRecord = (path: string) =>
  `:100644 100644 ${blobA} ${blobB} M\0${path}\0`

/** `diff-tree` output holding `records`, exit 0. */
export const rawOutput = (records: ReadonlyArray<string>) => ({
  exitCode: 0,
  stdout: Arr.join(records, ""),
  stderr: "",
})

/**
 * Makes the made-up worktree's next snapshots report `tree`, differing from
 * the current tree in the modified `paths`.
 */
export const driftedTo = (
  harness: Harness,
  tree: Revision,
  paths: ReadonlyArray<string>,
) => {
  harness.snapshotScript.tree = Option.some(tree)
  harness.snapshotScript.pathChanges = Option.some(
    rawOutput(Arr.map(paths, modifiedRecord)),
  )
}

/** The tags of the reasons `exit` was refused with; empty otherwise. */
export const reasonTags = (exit: Exit.Exit<unknown, unknown>) =>
  Option.match(
    Option.filter(
      Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none(),
      Schema.is(CommandRefused),
    ),
    {
      onNone: () => [],
      onSome: (refused) =>
        Arr.map(refused.reasons, (reason) =>
          memberName(Refusal.members, reason),
        ),
    },
  )

/** The reasons `exit` was refused with; empty otherwise. */
export const reasonsOf = (exit: Exit.Exit<unknown, unknown>) =>
  Option.match(
    Option.filter(
      Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none(),
      Schema.is(CommandRefused),
    ),
    { onNone: () => [], onSome: (refused) => refused.reasons },
  )

/**
 * The client the legacy schedule gives `role`: Codex reviews (its gate
 * client), Claude implements and corrects. A hand-appended review is then
 * a gate review when it passes, as a flagless `review` is (dogfood-23
 * owner ruling 1; correction ruling R1(b)).
 */
const scheduledClient = (role: Role) =>
  role === Roles.Reviewer ? legacyPolicy.gate : Clients.Claude

/**
 * An attempt `id` in `role` appended by hand and finished with `outcome`;
 * with `keptEnd`, its end tree kept as that tree for the open session. Its
 * client is the one the legacy schedule gives `role`.
 */
export const handAttempt = (
  harness: Harness,
  id: string,
  role: Role,
  outcome: StepOutcome,
  keptEnd: Option.Option<Revision>,
) =>
  Effect.gen(function* () {
    const opId = OpId.make(id)
    const sessionId = yield* sessionIdOf(harness)
    yield* append(harness, [
      new Intended({
        opId,
        tranche,
        step: { role, round: 0 },
        baseRevision: harness.base,
        grantId: GrantId.make(`g-${id}`),
        client: scheduledClient(role),
        waiverId: Option.none(),
      }),
    ])
    yield* append(harness, [
      new Finished({ opId, outcome, endedAt: 1 }),
      ...Option.toArray(
        Option.map(
          keptEnd,
          (tree) =>
            new SnapshotKept({
              sessionId,
              point: new KeptAtEnd({ opId }),
              tree,
              ref: `refs/tarlatan/${sessionId}/${id}/end`,
              excludeDigest: emptyDigest,
            }),
        ),
      ),
    ])
    return opId
  })
