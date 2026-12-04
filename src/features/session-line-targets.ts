// What a session line offers a back-up: the targets, apart from the fold
// that builds the line.
import { Array as Arr, Option } from "effect"
import {
  BackUpToAttempt,
  BackUpToOpen,
  type BackUpTarget,
} from "../domain/events.ts"
import { usable } from "./step-outcome.ts"
import {
  type LineAttempt,
  type SessionLine,
  attemptOf,
} from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"

/**
 * The back-up targets (v0.2.0 design, "Back-up"; second review, findings 2
 * and 8): the open, then every usable finished attempt on the current
 * line, oldest first. A superseded, withdrawn, unfinished or unusable
 * attempt is never one.
 */
export const backUpTargets = (line: SessionLine): ReadonlyArray<BackUpTarget> =>
  Arr.prepend(
    Arr.map(
      Arr.filter(
        Arr.getSomes(
          Arr.map(currentLine(line), (opId) => attemptOf(line, opId)),
        ),
        isUsable,
      ),
      (attempt): BackUpTarget => new BackUpToAttempt({ opId: attempt.opId }),
    ),
    new BackUpToOpen(),
  )

/** Whether a finished attempt's outcome lets the session go on from it. */
const isUsable = (attempt: LineAttempt): boolean =>
  Option.exists(attempt.outcome, (outcome) => usable(attempt.role, outcome))
