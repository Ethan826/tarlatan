// The parts of the implement and correct briefs that differ by editing
// client (Codex editing design, "Commands without an allow-list" and
// "`tl-test` under Codex"): "What to do" with its check and test
// commands, "Searching" and "Denials". Claude's are the texts every brief
// had before; Codex's name the shell and the sandbox. Chosen by one
// `Match.exhaustive`, as Program chooses the editor's other pieces.
import { Match, Option } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import { protectedNames } from "../domain/protected-names.ts"
import { codexEditingSearch, editingSearch } from "./brief-instructions.ts"
import {
  codexWhatToDoWithTests,
  whatToDoWithTests,
} from "./brief-what-to-do.ts"
import { codexDenialsRuleFor, denialsRule } from "./denials.ts"
import type { TestBrief } from "./test-brief.ts"

/** The texts of an editing brief that differ by client. */
export interface EditorTexts {
  /** "What to do": the instruction, then the check and test commands. */
  readonly whatToDo: (
    instruction: string,
    checkCommands: ReadonlyArray<string>,
    tests: TestBrief | undefined,
  ) => string
  /** The body of "Searching". */
  readonly search: string
  /** The body of "Denials". */
  readonly denials: string
}

/** Claude's texts, the briefs' bytes before Codex editing. */
const claudeTexts: EditorTexts = {
  whatToDo: whatToDoWithTests,
  search: editingSearch,
  denials: denialsRule,
}

/** Codex's texts, with the denials rule for this launch's test commands. */
const codexTexts = (tests: TestBrief | undefined): EditorTexts => ({
  whatToDo: codexWhatToDoWithTests,
  search: codexEditingSearch,
  denials: codexDenialsRuleFor(
    protectedNames,
    Option.isSome(Option.fromNullishOr(tests)),
  ),
})

/** The texts for `client` and `tests`; Claude's when no client is given. */
export const editorTexts = (
  client: Client | undefined,
  tests: TestBrief | undefined,
): EditorTexts =>
  Match.value(
    Option.getOrElse(Option.fromNullishOr(client), () => Clients.Claude),
  ).pipe(
    Match.when(Clients.Claude, () => claudeTexts),
    Match.when(Clients.Codex, () => codexTexts(tests)),
    Match.exhaustive,
  )
