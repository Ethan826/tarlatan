// C9's property through the callers of the back-up lookup (finding F4 of
// review mxdipt2p-ex8mkr; dogfood-25 owner ruling 4): at every generated
// prefix, `next`'s checks (`checksFor`, which reads `keptTargetOf`) and its
// verdict (`nextVerdict`), status's `noKeptBackUpTree` as status builds it
// (`noKeptBackUpTreeOf` over `openSessionLine`), and the request `back-up`
// itself would run for (`heldOrFresh` over `backUpCommand`) all give the
// model's tree. At a held prefix, `next` allows the held target alone and
// the command requests the held request's tree.
import { expect } from "@effect/vitest"
import { Array as Arr, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { NextAllowed, NextRefused } from "../../src/domain/next.ts"
import { BackUp, type BackUpTarget } from "../../src/domain/session-commands.ts"
import type {
  OpenSession,
  SessionState,
} from "../../src/domain/session-state.ts"
import { sameTarget } from "../../src/features/command-rules-exemptions.ts"
import { nextVerdict } from "../../src/features/next.ts"
import { backUpCandidates } from "../../src/features/next-candidates.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUpCommand } from "../../src/program/back-up.ts"
import { checksFor } from "../../src/program/next-checks.ts"
import { heldOrFresh } from "../../src/program/restore-admission.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { noKeptBackUpTreeOf } from "../../src/program/status-fields.ts"
import type { StatusObserved } from "../../src/program/status-report.ts"
import { openSessionLine } from "../../src/program/status-session-reads.ts"
import { restoredBy, runTargets, type RunModel } from "./back-up-start-model.ts"

/** What the caller checks read beside the model. */
export interface Callers {
  readonly context: SessionContext
  readonly observed: StatusObserved
}

/** What one prefix's caller checks saw, for the run's coverage. */
export interface CallersSeen {
  readonly held: boolean
  readonly refusedNoKeptTree: boolean
  readonly allowed: boolean
  /**
   * A held request whose recorded tree differs from the tree a fresh
   * lookup gives (dogfood-26 ruling 9), so the command's request can only
   * pass by reading the held request.
   */
  readonly heldDiffers: boolean
}

/** `next` allowing a back-up. */
const allowed = new NextAllowed()

/** `next` refusing a back-up whose tree was not kept, for that alone. */
const notKept = new NextRefused({ refusals: ["NoKeptTree"] })

/** `next` refusing a back-up to another target while one is held. */
const heldElsewhere = new NextRefused({ refusals: ["RestoreHeld"] })

/**
 * `callers.observed` as `status` would read it over `model`'s log: its
 * events, and a passing worktree check, so `back-up`'s rules refuse only
 * for its hold or its kept tree.
 */
const observedOver = (callers: Callers, model: RunModel): StatusObserved => ({
  ...callers.observed,
  events: model.events,
  report: {
    ...callers.observed.report,
    worktree: { ...callers.observed.report.worktree, passed: true },
  },
})

/** The targets of the `back-up` lines `next` lists in `state`. */
const candidateTargets = (state: SessionState) =>
  Arr.map(backUpCandidates(state), (candidate) => candidate.target)

/** The tree of the request `back-up` to `target` would run for. */
const requestedTree = (
  context: SessionContext,
  model: RunModel,
  state: SessionState,
  session: OpenSession,
  target: BackUpTarget,
) => {
  const restore = backUpCommand(context, {
    target,
    keepCount: false,
    note: "Back up.",
    attest: true,
  })
  const kept = restore.kept(model.events, state)
  const chosen = heldOrFresh(restore, { session, state, kept })
  return Option.map(chosen, (picked) => picked.request.tree)
}

/**
 * Checks every caller over `model` and returns what it saw: status's
 * `noKeptBackUpTree`; with no back-up held, for each target, `next`'s kept
 * tree and verdict and the command's requested tree; with one held, `next`
 * allowing its target alone and the command requesting its tree.
 */
export const callersChecked = (
  callers: Callers,
  model: RunModel,
): CallersSeen => {
  const { state } = foldSession(model.events)
  const session = Option.getOrElse(openSessionOf(state), () =>
    expect.unreachable("no session open"),
  )
  const line = openSessionLine(state, lineOf(model.events))
  const targets = runTargets(model)
  expect(noKeptBackUpTreeOf(line, model.events)).toEqual(
    Arr.filter(targets, (target) => Option.isNone(restoredBy(model, target))),
  )
  const observed = { status: observedOver(callers, model), state }
  const judged = (target: BackUpTarget, keepCount: boolean) => {
    const command = new BackUp({ target, keepCount })
    const checks = checksFor(command, {
      ...observed,
      reportsIntact: true,
      taskReviewer: Clients.Codex,
    })
    return { checks, verdict: nextVerdict(command, state, checks) }
  }
  const requested = (target: BackUpTarget) =>
    requestedTree(callers.context, model, state, session, target)
  return Option.match(model.held, {
    onNone: () => {
      expect(candidateTargets(state)).toEqual(targets)
      const expectedTrees = Arr.map(targets, (target) => {
        const expected = restoredBy(model, target)
        const { checks, verdict } = judged(target, false)
        const keptTree = Option.map(checks.keptTarget, (kept) => kept.tree)
        expect(keptTree).toEqual(expected)
        expect(verdict).toEqual(Option.isSome(expected) ? allowed : notKept)
        expect(requested(target)).toEqual(expected)
        return expected
      })
      return {
        held: false,
        refusedNoKeptTree: Arr.some(expectedTrees, Option.isNone),
        allowed: Arr.some(expectedTrees, Option.isSome),
        heldDiffers: false,
      }
    },
    onSome: (request) => {
      expect(judged(request.target, request.keepCount).verdict).toEqual(allowed)
      expect(candidateTargets(state)).toEqual([request.target])
      Arr.forEach(targets, (target) => {
        if (!sameTarget(target, request.target))
          expect(judged(target, false).verdict).toEqual(heldElsewhere)
      })
      expect(requested(request.target)).toEqual(Option.some(request.tree))
      const fresh = restoredBy(model, request.target)
      return {
        held: true,
        refusedNoKeptTree: false,
        allowed: true,
        heldDiffers: !Option.contains(fresh, request.tree),
      }
    },
  })
}
