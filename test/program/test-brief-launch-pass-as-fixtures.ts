// The editors of test-brief-launch-pass-as.test.ts (dogfood-36 ruling 6):
// Claude and Codex as editor, each with its harness options, its
// implementer's and corrector's scripts and whether its launches need a
// waiver; the owner's findings file a correction reads; the brief a
// launch carried; and the stored golden as this build gives it.
import { Array as Arr, Effect, Option } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { type Client, Clients } from "../../src/domain/clients.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { withRunFromRoot } from "../format/run-from-root-brief.ts"
import { searchingHeading } from "../format/test-brief-035.ts"
import { withIncompleteWork } from "../format/work-incomplete-brief.ts"
import { codexEdit, codexOnlyClients } from "./codex-editing-fixtures.ts"
import { correctorEdit, implementerEdit, sessionIdOf } from "./handoff-steps.ts"
import type { Harness, HarnessOptions } from "./session-harness-types.ts"
import { testStateDir } from "./test-launch-fixtures.ts"

/** The Codex corrector's edit and last message. */
const codexCorrectorEdit: ClientScript = {
  ...codexReview("Named Ada."),
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Hello, Ada.\n")
  },
}

/** One editor's harness options, scripts and flags. */
export interface Editor {
  readonly name: Client
  readonly options: Partial<HarnessOptions>
  readonly implementer: ClientScript
  readonly corrector: ClientScript
  readonly waive: boolean
}

/** Claude, then Codex, as editor. */
export const editors: ReadonlyArray<Editor> = [
  {
    name: Clients.Claude,
    options: { repository: true },
    implementer: implementerEdit,
    corrector: correctorEdit,
    waive: false,
  },
  {
    name: Clients.Codex,
    options: { repository: true, clients: codexOnlyClients },
    implementer: codexEdit,
    corrector: codexCorrectorEdit,
    waive: true,
  },
]

/**
 * The stored 0.3.5 golden `golden` of `editor`'s brief as this build gives
 * it: with the counted incomplete-work paragraph, and for Claude with
 * dogfood-52's "Denials" text (its rulings 3 and 4); Codex's keeps its
 * bytes.
 */
export const expected035 = (editor: Editor, golden: string) => {
  const text = withIncompleteWork(golden)
  return editor.name === Clients.Claude ? withRunFromRoot(text) : text
}

/**
 * Copies the session's findings draft in the test-commands state directory
 * to an owner's findings file.
 */
export const ownerFindingsIn = (harness: Harness) =>
  Effect.gen(function* () {
    const sessionId = yield* sessionIdOf(harness)
    const path = `${harness.dir}/owner-findings.md`
    writeFileSync(
      path,
      readFileSync(
        `${testStateDir(harness)}/${sessionId}.findings-draft.md`,
        "utf8",
      ),
    )
    return path
  })

/** The brief a launch carried: its argument holding the briefs' headings. */
export const briefOf = (launch: ClientLaunch | undefined) =>
  Option.getOrElse(
    Arr.findFirst(launch?.argv ?? [], (word) =>
      word.includes(searchingHeading),
    ),
    () => "no brief",
  )
