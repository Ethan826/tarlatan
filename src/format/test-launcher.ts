// The two files a launch with test commands writes beside the profile
// (design 2026-11-30-agent-run-tests-design.md, "The runner, `tl-test`",
// D3, A5; dogfood-11 rulings 3 and 4): the launcher, a `/bin/sh` script
// that the profile allows with arguments, and the launch file it names,
// which `tl-test` reads at a fixed argv position.
//
// The launcher first unsets every `NODE_*` and `BUN_*` variable it
// inherits, with helpers named by absolute path, so an inherited
// `NODE_OPTIONS=--import=...` cannot load code into `tl-test` (plan,
// "Review Focus" 2). It then replaces itself with Node, by absolute path,
// on `tl-test`'s script, by absolute path, and the launch file, by
// absolute path, followed by the agent's words. No path comes from the
// environment or from the agent's words (D3). Every path is a plain
// absolute path, checked before rendering, and is single-quoted all the
// same.
import { Array as Arr, Formatter, String } from "effect"
import type { TestLaunch } from "../domain/test-runs.ts"

/**
 * What the launcher runs: Node, `tl-test`'s script and the launch file, each a
 * real, plain absolute path.
 */
export interface LauncherInput {
  readonly node: string
  readonly script: string
  readonly launchFile: string
}

/** The indent of the launch file's JSON, in spaces. */
const jsonIndent = 2

/**
 * The line that unsets every inherited variable whose name starts with
 * `NODE_` or `BUN_` (the task review's form): `/usr/bin/env` lists the
 * environment, `/usr/bin/sed` prints each such name, and the loop unsets
 * it. A name holding a character other than letters, digits and `_` is
 * not matched, and no runtime reads one.
 */
const unsetRuntimeSwitches = String.ReducerConcat.combineAll([
  "for v in $(/usr/bin/env | /usr/bin/sed -n ",
  "'s/^\\(NODE_[A-Za-z0-9_]*\\)=.*/\\1/p;",
  "s/^\\(BUN_[A-Za-z0-9_]*\\)=.*/\\1/p'); ",
  'do unset "$v"; done',
])

/**
 * The launcher's text (dogfood-11 ruling 4): `#!/bin/sh`, `unset IFS` so
 * an inherited one cannot change how the names split, the loop that
 * unsets `NODE_*` and `BUN_*`, then `exec '<node>' '<script>'
 * '<launch file>' "$@"`, with a final newline.
 */
export const testLauncherText = (input: LauncherInput): string =>
  Arr.join(
    [
      "#!/bin/sh",
      "unset IFS",
      unsetRuntimeSwitches,
      String.ReducerConcat.combineAll([
        `exec ${quoted(input.node)} ${quoted(input.script)} `,
        `${quoted(input.launchFile)} "$@"`,
      ]),
      String.empty,
    ],
    "\n",
  )

/**
 * The launch file's text: Domain's `TestLaunch` as JSON indented by two
 * spaces, with a final newline. The same launch gives the same bytes.
 */
export const testLaunchText = (launch: TestLaunch): string =>
  `${Formatter.formatJson(launch, { space: jsonIndent })}\n`

/** A plain path in single quotes. */
const quoted = (path: string): string => `'${path}'`
