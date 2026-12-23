// The path transition text of `tl account`, apart from account.ts to keep
// the mode, object id and rename wording together.
import { Boolean, String } from "effect"
import { TransitionKinds } from "../domain/account-vocabularies.ts"
import type { PathTransition } from "../domain/account.ts"
import { markdownPath } from "./account-markdown-path.ts"
import { transitionWords } from "./account-words.ts"

/** A change: how, both modes and ids, and a rename's two paths. */
export const transitionText = (transition: PathTransition): string =>
  String.ReducerConcat.combineAll([
    `${transitionWords[transition.kind]} `,
    `${transition.fromMode} ${transition.fromId} to `,
    `${transition.toMode} ${transition.toId}${renameText(transition)}`,
  ])

/** A rename's source and target, each a code span; nothing otherwise. */
const renameText = (transition: PathTransition): string =>
  Boolean.match(transition.kind === TransitionKinds.Renamed, {
    onTrue: () =>
      String.ReducerConcat.combineAll([
        `, from ${markdownPath(transition.fromPath)} `,
        `to ${markdownPath(transition.toPath)}`,
      ]),
    onFalse: () => String.empty,
  })
