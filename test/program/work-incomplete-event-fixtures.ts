// Independent payloads of the unmarked editing attempt write protocol.
import { Option } from "effect"
import { createHash } from "node:crypto"
import { type Client, Clients } from "../../src/domain/clients.ts"
import type { SnapshotKept } from "../../src/domain/events.ts"
import { type Step, Roles } from "../../src/domain/roles.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { denialsWithoutTests } from "../format/codex-denials-goldens.ts"
import { implementOpening } from "../format/editing-brief-goldens.ts"
import { withIncompleteWork } from "../format/work-incomplete-brief.ts"
import { withRunFromRoot } from "../format/run-from-root-brief.ts"
import { head } from "./session-harness-constants.ts"
import { emptyDigest, fakeKeptTree } from "./session-harness-fakes.ts"
import { tranche } from "./session-steps.ts"
import { v021ImplementBrief } from "./v021-launch-goldens.ts"

export const sessionId = "id-1"
export const opId = "id-2"
const grantId = "id-3"
export const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex")

const fakeSnapshot = { tree: fakeKeptTree, excludeDigest: emptyDigest }
export const codexBrief =
  `${implementOpening}\n\n## Searching\n\n` +
  "To find code, search the working directory with `rg` in your shell, for\n" +
  "example `rg -n 'name' src`, rather than opening files one at a time to\n" +
  `look for it.\n\n## Denials\n\n${denialsWithoutTests}\n`
export const codexSuccess = codexReview("Done.")

/** The expected inputs to an attempt's log records, independent of its run. */
export interface ExpectedAttempt {
  readonly opId: string
  readonly grantId: string
  readonly step: Step
  readonly baseRevision: string
  readonly client: Client
  readonly waiverId: Option.Option<string>
  readonly brief: string
  readonly snapshot: Pick<SnapshotKept, "tree" | "excludeDigest">
}

/**
 * The original Claude implement baseline, with the counted brief insertion
 * and dogfood-52's "Denials" text.
 */
export const claudeImplement = (): ExpectedAttempt => ({
  opId,
  grantId,
  step: { role: Roles.Implementer, round: 0 },
  baseRevision: head,
  client: Clients.Claude,
  waiverId: Option.none(),
  brief: withRunFromRoot(withIncompleteWork(v021ImplementBrief)),
  snapshot: fakeSnapshot,
})

/** A start or end tree kept on its operation's ref. */
export const kept = (
  attempt: ExpectedAttempt,
  point: "KeptAtStart" | "KeptAtEnd",
  name: "start" | "end",
) => ({
  _tag: "SnapshotKept",
  sessionId,
  point: { _tag: point, opId: attempt.opId },
  tree: attempt.snapshot.tree,
  ref: `refs/tarlatan/${sessionId}/${attempt.opId}/${name}`,
  excludeDigest: attempt.snapshot.excludeDigest,
})

/** Batch I followed by batch L, with all payloads written out. */
export const intentEvents = (stem: string, attempt: ExpectedAttempt) => [
  {
    _tag: "Intended",
    opId: attempt.opId,
    tranche,
    step: attempt.step,
    baseRevision: attempt.baseRevision,
    grantId: attempt.grantId,
    client: attempt.client,
    waiverId: attempt.waiverId,
  },
  {
    _tag: "LauncherRecorded",
    opId: attempt.opId,
    pid: 4242,
    startedAt: Option.none(),
  },
  {
    _tag: "BriefRecorded",
    sessionId,
    opId: attempt.opId,
    briefPath: `${stem}.brief.md`,
    briefSha256: digest(attempt.brief),
  },
  kept(attempt, "KeptAtStart", "start"),
  {
    _tag: "Launched",
    opId: attempt.opId,
    pgid: 4242,
    leaderStartedAt: Option.some("Wed Nov 19 10:23:45 2026"),
  },
]

const claudeCost = {
  _tag: "ClaudeCost",
  results: 1,
  endedOnResult: true,
  dollars: Option.none(),
  byModel: [],
}

const codexCost = {
  _tag: "CodexCost",
  turns: 1,
  model: "gpt-6.2-sol",
  tokens: {
    input_tokens: Option.some(22308),
    cached_input_tokens: Option.none(),
    cache_write_input_tokens: Option.none(),
    output_tokens: Option.some(5),
    reasoning_output_tokens: Option.none(),
  },
}

/** Batch F's finished, report and cost records before rollout and end tree. */
export const finishedEvents = (
  stem: string,
  endedAt: number,
  attempt: ExpectedAttempt,
) => [
  { _tag: "Finished", opId: attempt.opId, endedAt, outcome: new Success() },
  {
    _tag: "ReportRecorded",
    sessionId,
    opId: attempt.opId,
    role: attempt.step.role,
    rawPath: `${stem}.raw.jsonl`,
    rawSha256: rawDigest(attempt.client),
    handoffPath: `${stem}.handoff.md`,
    handoffSha256: digest("Done."),
  },
  {
    _tag: "StepCostRecorded",
    opId: attempt.opId,
    client: attempt.client,
    reported: attempt.client === Clients.Claude ? claudeCost : codexCost,
  },
]

const rawDigest = (client: Client) => {
  const script = client === Clients.Claude ? claudeSuccess : codexSuccess
  return digest(`${script.lines.join("\n")}\n`)
}
