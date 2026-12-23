// What each brief tells the agent to do: the findings block format, the
// check commands line and the "What to do" body, apart from brief.ts
// because they are the long fixed wording.
import { Array, Option, String } from "effect"
import {
  codexTestCommandsParagraphs,
  type TestBrief,
  testCommandsParagraphs,
} from "./test-brief.ts"
import { lineBreak, paragraphBreak } from "./brief-layout.ts"

/** The handoff instruction for an editor that stops early (dogfood-45). */
const incompleteWorkInstruction =
  "If you stop before the task is done, write the line\n" +
  "`Work incomplete: <reason>` on its own line, outside any code block or\n" +
  "quote, then say what you finished and what stopped you."

/** The implementer's closing instruction. */
export const implementInstruction =
  "Carry out the task in the working directory. Do not commit. End your\n" +
  "reply with a short handoff: what you changed, what you left undone, and\n" +
  "what the reviewer should check." +
  paragraphBreak +
  incompleteWorkInstruction

/**
 * How the Claude reviewer searches (dogfood-23 owner ruling 8): the pinned
 * client has no Grep or Glob tool, and its profile allows `rg` through Bash.
 */
export const rgRule =
  "Search the tree with `rg` through Bash. Read files with the Read tool\n" +
  "or `cat`; nothing in this session may write."

/**
 * How the implementer and the corrector search (dogfood-25 owner ruling
 * 10): with `rg` through Bash, which their profile allows bare and with
 * arguments, rather than file by file. It names no read boundary and
 * shares no wording with the reviewer's {@link rgRule}.
 */
export const editingSearch =
  "To find code, search the working directory with `rg` through Bash, for\n" +
  "example `rg -n 'name' src`, rather than opening files one at a time to\n" +
  "look for it. Open a file with the Read tool once you know where to look."

/**
 * The implementer's "Progress" section (roadmap, "A step's progress at a
 * glance"; dogfood-26 ruling 10): a numbered checklist from the task's
 * Steps and Tests table as the first message, posted again with items
 * ticked at each milestone, so `tl-watch` shows where the step stands.
 */
export const implementProgress =
  "Post a checklist as your first message: one line per item of the\n" +
  "task's Steps and of its Tests table, in their order, each in the form\n" +
  "`- [ ] <n>. <item>`, numbered from 1. At each milestone, post the\n" +
  "whole checklist again with every finished item ticked, as\n" +
  "`- [x] <n>. <item>`, so the owner can follow your progress."

/**
 * The corrector's "Progress" section (dogfood-26 ruling 10): as the
 * implementer's, its items the findings to address.
 */
export const correctProgress =
  "Post a checklist as your first message: one line per finding to\n" +
  "address, in their order, each in the form `- [ ] <n>. <finding>`,\n" +
  "numbered from 1. At each milestone, post the whole checklist again\n" +
  "with every finished item ticked, as `- [x] <n>. <finding>`, so the\n" +
  "owner can follow your progress."

/**
 * {@link editingSearch} for a Codex editor (Codex editing design,
 * "Commands without an allow-list"): `rg` in the shell; Codex has no Read
 * tool.
 */
export const codexEditingSearch =
  "To find code, search the working directory with `rg` in your shell, for\n" +
  "example `rg -n 'name' src`, rather than opening files one at a time to\n" +
  "look for it."

/** The corrector's closing instruction. */
export const correctInstruction =
  "Address each finding in the working directory. Do not commit. End your\n" +
  "reply with a short handoff: what you changed for each finding and what\n" +
  "you left open." +
  paragraphBreak +
  incompleteWorkInstruction

/**
 * The findings block format every reviewer is asked for: exactly one final
 * fenced `json` block holding an array of findings in the shape
 * `decodeFindingsBlock` (findings.ts) accepts, with an example in that
 * shape, the rule that each finding's id is distinct (a repeated id makes
 * the block malformed; v0.2.0 design, "Commands and events"), the rule
 * that an empty array requests no changes (plan "Outcomes and usable
 * attempts"), and the rule that a reply with more than one json block is
 * not read (dogfood-39 ruling 5; the decoder refuses it). The review
 * brief and the task-review brief both end with it (dogfood-17 owner
 * ruling 4); it begins mid-line, after each brief's own lead sentence.
 */
export const findingsBlockFormat = Array.join(
  [
    "End your reply with exactly one fenced code",
    "block tagged json that holds an array of findings. Each finding is an",
    'object with "id", "severity", an optional "file" and "summary", and',
    "every value is a non-empty string. For example:",
    String.empty,
    "```json",
    "[",
    "  {",
    '    "id": "F1",',
    '    "severity": "major",',
    '    "file": "src/example.ts",',
    '    "summary": "What is wrong, and why."',
    "  }",
    "]",
    "```",
    String.empty,
    "Each finding's \"id\" must be distinct from every other finding's id.",
    "An empty array, [], means you request no changes.",
    "A reply with more than one json block is not read.",
  ],
  lineBreak,
)

/**
 * The reviewer's closing request: its lead sentence, then the
 * {@link findingsBlockFormat} on the same line, byte for byte the request
 * before the format was split out (dogfood-17 owner ruling 4).
 */
export const findingsRequest =
  "Review the changes against the task. " + findingsBlockFormat

/** The design's five questions (design "The task-review brief"). */
export const taskReviewQuestions = Array.join(
  [
    "1. Can the implementer carry the task out inside its sandbox, with every",
    "   input inside the worktree? What can only the coordinator or the",
    "   owner provide?",
    "2. Is the task faithful to the documents it cites? Name contradictions",
    "   and gaps.",
    "3. For each fact in its tests table: does the counterexample separate",
    "   the fact from its nearest weaker variant? Which facts are missing?",
    "4. Which existing tests and gates will the change break that the task",
    "   does not list?",
    "5. What needs the owner's decision rather than a change to the text?",
  ],
  lineBreak,
)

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
      whatToDo(instruction, checkCommands) +
      paragraphBreak +
      testCommandsParagraphs(brief),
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
      codexWhatToDo(instruction, checkCommands) +
      paragraphBreak +
      codexTestCommandsParagraphs(brief),
  })

/**
 * The line that ends "What to do" when the configuration names check
 * commands (dogfood-3b): the commands in configuration order, each in
 * backticks, on one unwrapped line. The profile allows each as one exact
 * Bash rule; the timeout is in milliseconds.
 */
const checkCommandsLine = (commands: ReadonlyArray<string>) =>
  "You may run these check commands with the Bash tool, " +
  "each exactly as written: " +
  `${backtickedList(commands)}. ` +
  "They run in the Bash sandbox, with no network and the git " +
  "directories read-only; " +
  "give the Bash tool a timeout of 600000 ms."

/**
 * Codex's check commands line (Codex editing design, "Commands without an
 * allow-list"): the commands as in {@link checkCommandsLine}, run in the
 * shell inside the sandbox; Codex has no Bash tool timeout to set.
 */
const codexCheckCommandsLine = (commands: ReadonlyArray<string>) =>
  "You may run these check commands in your shell, " +
  "each exactly as written: " +
  `${backtickedList(commands)}. ` +
  "They run in the sandbox, with no network and the git " +
  "directories read-only."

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
