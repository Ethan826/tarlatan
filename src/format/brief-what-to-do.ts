// The body of an editing brief's "What to do": the closing instruction,
// then the check commands line (dogfood-3b) and the test commands'
// paragraphs (dogfood-11 ruling 10) when there are any, in Claude's words
// or Codex's (Codex editing design, "Commands without an allow-list").
// Apart from brief-instructions.ts so that module stays within its length;
// brief-instructions.ts re-exports both bodies.
import { Array, Option, String } from "effect"
import {
  codexTestCommandsParagraphs,
  type TestBrief,
  testCommandsParagraphs,
} from "./test-brief.ts"
import { paragraphBreak } from "./brief-layout.ts"

/**
 * `whatToDo`, then, when `tests` is given, a blank line and the
 * test commands' paragraphs (dogfood-11 ruling 10). Without `tests` it is
 * `whatToDo` byte for byte.
 */
export const whatToDoWithTests = (
  instruction: string,
  checkCommands: ReadonlyArray<string>,
  tests: TestBrief | undefined,
) =>
  Option.match(Option.fromNullishOr(tests), {
    onNone: () => whatToDo(instruction, checkCommands),
    onSome: (brief) =>
      String.ReducerConcat.combineAll([
        whatToDo(instruction, checkCommands),
        paragraphBreak,
        testCommandsParagraphs(brief),
      ]),
  })

/**
 * {@link whatToDoWithTests} for a Codex editor (Codex editing design,
 * "Commands without an allow-list"): the check commands sentence names
 * the shell and no Bash timeout, and the test paragraphs are Codex's.
 * Without check or test commands it is `instruction` byte for byte.
 */
export const codexWhatToDoWithTests = (
  instruction: string,
  checkCommands: ReadonlyArray<string>,
  tests: TestBrief | undefined,
) =>
  Option.match(Option.fromNullishOr(tests), {
    onNone: () => codexWhatToDo(instruction, checkCommands),
    onSome: (brief) =>
      String.ReducerConcat.combineAll([
        codexWhatToDo(instruction, checkCommands),
        paragraphBreak,
        codexTestCommandsParagraphs(brief),
      ]),
  })

/**
 * The line that ends "What to do" when the configuration names check
 * commands (dogfood-3b): the commands in configuration order, each in
 * backticks, on one unwrapped line. The profile allows each as one exact
 * Bash rule; the timeout is in milliseconds.
 */
const checkCommandsLine = (commands: ReadonlyArray<string>) =>
  String.ReducerConcat.combineAll([
    "You may run these check commands with the Bash tool, ",
    "each exactly as written: ",
    `${backtickedList(commands)}. `,
    "They run in the Bash sandbox, with no network and the git ",
    "directories read-only; ",
    "give the Bash tool a timeout of 600000 ms.",
  ])

/**
 * Codex's check commands line (Codex editing design, "Commands without an
 * allow-list"): the commands as in {@link checkCommandsLine}, run in the
 * shell inside the sandbox; Codex has no Bash tool timeout to set.
 */
const codexCheckCommandsLine = (commands: ReadonlyArray<string>) =>
  String.ReducerConcat.combineAll([
    "You may run these check commands in your shell, ",
    "each exactly as written: ",
    `${backtickedList(commands)}. `,
    "They run in the sandbox, with no network and the git ",
    "directories read-only.",
  ])

/** The commands, each in backticks, separated by commas. */
const backtickedList = (commands: ReadonlyArray<string>) =>
  Array.join(
    Array.map(commands, (command) => `\`${command}\``),
    ", ",
  )

/**
 * Codex's "What to do": `instruction`, then a blank line and
 * {@link codexCheckCommandsLine} when `checkCommands` is non-empty.
 */
const codexWhatToDo = (
  instruction: string,
  checkCommands: ReadonlyArray<string>,
) =>
  Array.isReadonlyArrayNonEmpty(checkCommands)
    ? `${instruction}${paragraphBreak}${codexCheckCommandsLine(checkCommands)}`
    : instruction

/**
 * The body of "What to do": `instruction`, then a blank line and the
 * check commands line when `checkCommands` is non-empty. With none it is
 * `instruction` alone, byte for byte.
 */
const whatToDo = (instruction: string, checkCommands: ReadonlyArray<string>) =>
  Array.isReadonlyArrayNonEmpty(checkCommands)
    ? `${instruction}${paragraphBreak}${checkCommandsLine(checkCommands)}`
    : instruction
