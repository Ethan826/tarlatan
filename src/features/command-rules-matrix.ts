// The prerequisite matrix: which rules each session command checks, in the
// order their reasons are reported.
import { Match, Schema } from "effect"
import type { SessionCommand } from "../domain/session.ts"
import { OpenNoAttempt } from "../domain/session-state.ts"
import {
  awaitsCorrection,
  awaitsUsable,
  noneOpen,
  openWithoutIncomplete,
} from "./session-phases.ts"
import { type Rule } from "./command-checks.ts"
import {
  attest,
  handoff,
  launch,
  lock,
  noNonQuotaHold,
  pin,
  stateIs,
  worktree,
} from "./command-prerequisites.ts"
import {
  backUpBeforeWorktree,
  heldFor,
  inTurn,
  retriable,
  startKept,
  treeKept,
} from "./command-rules-restore.ts"
import {
  attestable,
  closeRules,
  correctionsLeft,
  onReviewedTree,
  reviewable,
  reviewSnapshot,
} from "./command-rules-review.ts"
import {
  exactLimit,
  overrulable,
  supersedable,
} from "./command-rules-rulings.ts"

/** The session commands with the given tags. */
type CommandOf<Tag extends SessionCommand["_tag"]> = Extract<
  SessionCommand,
  { readonly _tag: Tag }
>

/**
 * The prerequisites of one command, in the order they are reported: the
 * rules of its group of commands.
 */
export const rulesFor = (command: SessionCommand): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag(
      "Status",
      "SessionOpen",
      "TaskReview",
      "AddTaskRuling",
      openingRules,
    ),
    Match.tag("Implement", "Review", "Correct", attemptRules),
    Match.tag("Reject", "StepEnded", handoffRules),
    Match.tag(
      "SessionClose",
      "AddRuling",
      "Overrule",
      "GrantRounds",
      sessionRules,
    ),
    Match.tag("Retry", "BackUp", restoreRules),
    Match.exhaustive,
  )

/** The rules of the commands that open a session or run outside one. */
const openingRules = (
  command: CommandOf<"Status" | "SessionOpen" | "TaskReview" | "AddTaskRuling">,
): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag("Status", () => []),
    Match.tag("SessionOpen", () => [
      lock,
      heldFor(command),
      stateIs(noneOpen),
      worktree,
      noNonQuotaHold,
    ]),
    Match.tag("TaskReview", () => [
      lock,
      heldFor(command),
      worktree,
      pin,
      noNonQuotaHold,
    ]),
    Match.tag("AddTaskRuling", () => [lock, heldFor(command)]),
    Match.exhaustive,
  )

/** The rules of the commands that launch a client. */
const attemptRules = (
  command: CommandOf<"Implement" | "Review" | "Correct">,
): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag("Implement", () => [
      lock,
      heldFor(command),
      stateIs(Schema.is(OpenNoAttempt)),
      ...launch,
    ]),
    Match.tag("Review", () => [
      lock,
      heldFor(command),
      stateIs(reviewable),
      ...launch,
      ...handoff,
      reviewSnapshot,
    ]),
    Match.tag("Correct", () => [
      lock,
      heldFor(command),
      stateIs(awaitsCorrection),
      correctionsLeft,
      ...launch,
      ...handoff,
      onReviewedTree,
    ]),
    Match.exhaustive,
  )

/** The rules of the commands that reject or end an attempt. */
const handoffRules = (
  command: CommandOf<"Reject" | "StepEnded">,
): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag("Reject", () => [lock, heldFor(command), stateIs(awaitsUsable)]),
    Match.tag("StepEnded", (ended) => [
      lock,
      heldFor(command),
      attestable(ended),
    ]),
    Match.exhaustive,
  )

/** The rules of the commands that close or add to the session. */
const sessionRules = (
  command: CommandOf<"SessionClose" | "AddRuling" | "Overrule" | "GrantRounds">,
): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag("SessionClose", (close) => [
      lock,
      heldFor(command),
      ...closeRules(close),
    ]),
    Match.tag("AddRuling", (add) => [
      lock,
      heldFor(command),
      stateIs(openWithoutIncomplete),
      supersedable(add),
    ]),
    Match.tag("Overrule", (overrule) => [
      lock,
      heldFor(command),
      stateIs(awaitsCorrection),
      overrulable(overrule),
    ]),
    Match.tag("GrantRounds", (grant) => [
      lock,
      heldFor(command),
      stateIs(openWithoutIncomplete),
      exactLimit(grant),
    ]),
    Match.exhaustive,
  )

/** The rules of the commands that restore an earlier point. */
const restoreRules = (
  command: CommandOf<"Retry" | "BackUp">,
): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag("Retry", () => [
      lock,
      heldFor(command),
      stateIs(retriable),
      attest,
      worktree,
      startKept,
    ]),
    Match.tag("BackUp", (backUp) => [
      inTurn([
        lock,
        ...backUpBeforeWorktree(backUp),
        worktree,
        treeKept(backUp),
      ]),
    ]),
    Match.exhaustive,
  )
