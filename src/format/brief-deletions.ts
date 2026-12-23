// The review brief's section on the paths the reviewed edit deleted (Codex
// editing design, "Protected names at any depth", Deletions; owner, D3):
// a deletion is listed, never refused, so the reviewer judges whether the
// task called for it. Each path is a JSON string on its own line, so a
// newline cannot pass for a new entry.
import { Array as Arr, String } from "effect"
import { lineBreak, paragraphBreak, quoted, section } from "./brief-layout.ts"

/** The sentence before the list of deleted paths. */
const deletionsIntroduction = String.ReducerConcat.combineAll([
  "The previous step deleted these paths, each as a JSON string. Judge\n",
  "whether the task called for each deletion.",
])

/**
 * The section "Deleted by the previous step" for `paths`, as a list of
 * at most one section: none when nothing was deleted, so the brief is as
 * before.
 */
export const deletionsSection = (
  paths: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Arr.match(paths, {
    onEmpty: () => Arr.empty(),
    onNonEmpty: (deleted) => [
      section(
        "Deleted by the previous step",
        `${deletionsIntroduction}${paragraphBreak}${Arr.join(
          Arr.map(deleted, quoted),
          lineBreak,
        )}`,
      ),
    ],
  })
