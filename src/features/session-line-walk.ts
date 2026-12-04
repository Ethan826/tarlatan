// The walks over a session line: the current line, the attempts off it and
// the corrections counted, apart from the fold that builds the line.
import { Array as Arr, HashMap, HashSet, Option } from "effect"
import type { OpId } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import {
  type SessionLine,
  isUnfinished,
  isWithdrawn,
} from "./session-line-model.ts"

/**
 * One step of the walk from a point back to the open: the point reached and the
 * attempts walked past.
 */
interface ChainStep {
  readonly point: Option.Option<OpId>
  readonly seen: HashSet.HashSet<OpId>
}

/**
 * The current line: the chain of parents from the position back to the
 * open, oldest first; empty when the position is the open. A chain that
 * repeats an attempt, which no log tarlatan writes can make, stops there.
 */
export const currentLine = (line: SessionLine): ReadonlyArray<OpId> =>
  chainFrom(line, line.position)

/**
 * Whether an attempt is on the current line, as a test computed once for
 * the line, so a caller asking about many attempts walks the line once
 * (task review finding F5).
 */
export const onCurrentLine = (line: SessionLine): ((opId: OpId) => boolean) => {
  const current = HashSet.fromIterable(currentLine(line))
  return (opId) => HashSet.has(current, opId)
}

/**
 * The finished attempts off the current line, in log order: superseded.
 * Withdrawn attempts are on no line and never here.
 */
export const supersededAttempts = (line: SessionLine): ReadonlyArray<OpId> => {
  const isCurrent = onCurrentLine(line)
  return Arr.map(
    Arr.filter(
      line.attempts,
      (attempt) =>
        !isUnfinished(attempt) &&
        !isWithdrawn(line, attempt.opId) &&
        !isCurrent(attempt.opId),
    ),
    (attempt) => attempt.opId,
  )
}

/**
 * The corrections counted toward the limit (dogfood-8b owner ruling 3):
 * every corrector attempt on the current line, every unfinished one not
 * withdrawn (the stricter reading), and every one a `BackedUp` whose
 * request set `keepCount` superseded first; a withdrawn attempt never
 * counts, so a correction ended and retried counts once. Each attempt
 * counts at most once.
 */
export const correctionsCounted = (line: SessionLine): number => {
  const isCurrent = onCurrentLine(line)
  return Arr.length(
    Arr.filter(
      line.attempts,
      (attempt) =>
        attempt.role === Roles.Corrector &&
        !isWithdrawn(line, attempt.opId) &&
        (isCurrent(attempt.opId) ||
          isUnfinished(attempt) ||
          Arr.contains(line.keptCounted, attempt.opId)),
    ),
  )
}

/**
 * The chain from `point` back to the open, oldest first, stopping before
 * an attempt it already walked past. The attempts are indexed once, so
 * the walk is linear in its length (task review finding F5).
 */
const chainFrom = (
  line: SessionLine,
  point: Option.Option<OpId>,
): ReadonlyArray<OpId> => {
  const parents = parentsOf(line)
  const link = (step: ChainStep): Option.Option<readonly [OpId, ChainStep]> =>
    Option.map(
      Option.filter(step.point, (opId) => !HashSet.has(step.seen, opId)),
      (opId): readonly [OpId, ChainStep] => [
        opId,
        {
          point: Option.flatten(HashMap.get(parents, opId)),
          seen: HashSet.add(step.seen, opId),
        },
      ],
    )
  return Arr.reverse(
    Arr.unfold<ChainStep, OpId>({ point, seen: HashSet.empty() }, link),
  )
}

/**
 * Each attempt's parent by its opId; the first attempt of an opId wins, as
 * {@link features/session-line-model!attemptOf} finds it.
 */
const parentsOf = (
  line: SessionLine,
): HashMap.HashMap<OpId, Option.Option<OpId>> =>
  HashMap.fromIterable(
    Arr.map(
      Arr.reverse(line.attempts),
      (attempt): readonly [OpId, Option.Option<OpId>] => [
        attempt.opId,
        attempt.parent,
      ],
    ),
  )
