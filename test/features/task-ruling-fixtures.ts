// Test helper: task reviews and task rulings as the log holds them
// (dogfood-18), for the Features tests of task rulings and of `session
// open`'s check. Each review is an intent and, when recorded, a record
// with the findings given; each ruling names its path, digest, the ruling
// it supersedes and the qualified ids it settles.
import { Array as Arr, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  RolloutMissing,
  TaskReviewIntended,
  TaskReviewRecorded,
  TaskRulingAdded,
  WorktreeClean,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import { OpId, Revision, TaskRulingId } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  type StepOutcome,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Sha256 } from "../../src/domain/session.ts"

/**
 * The task path most tests use, and the same file named in another letter case.
 */
export const taskPath = "/owner/tasks/task.md"
export const taskPathUpper = "/owner/tasks/TASK.md"

/** Another task path. */
export const otherPath = "/owner/tasks/other.md"

/** Digests of the task's bytes before and after an edit. */
export const digestA = Sha256.make("a".repeat(64))
export const digestB = Sha256.make("b".repeat(64))

/** Two HEADs. */
export const headA = Revision.make("1".repeat(40))
export const headB = Revision.make("2".repeat(40))

/** A recorded file's digest. */
const fileDigest = Sha256.make("e".repeat(64))

/** A finding with id `id`. */
export const finding = (id: string): Finding => ({
  id,
  severity: "major",
  file: Option.none(),
  summary: `About ${id}.`,
})

/** What one task review of the fixtures is. */
export interface ReviewSpec {
  readonly op: string
  readonly path?: string
  readonly digest?: Sha256
  readonly head?: Revision
}

/** Task review `op`'s intent. */
export const intent = ({
  op,
  path = taskPath,
  digest = digestA,
  head = headA,
}: ReviewSpec) =>
  new TaskReviewIntended({
    opId: OpId.make(op),
    taskPath: path,
    taskCopy: `/state/task-review.${op}.task.md`,
    taskSha256: digest,
    includes: [],
    headRevision: head,
    worktree: new WorktreeClean(),
    client: Clients.Codex,
    brief: { path: `/state/task-review.${op}.brief.md`, sha256: fileDigest },
  })

/**
 * Task review `op`'s record with `outcome` and `findings` (none for no decoded
 * findings).
 */
export const record = (
  op: string,
  outcome: StepOutcome,
  findings: Option.Option<ReadonlyArray<string>>,
) =>
  new TaskReviewRecorded({
    opId: OpId.make(op),
    outcome,
    findings: Option.map(findings, (ids) => Arr.map(ids, finding)),
    rollout: new RolloutMissing({ reason: "none" }),
    files: {
      raw: { path: `/state/task-review.${op}.raw.jsonl`, sha256: fileDigest },
      handoff: {
        path: `/state/task-review.${op}.handoff.md`,
        sha256: fileDigest,
      },
      lastMessage: {
        path: `/state/task-review.${op}.last-message.txt`,
        sha256: fileDigest,
      },
      draft: Option.none(),
    },
  })

/**
 * A complete review asking for changes with findings `ids`: its intent then
 * its record.
 */
export const changes = (spec: ReviewSpec, ids: ReadonlyArray<string>) => [
  intent(spec),
  record(spec.op, new ChangesRequested(), Option.some(ids)),
]

/** A complete clean review: its intent then its record with no findings. */
export const clean = (spec: ReviewSpec) => [
  intent(spec),
  record(spec.op, new Success(), Option.some([])),
]

/** A complete unusable review: `Unclassified` with no findings. */
export const unclassified = (spec: ReviewSpec) => [
  intent(spec),
  record(spec.op, new Unclassified(), Option.none()),
]

/** What one task ruling of the fixtures is. */
export interface RulingSpec {
  readonly id: number
  readonly path?: string
  readonly digest?: Sha256
  readonly supersedes?: number
  readonly settles?: ReadonlyArray<string>
  readonly text?: string
}

/** Task ruling `T<id>`. */
export const ruling = ({
  id,
  path = taskPath,
  digest = digestA,
  supersedes,
  settles = [],
  text,
}: RulingSpec) =>
  new TaskRulingAdded({
    rulingId: TaskRulingId.make(`T${String(id)}`),
    taskPath: path,
    taskSha256: digest,
    text: text ?? `Ruling ${String(id)}.`,
    supersedes: Option.map(Option.fromNullishOr(supersedes), (n) =>
      TaskRulingId.make(`T${String(n)}`),
    ),
    settles,
  })
