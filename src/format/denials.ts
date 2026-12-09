// What a brief says a denial means (design ruling 7; dogfood-18 owner
// ruling 6; Pinnule item 15). The implement and correct briefs carry the
// whole rule in their "Denials" section: route a refused read or edit
// inside the working directory to the file tools, and stop on a refused
// effect. The review and task-review briefs carry a reviewer's form, in
// "If something is denied": a denied read is routed to another read, a
// denied effect stops, and a stopped review says so (dogfood-26 ruling 11).
// Both texts live here, in a module that imports neither brief, since
// task-review-brief.ts already imports brief.ts and either home would make
// a cycle. Codex's rule names Domain's protected names, rendered here from
// the list (dogfood-30 ruling 1).
import { Array as Arr, String } from "effect"
import { protectedNames } from "../domain/protected-names.ts"

/**
 * The denial rule of a reviewer (design ruling 7; the owner's ruling of
 * 2026-12-01, which dogfood-26 ruling 11 brings to the review briefs): a
 * denied read is routing, so the reviewer reads the same file with
 * another allowed command or its file-reading tool; a denied effect is a
 * stop, quoted in the reply. A tool's failed temporary or cache write,
 * when the command still ran and printed its result, is not a denial
 * (owner, 2026-12-03). A reviewer that stops writes the line
 * `Review incomplete: <reason>` on its own line, outside any fence or
 * quote, right before its final JSON block, so the review is never read
 * as passing (review-incomplete.ts). So it holds the routing, the stop and
 * the marker, not the stop alone; it was `stopRule` before dogfood-26. The
 * review brief and the task-review brief both carry it, byte for byte
 * (dogfood-18 owner ruling 6).
 */
export const reviewerDenialRule =
  "If a read is denied, that is routing, not a stop: read the same file\n" +
  "with another command you are allowed, or with your file-reading tool.\n" +
  "If the effect itself is denied (a path outside the working directory,\n" +
  "a protected path, the purpose of a refused command), quote the denial\n" +
  "in your reply and stop. Do not reach the same effect another way.\n" +
  "A warning that a tool could not write a temporary or cache file, when\n" +
  "the command still ran and printed its result, is not a denial: note it\n" +
  "in your reply and continue. If you stop before the review is done,\n" +
  "write the line `Review incomplete: <reason>` on its own line, outside\n" +
  "any fence or quote, directly before your final JSON block, so the\n" +
  "review is not read as passing."

/**
 * The body of the implement and correct briefs' "Denials" section, in the
 * owner's wording (design ruling 7; dogfood-18 owner ruling 6, with the
 * owner's ruling 4 of 2026-12-03 that the agent does not delete files):
 * Bash runs only the commands the brief names; a refused read or edit
 * inside the working directory goes to the Read, Edit and Write tools; a
 * refused effect is quoted in the handoff and stops the agent; a tool's
 * failed temporary or cache write, when the command still ran, is not a
 * denial; and files to delete are listed for the coordinator.
 */
export const denialsRule =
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
 * The longest line of Codex's denials rule, in characters: the owner's
 * wording of the eight names before dogfood-30 fills its lines to this
 * width word by word, so {@link codexDenialsRuleFor} wraps any name list
 * the same way and only the lines the list reaches move.
 */
const codexRuleWidth = 66

/** No lines yet: where filling the rule's words starts. */
const noLines: ReadonlyArray<string> = []

/** The words of Codex's denials rule before the protected names. */
const beforeNames =
  "Your commands run in a sandbox: you can write only in the working " +
  "directory and `$TMPDIR`; the git directories are read-only; there " +
  "is no network. Do not create, change or delete any path with a " +
  "component named"

/** The words of Codex's denials rule after the protected names. */
const afterNames =
  "in any letter case, at any depth: tarlatan discards an attempt that " +
  "does. Edit with `apply_patch`, search with `rg`, run the check " +
  "commands exactly as written and tests only through `tl-test`. Do not " +
  "install packages, start services, commit, push or change git " +
  "configuration. When a write or command is refused and its effect is " +
  "what you need, quote the refusal in your handoff and stop. A warning " +
  "that a tool could not write a temporary or cache file, when the " +
  "command still ran and printed its result, is not a denial: note it " +
  "and continue. Do not delete files: list each file to delete in your " +
  "handoff, and the coordinator deletes it."

/**
 * The body of the Codex implement and correct briefs' "Denials" section
 * for the protected names `names`, in their order (Codex editing design,
 * "Commands without an allow-list"): Codex has no command allow-list, so
 * the sandbox is the stated boundary (the working directory and `$TMPDIR`
 * writable, the git directories read-only, no network); a protected name
 * at any depth, in any letter case, makes the attempt unusable (D2);
 * edits go through `apply_patch`, searches through `rg`, tests only
 * through `tl-test`; no installs, services, commits, pushes or git
 * configuration; a refused effect is quoted and stops the agent. Its last
 * two sentences are {@link denialsRule}'s: a failed temporary or cache
 * write is not a denial, and the agent lists files to delete rather than
 * deleting them (owner's ruling 4 of 2026-12-03). Each name is in
 * backticks, separated by commas, with `or` before the last; the text is
 * filled word by word into lines of at most 66 characters. `names` is
 * nonempty by its type, since the sentence needs a name to be complete.
 */
export const codexDenialsRuleFor = (
  names: Arr.NonEmptyReadonlyArray<string>,
): string =>
  Arr.join(
    Arr.reduce(
      String.split(`${beforeNames} ${nameList(names)}, ${afterNames}`, " "),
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

/**
 * Codex's denials rule for Domain's `protectedNames`
 * (domain/protected-names.ts), in its order (dogfood-30 ruling 1): a name
 * added there is named here with no other edit. Last in the module because
 * it is computed when the module loads, after the helpers above exist.
 */
export const codexDenialsRule = codexDenialsRuleFor(protectedNames)
