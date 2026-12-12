// What v0.2.1 gave the editing client, written out by hand rather than
// rendered by today's production code (dogfood-11 C10; correction 2,
// finding F6): the settings file's bytes for one recorded git identity,
// the editing argv around a brief, the implementer's brief for the
// harness's task, and the client's environment for the harness's parent
// environment. A launch with no test commands must equal these, so a
// change made to a renderer and to its caller's expectation together
// still fails here. Since dogfood-23 the settings also deny the outward
// tools, by the owner's ruling of 2026-12-06 (owner ruling 9); since
// dogfood-25 they allow `rg` and the brief holds "Searching" before
// "Denials" (owner ruling 10); since 0.3.8 the argv names the model
// (`v021EditingArgvWithModel`, owner 2026-12-11); nothing else of
// v0.2.1's bytes changed.
import { Formatter } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { outwardToolNames } from "../format/claude-outward-fixtures.ts"

/** The recorded git identity a settings file is bound to. */
export interface BoundIdentity {
  readonly path: string
  readonly gitDir: string
  readonly commonDir: string
}

/**
 * v0.2.1's editing settings file for `identity` with no check commands, byte
 * for byte.
 */
export const v021Settings = (identity: BoundIdentity): string =>
  `${Formatter.formatJson(v021Profile(identity), { space: 2 })}\n`

/**
 * v0.2.1's editing argv for `brief` and the settings file `settingsFile`,
 * executable first.
 */
export const v021EditingArgv = (
  brief: string,
  settingsFile: string,
): ReadonlyArray<string> => [
  Clients.Claude,
  "-p",
  brief,
  "--output-format",
  "stream-json",
  "--verbose",
  "--permission-mode",
  "dontAsk",
  "--permission-prompts",
  "none",
  "--settings",
  settingsFile,
  "--setting-sources",
  "project,local",
  "--strict-mcp-config",
]

/**
 * {@link v021EditingArgv} with the one change 0.3.8 made (owner,
 * 2026-12-11): `--model claude-opus-5-5` after `--verbose`, so the editors
 * never run the account's default model. Every other element is v0.2.1's.
 */
export const v021EditingArgvWithModel = (
  brief: string,
  settingsFile: string,
): ReadonlyArray<string> => {
  const argv = v021EditingArgv(brief, settingsFile)
  const verbose = argv.indexOf("--verbose") + 1
  return [
    ...argv.slice(0, verbose),
    "--model",
    "claude-opus-5-5",
    ...argv.slice(verbose),
  ]
}

/**
 * v0.2.1's implementer brief for the task `Add a greeting.` with no ruling
 * and no check command, with the "Progress" section dogfood-26 puts before
 * the task (its ruling 10), followed by the "Searching" section dogfood-25
 * adds (its ruling 10) and the "Denials" section dogfood-18 adds to every
 * implement brief (its ruling 6); the settings, argv and
 * environment stay v0.2.1's.
 */
export const v021ImplementBrief =
  "You are the implementer for one task in this repository.\n" +
  `You work in a fresh session: you have no transcript of any earlier
session, and everything you need is in this brief.

## Progress

Post a checklist as your first message: one line per item of the
task's Steps and of its Tests table, in their order, each in the form
\`- [ ] <n>. <item>\`, numbered from 1. At each milestone, post the
whole checklist again with every finished item ticked, as
\`- [x] <n>. <item>\`, so the owner can follow your progress.

## Task

Add a greeting.

## Owner rulings

None.

## What to do

Carry out the task in the working directory. Do not commit. End your
reply with a short handoff: what you changed, what you left undone, and
what the reviewer should check.

## Searching

To find code, search the working directory with \`rg\` through Bash, for
example \`rg -n 'name' src\`, rather than opening files one at a time to
look for it. Open a file with the Read tool once you know where to look.

## Denials

Bash runs only the commands named above. Read and edit files inside
the working directory with the Read, Edit and Write tools: when Bash
refuses such a read or edit, use those tools instead. When the effect
itself is refused (a path outside the working directory, a protected
path, the purpose of a refused command such as \`git commit\`), quote
the denial in your handoff and stop. A warning that a tool could not
write a temporary or cache file, when the command still ran and
printed its result, is not a denial: note it and continue. Do not
delete files: list each file to delete in your handoff, and the
coordinator deletes it.
`

/**
 * v0.2.1's client environment for the harness's parent environment,
 * `PATH=/usr/bin` and `HOME=/home/owner`.
 */
export const v021ClientEnvironment = { PATH: "/usr/bin", HOME: "/home/owner" }

/**
 * v0.2.1's editing profile for `identity` with no check commands, as an object.
 */
const v021Profile = ({ path, gitDir, commonDir }: BoundIdentity) => ({
  permissions: {
    defaultMode: "dontAsk",
    disableBypassPermissionsMode: "disable",
    allow: [
      `Read(/${path}/**)`,
      `Edit(/${path}/**)`,
      "Bash(git status)",
      "Bash(git status *)",
      "Bash(git diff)",
      "Bash(git diff *)",
      "Bash(rg)",
      "Bash(rg *)",
    ],
    deny: [
      `Edit(/${path}/.git)`,
      `Edit(/${path}/**/CLAUDE.md)`,
      `Edit(/${path}/**/CLAUDE.local.md)`,
      `Edit(/${path}/**/AGENTS.md)`,
      `Edit(/${path}/**/.claude/**)`,
      `Edit(/${path}/**/.codex/**)`,
      `Edit(/${path}/**/.agents/**)`,
      `Edit(/${path}/**/.mcp.json)`,
      `Edit(/${path}/**/.gitattributes)`,
      `Edit(/${path}/**/.gitmodules)`,
      "Bash(git commit)",
      "Bash(git commit *)",
      "Bash(git push)",
      "Bash(git push *)",
      "Bash(git config)",
      "Bash(git config *)",
      "Bash(curl)",
      "Bash(curl *)",
      "WebFetch",
      "WebSearch",
      ...outwardToolNames,
    ],
  },
  sandbox: {
    enabled: true,
    failIfUnavailable: true,
    allowUnsandboxedCommands: false,
    autoAllowBashIfSandboxed: false,
    filesystem: {
      denyWrite: [
        `${path}/.git`,
        `${path}/CLAUDE.md`,
        `${path}/CLAUDE.local.md`,
        `${path}/AGENTS.md`,
        `${path}/.claude`,
        `${path}/.codex`,
        `${path}/.agents`,
        `${path}/.mcp.json`,
        `${path}/.gitattributes`,
        `${path}/.gitmodules`,
        commonDir,
        gitDir,
      ],
    },
    network: { allowedDomains: [] },
  },
  autoMemoryEnabled: false,
  disableClaudeAiConnectors: true,
})
