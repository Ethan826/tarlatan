// Shared inputs of the brief tests: a tree, a base, the fresh-session line,
// check commands, the no-rulings and denials sections, `insertedBefore` for
// golden briefs, and a review input.
// Split from brief.test.ts; its full header is in brief.test.ts.
import { Array as Arr, Option, String as Str } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { snapshotCoverage } from "../../src/format/brief.ts"
import type { ChangedPath } from "../../src/format/name-status.ts"

export const tree = Revision.make("4b825dc642cb6eb9a060e54bf8d69288fbee4904")

export const base = Revision.make("78981922613b2afb6025042ff6bd878ac1994e85")

export const single = (status: string, path: string): ChangedPath => ({
  status,
  source: Option.none(),
  path,
})

const moved = (status: string, source: string, path: string): ChangedPath => ({
  status,
  source: Option.some(source),
  path,
})

export const fresh =
  "You work in a fresh session: you have no transcript of any earlier\n" +
  "session, and everything you need is in this brief."

/** Two configured check commands, in configuration order (dogfood-3b). */
export const twoCommands = ["bun run verify", "bun run test"]

/** The one unwrapped line that names `twoCommands`, byte for byte. */
export const twoCommandsLine =
  "You may run these check commands with the Bash tool, each exactly as " +
  "written: `bun run verify`, `bun run test`. " +
  "They run in the Bash sandbox, with no network and the git directories " +
  "read-only; give the Bash tool a timeout of 600000 ms."

/** The lines dogfood-6b adds to every brief with no ruling: the "Owner rulings"
 * section saying `None.`. */
export const noRulingsLines = ["## Owner rulings", "", "None.", ""]

/**
 * The section dogfood-18 adds after "What to do" in the implement and
 * correct briefs (its ruling 6), written out here, so a change of the
 * text in Format fails this test.
 */
const denialsSection =
  "## Denials\n\n" +
  "Bash runs only the commands named above. Read and edit files inside\n" +
  "the working directory with the Read, Edit and Write tools: when Bash\n" +
  "refuses such a read or edit, use those tools instead. When the effect\n" +
  "itself is refused (a path outside the working directory, a protected\n" +
  "path, the purpose of a refused command such as `git commit`), quote\n" +
  "the denial in your handoff and stop. A warning that a tool could not\n" +
  "write a temporary or cache file, when the command still ran and\n" +
  "printed its result, is not a denial: note it and continue. Do not\n" +
  "delete files: list each file to delete in your handoff, and the\n" +
  "coordinator deletes it."

/**
 * The section dogfood-25 adds before "Denials" in the implement and correct
 * briefs (its ruling 10), written out here, so a change of the text in
 * Format fails this test; it names `rg` and shares no wording with the
 * reviewer's search rule.
 */
export const searchingSection =
  "## Searching\n\n" +
  "To find code, search the working directory with `rg` through Bash, for\n" +
  "example `rg -n 'name' src`, rather than opening files one at a time to\n" +
  "look for it. Open a file with the Read tool once you know where to look."

/**
 * `brief`, which ends in one newline, with {@link searchingSection} and
 * {@link denialsSection} after it, each after a blank line (dogfood-25 put
 * "Searching" before "Denials").
 */
export const withDenials = (brief: string) =>
  `${brief}\n${searchingSection}\n\n${denialsSection}\n`

/**
 * `text` with `inserted` added as lines of their own just before the
 * first line equal to `before`, and nothing else changed; none if `text`
 * has no such line.
 */
export const insertedBefore = (
  text: string,
  before: string,
  inserted: ReadonlyArray<string>,
) => {
  const lines = Str.split(text, "\n")
  return Option.map(
    Arr.findFirstIndex(lines, (line) => line === before),
    (index) =>
      Arr.join(
        [...Arr.take(lines, index), ...inserted, ...Arr.drop(lines, index)],
        "\n",
      ),
  )
}

export const reviewInput = {
  task: "Add a greeting.\n",
  rulings: [],
  tree,
  baseRevision: base,
  changedPaths: [single("M", "src/a b.ts"), moved("R100", "old", "new\nline")],
  lastHandoff: "Added greet().\n",
  coverage: snapshotCoverage,
}
