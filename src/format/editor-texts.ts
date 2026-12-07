// The parts of the implement and correct briefs that differ by editing
// client (Codex editing design, "Commands without an allow-list" and
// "`tl-test` under Codex"): "What to do" with its check and test
// commands, "Searching" and "Denials". Claude's are the texts every brief
// had before; Codex's name the shell and the sandbox. Chosen by one
// `Match.exhaustive`, as Program chooses the editor's other pieces.
import { Match, Option } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import {
  codexEditingSearch,
  codexWhatToDoWithTests,
  editingSearch,
  whatToDoWithTests,
} from "./brief-instructions.ts"
import { codexDenialsRule, denialsRule } from "./denials.ts"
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

/** Codex's texts: the shell, the sandbox and `tl-test`'s waiting rule. */
const codexTexts: EditorTexts = {
  whatToDo: codexWhatToDoWithTests,
  search: codexEditingSearch,
  denials: codexDenialsRule,
}

/** The texts for `client`; Claude's when none is given. */
export const editorTexts = (client: Client | undefined): EditorTexts =>
  Match.value(
    Option.getOrElse(Option.fromNullishOr(client), () => Clients.Claude),
  ).pipe(
    Match.when(Clients.Claude, () => claudeTexts),
    Match.when(Clients.Codex, () => codexTexts),
    Match.exhaustive,
  )
