// The end-of-step check and `.agents` (dogfood-30 rulings 1 to 3), over a
// real repository, for a Claude and a Codex editor and for implement and
// correct: adding `.agents/skills/x/SKILL.md`, changing a file under
// `.agents`, deleting `.agents`, retargeting tarlatan's `.agents/skills`
// link between two destinations with identical contents, replacing that
// link with a file, replacing a top-level `.agents` link and changing an
// ignored file under `.agents` each end `ProtectedPathChanged` naming
// each changed leaf; leaving the skills link, or a top-level `.agents`
// link, as it was ends `Success`, as the attempt would without it.
// Counterexamples: a check that follows links to their content; an
// unchanged link refused; one editor or role only.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Order, type Scope } from "effect"
import {
  ProtectedPathChanged,
  type StepOutcome,
  Success,
} from "../../src/domain/outcomes.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import { ownerFindings } from "./handoff-steps.ts"
import {
  type AgentsCase,
  type AgentsEditor,
  agentsCases,
  agentsEditors,
  greeting,
} from "./protected-agents-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** The outcome `kase` expects: `Success`, or its paths in git's order. */
const expectedOf = (kase: AgentsCase): StepOutcome =>
  Arr.match(Arr.sort(kase.paths, Order.String), {
    onEmpty: () => new Success(),
    onNonEmpty: (paths) => new ProtectedPathChanged({ paths }),
  })

/** Opens a session and implements with `kase`'s edit. */
const implementing = (
  harness: Harness,
  editor: AgentsEditor,
  kase: AgentsCase,
) =>
  Effect.gen(function* () {
    const context = editor.contextOf(harness)
    yield* opened(harness)
    harness.client.enqueue(editor.script(kase.edit))
    return yield* implement(context, { waive: editor.waive })
  })

/**
 * Opens a session, implements a plain edit that leaves the prepared
 * worktree as it was, reviews with findings, then corrects with `kase`'s
 * edit.
 */
const correcting = (harness: Harness, editor: AgentsEditor, kase: AgentsCase) =>
  Effect.gen(function* () {
    const context = editor.contextOf(harness)
    yield* opened(harness)
    harness.client.enqueue(editor.script(greeting))
    const first = yield* implement(context, { waive: editor.waive })
    expect(first.outcome).toEqual(new Success())
    harness.client.enqueue(codexFindings.codexReviewFindings)
    yield* review(context, { waive: true, attest: true })
    const findingsFile = yield* ownerFindings(harness)
    harness.client.enqueue(editor.script(kase.edit))
    return yield* correct(context, {
      findingsFile,
      waive: editor.waive,
      attest: true,
    })
  })

/** A judged step: implement or correct, giving the recorded outcome. */
type Step = (
  harness: Harness,
  editor: AgentsEditor,
  kase: AgentsCase,
) => Effect.Effect<{ readonly outcome: StepOutcome }, unknown, Scope.Scope>

const roles: ReadonlyArray<readonly [string, Step]> = [
  ["implement", implementing],
  ["correct", correcting],
]

/** One test: an editor, a role's step and a case. */
interface Row {
  readonly title: string
  readonly editor: AgentsEditor
  readonly step: Step
  readonly kase: AgentsCase
}

/** The rows of one editor and role, one per case. */
const rowsOf =
  (editor: AgentsEditor) =>
  ([role, step]: readonly [string, Step]): ReadonlyArray<Row> =>
    agentsCases.map((kase) => ({
      title: `${editor.name} ${role}: ${kase.name}`,
      editor,
      step,
      kase,
    }))

/** Every editor, role and case, as one row each. */
const rows = agentsEditors.flatMap((editor) => roles.flatMap(rowsOf(editor)))

/** Prepares the worktree, runs the row's step and checks its outcome. */
const stepIn =
  ({ editor, step, kase }: Row) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      kase.prepare(harness.worktree.path)
      const recorded = yield* step(harness, editor, kase)
      expect(recorded.outcome).toEqual(expectedOf(kase))
    })

/** The row's test over a fresh harness with a real repository. */
const judged = (row: Row) =>
  withHarness({ repository: true, clients: row.editor.clients }, stepIn(row))

describe("the end-of-step check and .agents", () => {
  it.effect.each(rows)("$title", judged, repositoryHarnessMillis)
})
