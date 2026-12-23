// The rules for a test command's name and argv, apart from test-commands.ts
// because they hold the program and word checks.
import { Array as Arr, Formatter, Option, String } from "effect"
import { foldedCase } from "../domain/path-containment.ts"

/** The longest word of a command, in characters, as for a check command. */
const maxWordLength = 200

/**
 * A command's name: a lowercase letter, then lowercase letters, digits and
 * hyphens.
 */
const plainName = /^[a-z][a-z0-9-]*$/

/** A command word: the check commands' characters without the space (A15). */
const plainWord = /^[A-Za-z0-9._/:=@+-]+$/

/**
 * Program basenames a command may not run: a typo guard, not a boundary (A15).
 */
const refusedPrograms: ReadonlyArray<string> = ["git", "curl", "env"]

/**
 * A name that is not a lowercase letter then lowercase letters, digits and
 * hyphens.
 */
export const nameFlaw = (name: string): Option.Option<string> =>
  plainName.test(name)
    ? Option.none()
    : Option.some(
        String.ReducerConcat.combineAll([
          "has a name other than a lowercase letter then lowercase ",
          "letters, digits and -",
        ]),
      )

/** An empty argv, a refused word, or a refused program. */
export const commandFlaw = (
  command: ReadonlyArray<string>,
): Option.Option<string> =>
  Option.match(Arr.head(command), {
    onNone: () => Option.some("has an empty command"),
    onSome: (program) =>
      Option.orElse(Arr.head(Arr.getSomes(Arr.map(command, wordFlaw))), () =>
        programFlaw(program),
      ),
  })

/**
 * One argv word that is empty, too long, or holds a character other than
 * letters, digits and `._/:=@+-`.
 */
const wordFlaw = (word: string): Option.Option<string> =>
  String.isEmpty(word)
    ? Option.some("has an empty word in its command")
    : String.length(word) > maxWordLength
      ? Option.some(
          String.ReducerConcat.combineAll([
            "has a command word longer than ",
            `${globalThis.String(maxWordLength)} characters`,
          ]),
        )
      : plainWord.test(word)
        ? Option.none()
        : Option.some(
            String.ReducerConcat.combineAll([
              `has the command word ${Formatter.formatJson(word)}, `,
              "holding a character other than letters, digits and ._/:=@+-",
            ]),
          )

/** A program whose basename is `git`, `curl` or `env`. */
const programFlaw = (program: string): Option.Option<string> =>
  Option.map(
    Option.filter(Option.some(basenameOf(program)), isRefusedProgram),
    (name) => `runs ${name}`,
  )

/**
 * Whether a program's basename is one the rules refuse, in any letter
 * case: on a case-insensitive volume `/usr/bin/GIT` runs git (correction
 * 4, finding F4).
 */
const isRefusedProgram = (name: string): boolean =>
  Arr.contains(refusedPrograms, foldedCase(name))

/**
 * A program's basename: the last `/`-separated segment that is neither
 * empty nor `.`, so `/usr/bin/git/`, `CURL//` and `git/.` name `git` and
 * `CURL` as basename(1) does (correction 5, finding F4). Empty for a path
 * with no such segment.
 */
const basenameOf = (path: string): string =>
  Option.getOrElse(
    Arr.last(Arr.filter(String.split(path, "/"), isNamedSegment)),
    () => String.empty,
  )

/** Whether a path segment names an entry: not empty and not `.`. */
const isNamedSegment = (segment: string): boolean =>
  String.isNonEmpty(segment) && segment !== "."
