// What an owner's shell makes of a word pasted from `next`'s text
// (dogfood-14 review 5 F1): the word is handed, unquoted, to a POSIX shell,
// and the shell's argv is read back one per line, as
// test/format/shell-word.test.ts does. A word the shell would split,
// unquote or expand comes back as something else.
import { Array as Arr, String as Str } from "effect"
import { spawnSync } from "node:child_process"

/**
 * The arguments `/bin/sh` passes to a command when `word` is pasted after
 * it unquoted: `printf '%s\n' <word>`, one argument per output line.
 */
export const shellArguments = (word: string): ReadonlyArray<string> =>
  Arr.dropRight(
    Str.split(
      spawnSync("/bin/sh", ["-c", `printf '%s\\n' ${word}`], {
        encoding: "utf8",
      }).stdout,
      "\n",
    ),
    1,
  )
