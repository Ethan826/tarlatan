// Fixtures of the `.agents` end-of-step tests (dogfood-30 rulings 2 and
// 3): the worktree each case prepares before the session opens, the edit
// its attempt makes, and the changed leaves it must name; and the two
// editors, Claude and Codex, each with its policy, its client script and
// its context. Tarlatan's own `.agents/skills` is a link to
// `../.claude/skills`, which the link cases copy.
import {
  existsSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import type { SourcedPolicy } from "../../src/domain/policy-sources.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { codexOnlyClients, withScratch } from "./codex-editing-fixtures.ts"
import { plainCodexClients } from "./session-harness-git.ts"
import type { Harness } from "./session-harness-types.ts"

/** Writes `text` at the relative `file` under `root`, making its parents. */
export const written = (root: string, file: string, text: string) => {
  const parts = file.split("/").slice(0, -1)
  parts.reduce((above, part) => {
    const directory = `${above}/${part}`
    if (!existsSync(directory)) mkdirSync(directory)
    return directory
  }, root)
  writeFileSync(`${root}/${file}`, text)
}

/** The text of every skill file here, so the two link targets match. */
const skillText = "A vendored skill.\n"

/**
 * Tarlatan's layout: `.agents/skills` links to `../.claude/skills`, an
 * `alt/skills` holds the same contents, and `.agents/README.md` is a file.
 */
const withSkillsLink = (root: string) => {
  written(root, ".claude/skills/s/SKILL.md", skillText)
  written(root, "alt/skills/s/SKILL.md", skillText)
  written(root, ".agents/README.md", "Agents.\n")
  symlinkSync("../.claude/skills", `${root}/.agents/skills`)
}

/** A top-level `.agents` that is itself a link to `tooling/agents`. */
const withAgentsLink = (root: string) => {
  written(root, "tooling/agents/skills/s/SKILL.md", skillText)
  symlinkSync("tooling/agents", `${root}/.agents`)
}

/** Nothing to prepare. */
const nothing = () => undefined

/**
 * One case: what is in the worktree before the session opens, what the
 * judged attempt does, and the changed leaves its outcome names; none
 * means the attempt stays `Success`.
 */
export interface AgentsCase {
  readonly name: string
  readonly prepare: (root: string) => void
  readonly edit: (root: string) => void
  readonly paths: ReadonlyArray<string>
}

/**
 * The `.agents` cases the end-of-step check is run on: an added skill, a
 * changed file, a deletion, a retargeted or replaced link, a replaced
 * top-level link and a changed ignored file, each naming its changed
 * leaves; and the two unchanged links, which name none.
 */
export const agentsCases: ReadonlyArray<AgentsCase> = [
  {
    name: "adding .agents/skills/x/SKILL.md",
    prepare: nothing,
    edit: (root) => {
      written(root, ".agents/skills/x/SKILL.md", skillText)
    },
    paths: [".agents/skills/x/SKILL.md"],
  },
  {
    name: "changing a file under .agents",
    prepare: withSkillsLink,
    edit: (root) => {
      written(root, ".agents/README.md", "Changed.\n")
    },
    paths: [".agents/README.md"],
  },
  {
    name: "deleting .agents",
    prepare: withSkillsLink,
    edit: (root) => {
      rmSync(`${root}/.agents`, { recursive: true, force: false })
    },
    paths: [".agents/README.md", ".agents/skills"],
  },
  {
    name: "retargeting the skills link to identical contents",
    prepare: withSkillsLink,
    edit: (root) => {
      unlinkSync(`${root}/.agents/skills`)
      symlinkSync("../alt/skills", `${root}/.agents/skills`)
    },
    paths: [".agents/skills"],
  },
  {
    name: "replacing the skills link with a file",
    prepare: withSkillsLink,
    edit: (root) => {
      unlinkSync(`${root}/.agents/skills`)
      writeFileSync(`${root}/.agents/skills`, skillText)
    },
    paths: [".agents/skills"],
  },
  {
    name: "replacing a top-level .agents link",
    prepare: withAgentsLink,
    edit: (root) => {
      unlinkSync(`${root}/.agents`)
      written(root, ".agents/skills/s/SKILL.md", skillText)
    },
    paths: [".agents", ".agents/skills/s/SKILL.md"],
  },
  {
    name: "changing an ignored file under .agents",
    prepare: (root) => {
      written(root, ".gitignore", ".agents/local.txt\n")
      written(root, ".agents/local.txt", "Before.\n")
    },
    edit: (root) => {
      written(root, ".agents/local.txt", "After.\n")
    },
    paths: [".agents/local.txt"],
  },
  {
    name: "leaving the skills link as it was",
    prepare: withSkillsLink,
    edit: (root) => {
      written(root, "src/ok.ts", "export {}\n")
    },
    paths: [],
  },
  {
    name: "leaving a top-level .agents link as it was",
    prepare: withAgentsLink,
    edit: (root) => {
      written(root, "src/ok.ts", "export {}\n")
    },
    paths: [],
  },
]

/** An editing client: its policy, its scripts, its waiver and context. */
export interface AgentsEditor {
  readonly name: string
  readonly clients: SourcedPolicy
  readonly script: (edit: (root: string) => void) => ClientScript
  readonly waive: boolean
  readonly contextOf: (harness: Harness) => SessionContext
}

/** Claude implements and corrects, Codex reviews (the harness default). */
const claudeEditor: AgentsEditor = {
  name: "Claude",
  clients: plainCodexClients,
  script: (edit) => ({
    ...claudeSuccess,
    alongside: (launch) => {
      edit(launch.cwd)
    },
  }),
  waive: false,
  contextOf: (harness) => harness.context,
}

/** Codex implements, corrects and reviews; each Codex launch is waived. */
const codexEditor: AgentsEditor = {
  name: "Codex",
  clients: codexOnlyClients,
  script: (edit) => ({
    ...codexReview("Done."),
    alongside: (launch) => {
      edit(launch.cwd)
    },
  }),
  waive: true,
  contextOf: withScratch,
}

/**
 * The editing clients each case runs under, Claude and then Codex, so
 * every case is checked for both editors.
 */
export const agentsEditors: ReadonlyArray<AgentsEditor> = [
  claudeEditor,
  codexEditor,
]

/** The plain edit of an attempt before the judged one. */
export const greeting = (root: string) => {
  written(root, "greeting.txt", "Hello, world.\n")
}
