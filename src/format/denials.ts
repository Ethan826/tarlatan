// What a brief says a denial means (design ruling 7; dogfood-18 owner
// ruling 6; Pinnule item 15). The implement and correct briefs carry the
// whole rule in their "Denials" section: route a refused read or edit
// inside the working directory to the file tools, and stop on a refused
// effect. The review and task-review briefs carry a reviewer's form, in
// "If something is denied": a denied read is routed to another read, a
// denied effect stops, and a stopped review says so (dogfood-26 ruling 11).
// Since dogfood-33 (ruling 5) the Codex reviewer, with a writable `$TMPDIR`,
// has its own form, in both Codex briefs; Claude's keeps its bytes.
// Every text lives here, in a module that imports neither brief, since
// task-review-brief.ts already imports brief.ts and either home would make
// a cycle. The reviewers' two rules live in reviewer-denials.ts, which
// also imports neither, and are re-exported here: owner rulings R6 and R7
// would have taken this module past 250 lines. The Codex editor's rule names
// Domain's protected names, rendered here from the list (dogfood-30
// ruling 1) that editor-texts.ts passes in with the launch's tests
// (dogfood-43b).
import { Array as Arr, Match, Option, String } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import {
  codexReviewerDenialRule,
  reviewerDenialRule,
} from "./reviewer-denials.ts"

export {
  codexReviewerDenialRule,
  reviewerDenialRule,
} from "./reviewer-denials.ts"

/**
 * The sandbox sentence of the Codex session review brief (dogfood-33
 * ruling 5; review F6): what the reviewer may read (the working directory
 * and the git directories, not Codex's home, which the profile denies),
 * and `$TMPDIR` as the one writable path.
 */
const codexReviewSandbox = String.ReducerConcat.combineAll([
  "Your commands run in a sandbox. You may read the working directory and\n",
  "the git directories, but not Codex's home. You may also create, write\n",
  "and read temporary files under `$TMPDIR`; nothing else is writable,\n",
  "and there is no network.",
])

/**
 * The Codex variant of the review brief's denial section (dogfood-33
 * ruling 5, task review 2, F5): the sandbox sentence naming `$TMPDIR` as
 * writable, then {@link codexReviewerDenialRule}.
 */
export const codexReviewDenials = String.ReducerConcat.combineAll([
  codexReviewSandbox,
  "\n",
  codexReviewerDenialRule,
])

/**
 * The review brief's "If something is denied" for the reviewing
 * `client`: {@link codexReviewDenials} for Codex, and for Claude or none
 * {@link reviewerDenialRule}, whose bytes dogfood-33 keeps.
 */
export const reviewDenials = (client: Client | undefined): string =>
  Match.value(
    Option.getOrElse(Option.fromNullishOr(client), () => Clients.Claude),
  ).pipe(
    Match.when(Clients.Codex, () => codexReviewDenials),
    Match.when(Clients.Claude, () => reviewerDenialRule),
    Match.exhaustive,
  )

/**
 * The body of the implement and correct briefs' "Denials" section, in the
 * owner's wording (design ruling 7; dogfood-18 owner ruling 6, with the
 * owner's ruling 4 of 2026-12-03 that the agent does not delete files):
 * Bash runs only the commands the brief names; each runs from the working
 * directory itself, since Claude Code's shell leaves a scratch directory
 * where it stands (dogfood-52 owner ruling 3); a refused read or edit
 * inside the working directory goes to the Read, Edit and Write tools; a
 * refused effect is quoted in the handoff and stops the agent; a tool's
 * failed temporary or cache write, when the command still ran, is not a
 * denial; and files to delete are listed for the coordinator.
 */
export const denialsRule = String.ReducerConcat.combineAll([
  "Bash runs only the commands named above. Run each one from the working\n",
  "directory itself, never from a directory inside it: the shell leaves a\n",
  "scratch directory where it stands, and a check can fail on it. Read\n",
  "and edit files inside the working directory with the Read, Edit and\n",
  "Write tools: when Bash refuses such a read or edit, use those tools\n",
  "instead. When the effect itself is refused (a path outside the working\n",
  "directory, a protected path, the purpose of a refused command such as\n",
  "`git commit`), quote the denial in your handoff and stop. A warning\n",
  "that a tool could not write a temporary or cache file, when the\n",
  "command still ran and printed its result, is not a denial: note it and\n",
  "continue. Do not delete files: list each file to delete in your\n",
  "handoff, and the coordinator deletes it.",
])

/**
 * The longest line of Codex's denials rule, in characters: the owner's
 * wording of the eight names before dogfood-30 fills its lines to this
 * width word by word, so {@link codexDenialsRuleFor} wraps any name list
 * the same way and only the lines the list reaches move.
 */
const codexRuleWidth = 66

/** No lines yet: where filling the rule's words starts. */
const noLines: ReadonlyArray<string> = Arr.empty()

/** The words of Codex's denials rule before the protected names. */
const beforeNames = String.ReducerConcat.combineAll([
  "Your commands run in a sandbox: you can write only in the working ",
  "directory and `$TMPDIR`; the git directories are read-only; there ",
  "is no network. Do not create, change or delete any path with a ",
  "component named",
])

/** The test rule for the launch (dogfood-43b ruling 2). */
const testsRule = (hasTests: boolean): string =>
  hasTests
    ? " and tests only through `tl-test`"
    : ", and run tests only through them"

/** The words of Codex's denials rule after the protected names. */
const afterNames = (hasTests: boolean): string =>
  String.ReducerConcat.combineAll([
    "in any letter case, at any depth: tarlatan discards an attempt that ",
    "does. Edit with `apply_patch`, search with `rg`, run the check ",
    `commands exactly as written${testsRule(hasTests)}. Do not `,
    "install packages, start services, commit, push or change git ",
    "configuration. When a write or command is refused and its effect is ",
    "what you need, quote the refusal in your handoff and stop. A warning ",
    "that a tool could not write a temporary or cache file, when the ",
    "command still ran and printed its result, is not a denial: note it ",
    "and continue. Do not delete files: list each file to delete in your ",
    "handoff, and the coordinator deletes it.",
  ])

/**
 * The body of the Codex implement and correct briefs' "Denials" section
 * for the protected names `names`, in their order (Codex editing design,
 * "Commands without an allow-list"): Codex has no command allow-list, so
 * the sandbox is the stated boundary (the working directory and `$TMPDIR`
 * writable, the git directories read-only, no network); a protected name
 * at any depth, in any letter case, makes the attempt unusable (D2);
 * edits go through `apply_patch`, searches through `rg`; tests run only
 * through `tl-test` when `hasTests` is true, otherwise only through the
 * check commands (dogfood-43b ruling 2); no installs, services, commits,
 * pushes or git configuration; a refused effect is quoted and stops the
 * agent. Its last two sentences are {@link denialsRule}'s: a failed
 * temporary or cache write is not a denial, and the agent lists files to
 * delete rather than deleting them (owner's ruling 4 of 2026-12-03). Each
 * name is in
 * backticks, separated by commas, with `or` before the last; the text is
 * filled word by word into lines of at most 66 characters when its words
 * fit that width. `names` is nonempty by its type, since the sentence
 * needs a name to be complete.
 */
export const codexDenialsRuleFor = (
  names: Arr.NonEmptyReadonlyArray<string>,
  hasTests: boolean,
): string =>
  Arr.join(
    Arr.reduce(
      String.split(
        `${beforeNames} ${nameList(names)}, ${afterNames(hasTests)}`,
        " ",
      ),
      noLines,
      withWord,
    ),
    "\n",
  )

/** `names` in backticks, joined by commas with `or` before the last. */
const nameList = (names: Arr.NonEmptyReadonlyArray<string>): string =>
  codeList(Arr.map(names, inBackticks))

/** `names`, already as code, joined by commas with `or` before the last. */
const codeList = (names: Arr.NonEmptyReadonlyArray<string>): string =>
  listedBefore(Arr.initNonEmpty(names), Arr.lastNonEmpty(names))

/** `last`, after the names `init` joined by commas and `or`. */
const listedBefore = (init: ReadonlyArray<string>, last: string): string =>
  Arr.match(init, {
    onEmpty: () => last,
    onNonEmpty: (before) => `${Arr.join(before, ", ")} or ${last}`,
  })

/** A name as code. */
const inBackticks = (name: string): string => `\`${name}\``

/**
 * `lines` with `word` added: on the last line when it still fits in
 * {@link codexRuleWidth} characters, otherwise on a new line.
 */
const withWord = (
  lines: ReadonlyArray<string>,
  word: string,
): ReadonlyArray<string> =>
  Arr.matchRight(lines, {
    onEmpty: () => [word],
    onNonEmpty: (init, last) => lastLineWith(init, last, word),
  })

/** The lines `init` and `last` with `word` after `last` or below it. */
const lastLineWith = (
  init: ReadonlyArray<string>,
  last: string,
  word: string,
): ReadonlyArray<string> =>
  String.length(last) + 1 + String.length(word) <= codexRuleWidth
    ? Arr.append(init, `${last} ${word}`)
    : Arr.appendAll(init, [last, word])
