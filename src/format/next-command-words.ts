// The command words of `next`'s text, apart from next.ts to keep the
// parser's spellings and argument rules together.
import { Boolean, Match, Option, String as Str } from "effect"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { placeholderFindingId } from "../domain/next.ts"
import { copyableArgument } from "../domain/printable.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { BackUp } from "../domain/session-commands.ts"
import { openTargetWord } from "./back-up-command.ts"
import { unprintableMark } from "./next-findings.ts"

/**
 * The argument `task review` and `task ruling add --task` are shown with:
 * the owner names the task file (dogfood-17 owner ruling 6; dogfood-18
 * owner ruling 8).
 */
const placeholderTaskFile = "<task file>"

/**
 * A command as the owner types it, with the arguments `next` judged it
 * with; the note, `--attest`, `--waive` and the findings file are left
 * out, since no rule reads them as arguments.
 */
export const commandWords = (command: SessionCommand): string =>
  Match.valueTags(command, {
    Status: () => "status",
    SessionOpen: () => "session open",
    Implement: () => "implement",
    Review: () => "review",
    Correct: () => "correct",
    Reject: () => "reject",
    StepEnded: (ended) => `step-ended ${ended.opId} --grant ${ended.grantId}`,
    SessionClose: (close) => `session close --${close.how}`,
    AddRuling: (add) =>
      `ruling add${Option.getOrElse(
        Option.map(add.supersedes, (id) => ` --supersedes ${id}`),
        () => Str.empty,
      )}`,
    Overrule: (overrule) =>
      `overrule ${overruleWord(overrule.reviewOpId, overrule.findingId)}`,
    GrantRounds: (grant) => `rounds grant ${String(grant.count)}`,
    Retry: () => "retry",
    BackUp: backUpWords,
    TaskReview: () => `task review ${placeholderTaskFile}`,
    AddTaskRuling: () => `task ruling add --task ${placeholderTaskFile}`,
    LogChange: () => "change",
    RunCheck: (check) => (check.again ? "check --again" : "check"),
    WaiveCheck: () => "check waive",
  })

/** The back-up command with its target and optional keep-count flag. */
const backUpWords = (backUp: BackUp): string =>
  `back-up ${Match.valueTags(backUp.target, {
    BackUpToOpen: () => openTargetWord,
    BackUpToAttempt: (to) => to.opId,
  })}${Boolean.match(backUp.keepCount, {
    onTrue: () => " --keep-count",
    onFalse: () => Str.empty,
  })}`

/**
 * The finding word of `overrule`: qualified by the review's op when there
 * is one, the placeholder `<findingId>` as it is; {@link unprintableMark}
 * in its place when the finding id is not made only of A-Z a-z 0-9 . _ -,
 * so no word a shell could change is offered as an argument (the owner's
 * rulings R7 and R8). Features offers only such ids, so this guards a
 * report built elsewhere.
 */
const overruleWord = (
  reviewOpId: Option.Option<OpId>,
  findingId: string,
): string =>
  Option.match(reviewOpId, {
    onNone: () =>
      findingId === placeholderFindingId || copyableArgument(findingId)
        ? findingId
        : unprintableMark,
    onSome: (opId) =>
      copyableArgument(findingId)
        ? qualifiedFindingId(opId, findingId)
        : unprintableMark,
  })
