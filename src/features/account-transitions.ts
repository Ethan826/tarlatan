// Which of git's changes `tl account` can show (dogfood-40b1 ruling 4): a
// changed gitlink is unsupported, and a rename from the empty blob is not a
// pairing, so it is shown as the deletion and the addition it is (design
// review 2, I5: `.gitkeep` and `__init__.py` files share that blob).
import { Array as Arr, Option, Result, String } from "effect"
import {
  TransitionKinds,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import {
  absentMode,
  emptyBlobIds,
  gitlinkMode,
  LinkReadFailed,
  type PathTransition,
} from "../domain/account.ts"

/** Any hexadecimal digit of an object id. */
const hexDigit = /[0-9a-f]/g

/**
 * The changes of one read as the account shows them: refused with
 * `GitlinkChanged`, naming the path, when any change has a gitlink on
 * either side; otherwise each change, with every rename from the empty
 * blob split into its deletion and its addition.
 */
export const shownTransitions = (
  transitions: ReadonlyArray<PathTransition>,
): Result.Result<ReadonlyArray<PathTransition>, LinkReadFailed> =>
  Option.match(Arr.findFirst(transitions, changesGitlink), {
    onSome: (gitlink) =>
      Result.fail(
        new LinkReadFailed({
          reason: UnsupportedReasons.GitlinkChanged,
          detail: gitlink.toPath,
        }),
      ),
    onNone: () => Result.succeed(Arr.flatMap(transitions, unpaired)),
  })

/** Whether either side of a change is a gitlink. */
const changesGitlink = (transition: PathTransition): boolean =>
  transition.fromMode === gitlinkMode || transition.toMode === gitlinkMode

/** A rename from the empty blob as two changes; any other change as it is. */
const unpaired = (transition: PathTransition): ReadonlyArray<PathTransition> =>
  transition.kind === TransitionKinds.Renamed &&
  Arr.contains(emptyBlobIds, transition.fromId)
    ? [deletionOf(transition), additionOf(transition)]
    : [transition]

/** The deletion of a rename's source. */
const deletionOf = (transition: PathTransition): PathTransition => ({
  kind: TransitionKinds.Deleted,
  fromPath: transition.fromPath,
  toPath: transition.fromPath,
  fromMode: transition.fromMode,
  toMode: absentMode,
  fromId: transition.fromId,
  toId: zerosOf(transition.fromId),
})

/** The addition of a rename's target. */
const additionOf = (transition: PathTransition): PathTransition => ({
  kind: TransitionKinds.Added,
  fromPath: transition.toPath,
  toPath: transition.toPath,
  fromMode: absentMode,
  toMode: transition.toMode,
  fromId: zerosOf(transition.toId),
  toId: transition.toId,
})

/** The id of the absent side, as git prints it: `id`'s length in zeros. */
const zerosOf = (id: string): string => String.replace(hexDigit, "0")(id)
