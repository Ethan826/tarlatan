// Shared events of the store-version format tests: one `FindingsRecorded`,
// one `TaskReviewIntended`, one `StepCostRecorded` and one
// `FindingOverruledElsewhere`, the members that raise a log's format.
// Split from store-version.test.ts; its full header is in
// store-version.test.ts.
import { Option } from "effect"
import {
  ClaudeCost,
  FindingOverruledElsewhere,
  FindingsRecorded,
  StepCostRecorded,
  TaskReviewIntended,
  WorktreeClean,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { OpId, Revision, RulingId } from "../../src/domain/ids.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"

/**
 * A format-6 event (dogfood-55): an overrule of a finding outside its
 * review's correction.
 */
export const overruledElsewhere = new FindingOverruledElsewhere({
  sessionId: SessionId.make("s-1"),
  reviewOpId: OpId.make("op-2"),
  findingId: "F2",
  rulingId: RulingId.make("R1"),
  note: "A logged change fixed it.",
})

/** A v0.2 event: a review's findings. */
export const findingsRecorded = new FindingsRecorded({
  sessionId: SessionId.make("s-1"),
  reviewOpId: OpId.make("op-2"),
  findings: [],
})

/**
 * A step's cost, an event of format 4 (dogfood-20): a Claude cost with dollars
 * and one model whose fields are partly absent.
 */
export const stepCostRecorded = new StepCostRecorded({
  opId: OpId.make("op-1"),
  client: Clients.Claude,
  reported: new ClaudeCost({
    results: 2,
    endedOnResult: false,
    dollars: Option.some(2.5),
    byModel: [
      {
        model: "claude-opus-5-5",
        inputTokens: Option.some(88),
        cacheReadInputTokens: Option.none(),
        cacheCreationInputTokens: Option.none(),
        outputTokens: Option.some(36029),
        thinkingTokens: Option.none(),
        costUSD: Option.some(2.5),
      },
    ],
  }),
})

/** A task review's intent, an event of format 3. */
export const taskReviewIntended = new TaskReviewIntended({
  opId: OpId.make("op-9"),
  taskPath: "/owner/task.md",
  taskCopy: "/state/task-review.op-9.task.md",
  taskSha256: Sha256.make("a".repeat(64)),
  includes: [],
  headRevision: Revision.make("b".repeat(40)),
  worktree: new WorktreeClean(),
  client: Clients.Codex,
  brief: {
    path: "/state/task-review.op-9.brief.md",
    sha256: Sha256.make("c".repeat(64)),
  },
})
