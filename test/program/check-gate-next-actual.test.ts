// `next` against the actual command through Program (dogfood-27 ruling 8;
// correction finding F10), with `checks` configured: at each prefix of the
// gate rows, under a held restore, with a live check listed and with the
// listing unreadable, and with the gate review owed before and after a
// check, `next`'s verdicts on `check`, `review` and `close --finished` equal
// what each command does on the same log (check-gate-next-parity.ts). The
// observations `next` presumes are held constant: the lock is free,
// `--attest` is given, nothing drifts. Counterexamples: `next` and the
// command disagreeing; admission duplicated in Program.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { CheckIntended } from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { ProcessReadFailed } from "../../src/domain/process.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { Review } from "../../src/domain/session.ts"
import { BackUpToOpen } from "../../src/domain/session-commands.ts"
import { HeadMoved } from "../../src/features/command-rules.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { status as statusOf } from "../../src/program/status.ts"
import { movedHeadOf, reportingHead } from "./head-moved-fixtures.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { launcherOf, launcherPid, listingOf, row } from "./await-fixtures.ts"
import {
  agreesWithRun,
  checkAdmittedOnly,
  type Judged,
  lines,
} from "./check-gate-next-parity.ts"
import {
  checkPassed,
  checkWaived,
  currentTreeOf,
  editLogged,
  gateChecks,
  withChecks,
} from "./check-gate-steps.ts"
import { claudeWhole, reviewCommand, reviewedWith } from "./gate-steps.ts"
import {
  afterImplement,
  finished,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, opened } from "./session-steps.ts"

/** Refused for exactly `names`, as compared. */
const refused = (...names: ReadonlyArray<string>) => ({ refused: names })

/** Allowed, as compared. */
const allowed = { allowed: true }

/** The refusals' names of a compared verdict, none unless refused. */
const namesOf = (judged: Judged): ReadonlyArray<string> =>
  "refused" in judged ? judged.refused : []

/** `tl check` over `status`'s listing, stopped once admitted. */
const admittedOnly = (harness: Harness, status: StatusContext) => {
  const run = (reached: { value: boolean }) =>
    checkAdmittedOnly(harness, status, reached)
  return run
}

/** The three lines over `status`, each against its command's run. */
const parity = (harness: Harness, status: StatusContext) => ({
  check: (run = admittedOnly(harness, status)) =>
    agreesWithRun(harness, status, lines.check, run),
  review: (run = () => reviewCommand(harness, new Review())) =>
    agreesWithRun(harness, status, lines.review, run),
  close: (run = () => finished(harness)) =>
    agreesWithRun(harness, status, lines.close, run),
})

const gateRows = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    const at = parity(harness, harness.status)
    yield* afterImplement(harness)
    expect(yield* at.review()).toEqual(refused("CheckRequired"))
    expect(yield* at.close()).toEqual(refused("WrongState", "CheckRequired"))
    expect(yield* at.check(() => checkPassed(harness))).toEqual(allowed)
    expect(yield* at.check()).toEqual(refused("AlreadyChecked"))
    expect(yield* at.close()).toEqual(refused("WrongState"))
    const taken = () => reviewed(harness, codexReviewClean)
    expect(yield* at.review(taken)).toEqual(allowed)
    yield* editLogged(harness, "owner.txt", "By hand.\n")
    yield* at.review()
    expect(yield* at.close()).toEqual(refused("CheckRequired"))
    expect(yield* at.check()).toEqual(allowed)
    yield* checkWaived(harness)
    expect(yield* at.check()).toEqual(allowed)
    yield* at.review()
    expect(yield* at.close()).toEqual(allowed)
  })

const owedGate = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    const at = parity(harness, harness.status)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    yield* editLogged(harness, "owner.txt", "By hand.\n")
    expect(yield* at.review()).toEqual(refused("CheckRequired"))
    yield* at.close()
    expect(yield* at.check(() => checkPassed(harness))).toEqual(allowed)
    expect(yield* at.close()).toEqual(refused("GateReviewOwed"))
    const gate = () => reviewed(harness, codexReviewClean)
    expect(yield* at.review(gate)).toEqual(allowed)
  })

/** `harness`'s status with the process listing read by `read`. */
const listingBy = (
  harness: Harness,
  read: StatusContext["capabilities"]["readProcesses"],
): StatusContext => ({
  ...harness.status,
  capabilities: { ...harness.status.capabilities, readProcesses: read },
})

const listings = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const opId = OpId.make("ck-live")
    const intended = new CheckIntended({
      sessionId: yield* sessionIdOf(harness),
      opId,
      tree: yield* currentTreeOf(harness),
      setup: Option.none(),
      commands: gateChecks.commands,
      again: false,
    })
    yield* append(harness, [intended, launcherOf(opId)])
    const live = parity(
      harness,
      listingBy(harness, () => Effect.succeed(listingOf(row(launcherPid)))),
    )
    expect(yield* live.check()).toEqual(refused("CheckStillRunning"))
    expect(yield* live.review()).toEqual(refused("CheckRequired"))
    const unreadable = parity(
      harness,
      listingBy(harness, () =>
        Effect.fail(new ProcessReadFailed({ reason: "ps failed" })),
      ),
    )
    expect(yield* unreadable.check()).toEqual(
      refused("ProcessListingUnreadable"),
    )
  })

const heldRestore = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    const at = parity(harness, harness.status)
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    expect(namesOf(yield* at.check())).toContain("RestoreHeld")
    expect(namesOf(yield* at.review())).toContain("RestoreHeld")
    expect(namesOf(yield* at.close())).toContain("RestoreHeld")
  })

/**
 * A moved HEAD on a configured tree (F1 of review mxeyxbs6-gide3w): status
 * and the commands both read `head`. Unchecked, `review` and `close
 * --finished` stop in the log phase, so neither reports `HeadMoved`, and
 * `next` must not either; once checked, the observations refuse both for
 * `HeadMoved`.
 */
const movedHead = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const head = yield* movedHeadOf(harness)
    const checkWorktree = () => Effect.succeed(head)
    const status: StatusContext = {
      ...harness.status,
      capabilities: { ...harness.status.capabilities, checkWorktree },
    }
    expect((yield* statusOf(status)).headMoved).toEqual(
      Option.some(new HeadMoved({ base: harness.base, head })),
    )
    const moved = { ...harness, context: reportingHead(harness, head) }
    const at = parity(moved, status)
    const run = () => reviewCommand(moved, new Review())
    expect(yield* at.review(run)).toEqual(refused("CheckRequired"))
    const close = () => finished(moved)
    expect(yield* at.close(close)).toEqual(
      refused("WrongState", "CheckRequired"),
    )
    yield* checkPassed(harness)
    expect(yield* at.review(run)).toEqual(refused("HeadMoved"))
  })

describe("next against the actual command (correction F10)", () => {
  it.effect(
    "agrees on a moved HEAD before and after a check (F1)",
    () => withHarness({ repository: true }, movedHead),
    repositoryHarnessMillis,
  )
  it.effect(
    "agrees at each prefix of the gate rows",
    () => withHarness({ repository: true }, gateRows),
    repositoryHarnessMillis,
  )
  it.effect(
    "agrees with the gate review owed, before and after a check",
    () => withHarness({ repository: true }, owedGate),
    repositoryHarnessMillis,
  )
  it.effect(
    "agrees with a live check listed and with the listing unreadable",
    () => withHarness({ repository: true }, listings),
    repositoryHarnessMillis,
  )
  it.effect("agrees under a held restore", () => withHarness({}, heldRestore))
})
