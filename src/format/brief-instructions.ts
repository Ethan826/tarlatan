// What each brief tells the agent to do: the findings block format and the
// closing instructions, apart from brief.ts because they are the long fixed
// wording. The "What to do" body, with the check commands line, is in
// brief-what-to-do.ts, which this module re-exports.
import { Array, String } from "effect"
import { lineBreak, paragraphBreak } from "./brief-layout.ts"

export {
  codexWhatToDoWithTests,
  whatToDoWithTests,
} from "./brief-what-to-do.ts"

/** The handoff instruction for an editor that stops early (dogfood-45). */
const incompleteWorkInstruction = String.ReducerConcat.combineAll([
  "If you stop before the task is done, write the line\n",
  "`Work incomplete: <reason>` on its own line, outside any code block or\n",
  "quote, then say what you finished and what stopped you. Do not write it\n",
  "only because you may not run a check or a test here, or because the\n",
  "sandbox keeps one from working: finish the rest, and list in the handoff\n",
  "what you did not run. If one ran and failed, or you cannot go on without\n",
  "its output, the first sentence still applies.",
])

/** The implementer's closing instruction. */
export const implementInstruction = String.ReducerConcat.combineAll([
  "Carry out the task in the working directory. Do not commit. End your\n",
  "reply with a short handoff: what you changed, what you left undone, and\n",
  "what the reviewer should check.",
  paragraphBreak,
  incompleteWorkInstruction,
])

/**
 * How the Claude reviewer searches (dogfood-23 owner ruling 8): the pinned
 * client has no Grep or Glob tool, and its profile allows `rg` through Bash.
 */
export const rgRule = String.ReducerConcat.combineAll([
  "Search the tree with `rg` through Bash. Read files with the Read tool\n",
  "or `cat`; nothing in this session may write.",
])

/**
 * How the implementer and the corrector search (dogfood-25 owner ruling
 * 10): with `rg` through Bash, which their profile allows bare and with
 * arguments, rather than file by file. It names no read boundary and
 * shares no wording with the reviewer's {@link rgRule}.
 */
export const editingSearch = String.ReducerConcat.combineAll([
  "To find code, search the working directory with `rg` through Bash, for\n",
  "example `rg -n 'name' src`, rather than opening files one at a time to\n",
  "look for it. Open a file with the Read tool once you know where to look.",
])

/**
 * The implementer's "Progress" section (roadmap, "A step's progress at a
 * glance"; dogfood-26 ruling 10): a numbered checklist from the task's
 * Steps and Tests table as the first message, posted again with items
 * ticked at each milestone, so `tl-watch` shows where the step stands.
 */
export const implementProgress = String.ReducerConcat.combineAll([
  "Post a checklist as your first message: one line per item of the\n",
  "task's Steps and of its Tests table, in their order, each in the form\n",
  "`- [ ] <n>. <item>`, numbered from 1. At each milestone, post the\n",
  "whole checklist again with every finished item ticked, as\n",
  "`- [x] <n>. <item>`, so the owner can follow your progress.",
])

/**
 * The corrector's "Progress" section (dogfood-26 ruling 10): as the
 * implementer's, its items the findings to address.
 */
export const correctProgress = String.ReducerConcat.combineAll([
  "Post a checklist as your first message: one line per finding to\n",
  "address, in their order, each in the form `- [ ] <n>. <finding>`,\n",
  "numbered from 1. At each milestone, post the whole checklist again\n",
  "with every finished item ticked, as `- [x] <n>. <finding>`, so the\n",
  "owner can follow your progress.",
])

/**
 * {@link editingSearch} for a Codex editor (Codex editing design,
 * "Commands without an allow-list"): `rg` in the shell; Codex has no Read
 * tool.
 */
export const codexEditingSearch = String.ReducerConcat.combineAll([
  "To find code, search the working directory with `rg` in your shell, for\n",
  "example `rg -n 'name' src`, rather than opening files one at a time to\n",
  "look for it.",
])

/** The corrector's closing instruction. */
export const correctInstruction = String.ReducerConcat.combineAll([
  "Address each finding in the working directory. Do not commit. End your\n",
  "reply with a short handoff: what you changed for each finding and what\n",
  "you left open.",
  paragraphBreak,
  incompleteWorkInstruction,
])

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
export const findingsRequest = String.ReducerConcat.combineAll([
  "Review the changes against the task. ",
  findingsBlockFormat,
])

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
