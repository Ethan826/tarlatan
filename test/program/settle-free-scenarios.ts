// The scenarios of dogfood-56 fact 13: logs with no `FindingSettled`,
// whose briefs and whose `status`, `next` and `tl account --json` output
// must equal what commit db77695, the session's base, gave
// (settle-free-golden.ts). The briefs are those of dogfood-37's window
// scenarios (window-briefs-scenarios.ts), each with logged changes in its
// window, and a correction's and a later review's brief with a change in
// the section "Changes logged earlier in this session". The outputs are
// those of three made-up logs, after a correction that answered F1 and
// left F2 out, after the review that followed, and after an overrule
// elsewhere of F2, an event of log format 6. Every import is a file
// db77695 has, unchanged since, so the scenarios run in a checkout of it.
import { Effect, Option } from "effect"
import { Account } from "../../src/domain/account.ts"
import {
  FindingOverruledElsewhere,
  RulingAdded,
} from "../../src/domain/events.ts"
import { RulingId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { printed } from "../../src/facade/cli-print.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { status } from "../../src/program/status.ts"
import { StatusReport } from "../../src/program/status-report.ts"
import { accountSession, closed, op } from "../features/account-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { copyName, holding, reviewed } from "./account-ledger-fixtures.ts"
import { answersF1, correction3, review2 } from "./account-ledger-sessions.ts"
import { implemented, repository, trees } from "./account-trees.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { normalized } from "./brief-035-golden.ts"
import { reviewed as reviewedOn, sessionIdOf } from "./handoff-steps.ts"
import { eventsOf } from "./session-harness.ts"
import type { Harness, HarnessOptions } from "./session-harness-types.ts"
import { ledgerContext, nextOver } from "./status-ledger-run.ts"
import { statusFiles } from "./status-ledger-directory.ts"
import { normalizedWithOps } from "./window-briefs-golden.ts"
import {
  replayLogged,
  type WindowScenario,
  windowScenarios,
} from "./window-briefs-scenarios.ts"

/** One scenario: its golden key, harness options, and the output. */
export interface OutputScenario {
  readonly key: string
  readonly options: Partial<HarnessOptions>
  readonly run: (harness: Harness) => Effect.Effect<string, unknown>
}

/** The brief of attempt `index` in `role`, its run values written out. */
const briefAt = (harness: Harness, role: Role, index: number) =>
  Effect.gen(function* () {
    const intent = yield* launchedAt(harness, role, index)
    const brief = yield* briefOf(harness, intent)
    const sessionId = yield* sessionIdOf(harness)
    const events = yield* eventsOf(harness)
    return normalizedWithOps(brief, harness, sessionId, events)
  })

/** A window scenario's brief, under `brief-<its key>`. */
const windowBrief = (scenario: WindowScenario): OutputScenario => ({
  key: `brief-${scenario.key}`,
  options: scenario.options,
  run: (harness) =>
    Effect.gen(function* () {
      const captured = yield* scenario.run(harness)
      const events = yield* eventsOf(harness)
      return normalizedWithOps(
        captured.brief,
        harness,
        captured.sessionId,
        events,
      )
    }),
})

/**
 * The briefs with an earlier change: the replay's correction, whose
 * change before review 1 lies before its window, and the review after it.
 */
const earlierBriefs: ReadonlyArray<OutputScenario> = [
  {
    key: "brief-earlier-correctBrief",
    options: { repository: true },
    run: (harness) =>
      Effect.flatMap(replayLogged(harness), () =>
        briefAt(harness, Roles.Corrector, 0),
      ),
  },
  {
    key: "brief-earlier-reviewBrief",
    options: { repository: true },
    run: (harness) =>
      Effect.gen(function* () {
        yield* replayLogged(harness)
        yield* reviewedOn(harness)
        return yield* briefAt(harness, Roles.Reviewer, 1)
      }),
  },
]

/** The session after correction 3 answered F1 of review 2, F2 left out. */
const corrected = [...implemented, ...review2(), ...correction3()]

/** That session after review 4, which raised nothing. */
const seen = [...corrected, ...reviewed(4, trees.reviewed, [])]

/** That session after an overrule elsewhere of F2, at log format 6. */
const elsewhere = [
  ...seen,
  new RulingAdded({
    sessionId: accountSession,
    rulingId: RulingId.make("R1"),
    text: "F2 is out of scope.",
    supersedes: Option.none(),
  }),
  new FindingOverruledElsewhere({
    sessionId: accountSession,
    reviewOpId: op(2),
    findingId: "F2",
    rulingId: RulingId.make("R1"),
    note: "Out of scope.",
  }),
]

/** The made-up state directory, holding the copy that answers F1. */
const directory = () => statusFiles({ [copyName(answersF1)]: answersF1 })

/** `text` with the harness's paths and the session id written out. */
const plain = (harness: Harness) => (text: string) =>
  normalized(text, harness, accountSession)

/**
 * The four outputs of the log `events` under `name`: `status` and `next
 * --json` as printed, `next`'s text, and `tl account --json` of the log
 * closed, as the account tests read it.
 */
const ledgerOutputs = (
  name: string,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<OutputScenario> => [
  {
    key: `${name}-status`,
    options: {},
    run: (harness) => {
      const context = ledgerContext(harness, events, directory())
      return Effect.map(printed(StatusReport, status(context)), plain(harness))
    },
  },
  {
    key: `${name}-next-json`,
    options: {},
    run: (harness) => {
      const files = directory()
      const context = ledgerContext(harness, events, files)
      return Effect.map(
        printed(NextReportJson, nextOver(context, files)),
        plain(harness),
      )
    },
  },
  {
    key: `${name}-next-text`,
    options: {},
    run: (harness) => {
      const files = directory()
      const context = ledgerContext(harness, events, files)
      return Effect.map(nextOver(context, files), (report) =>
        plain(harness)(renderNext(report)),
      )
    },
  },
  {
    key: `${name}-account-json`,
    options: {},
    run: (harness) => {
      const built = Effect.map(
        justifiedOver([...events, closed()], repository, holding(answersF1)),
        (run) => run.built,
      )
      return Effect.map(printed(Account, built), plain(harness))
    },
  },
]

/** Every scenario of the baseline, by golden key. */
export const settleFreeScenarios: ReadonlyArray<OutputScenario> = [
  ...windowScenarios.map(windowBrief),
  ...earlierBriefs,
  ...ledgerOutputs("corrected", corrected),
  ...ledgerOutputs("reviewed", seen),
  ...ledgerOutputs("elsewhere-format-6", elsewhere),
]
