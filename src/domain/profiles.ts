// The three fixed permission profiles (plan "Profiles, environment and
// briefs"; decision P4; design "Permission profiles"): the argv tarlatan
// gives Claude to implement or correct, Codex to review, and, since
// dogfood-23, Claude to review (`claudeReviewArgv`). Each is data built
// from a brief and the one file it needs, executable first. No bypass flag
// appears in any (AGENTS.md), and none resumes or continues a session:
// every step starts in a fresh context.
import { type Array as Arr, Schema } from "effect"
import { Clients } from "./clients.ts"
import {
  codexApprovalFlags,
  codexIsolationFlags,
  codexModelFlags,
  codexToolFlags,
} from "./codex-flags.ts"

/** What the editing profile is built from. */
export interface EditingProfileInput {
  /** The prompt Claude receives. */
  readonly brief: string
  /**
   * The settings file holding the allow and deny lists and the sandbox
   * settings.
   */
  readonly settingsFile: string
}

/** What the review profile is built from. */
export interface ReviewProfileInput {
  /** The prompt Codex receives. */
  readonly brief: string
  /** Where Codex writes its final message, the reviewer's handoff. */
  readonly lastMessageFile: string
}

const codexPinUnverifiedClass = Schema.TaggedError<CodexPinUnverified>()
/**
 * The configured Codex pin, `configured`, is not the version a profile was
 * verified on, `verified` (dogfood-9 owner ruling 1), nor one the owner
 * accepted (dogfood-29 ruling 3), so the command is refused before
 * anything is staged; `status` shows the pin's trust.
 */
export class CodexPinUnverified extends codexPinUnverifiedClass(
  "CodexPinUnverified",
  {
    configured: Schema.String,
    verified: Schema.String,
  },
) {}

/** The configured Codex pin is the version the profile was verified on. */
export class PinVerified extends Schema.TaggedClass<PinVerified>()(
  "PinVerified",
  {},
) {}

/**
 * The configured Codex pin is not the verified version but equals an
 * `acceptedPins` entry's version exactly (dogfood-29 rulings 1 and 3);
 * `note` is that entry's, the owner's reason for accepting it.
 */
export class PinAccepted extends Schema.TaggedClass<PinAccepted>()(
  "PinAccepted",
  { note: Schema.String },
) {}

/**
 * The configured Codex pin is neither the verified version nor an
 * accepted one, a missing pin included: the command is refused with
 * {@link CodexPinUnverified}.
 */
export class PinUnverified extends Schema.TaggedClass<PinUnverified>()(
  "PinUnverified",
  {},
) {}

/**
 * A Codex pin's trust against one profile's verified version (dogfood-29
 * ruling 3): verified, accepted by the owner with the entry's note, or
 * neither. Encoded as `{"_tag":"PinVerified"}`,
 * `{"_tag":"PinAccepted","note":"<note>"}` or `{"_tag":"PinUnverified"}`.
 */
export const PinTrust = Schema.Union([PinVerified, PinAccepted, PinUnverified])
/** A Codex pin's trust; see {@link PinTrust}. */
export type PinTrust = typeof PinTrust.Type

/**
 * The review profile as the coordinator verified it (dogfood-9 owner
 * ruling 1; research/live/codex-discovery-2026-11-29.md): the Codex
 * version it was checked on, `codex-cli 0.170.0`, exactly as `codex
 * --version` prints it, and the model and reasoning effort the argv pins.
 * A configured Codex pin other than `codexVersion` refuses `review` and
 * the task review ({@link CodexPinUnverified}) unless the configuration's
 * `acceptedPins` names it ({@link PinAccepted}, dogfood-29 ruling 3);
 * `implement` and `correct` do not read it.
 */
export const verifiedReviewProfile = {
  codexVersion: "codex-cli 0.170.0",
  model: "gpt-6.2-sol",
  effort: "medium",
} as const

/**
 * The flag that makes Codex's sandbox read-only (dogfood-9 owner ruling
 * 2).
 */
const codexReadOnlyFlags = ["--sandbox", "read-only"]

/**
 * The flag that leaves out the user configuration (dogfood-9 owner ruling
 * 2), so a review never loads the `config.toml` that a Codex editing
 * launch writes into the same home (Codex editing design, D1).
 */
const codexIgnoreUserConfig = "--ignore-user-config"

/**
 * Claude's editing profile, for the implementer and the corrector:
 * `claude -p <brief> --output-format stream-json --verbose
 * --permission-mode dontAsk --permission-prompts none --settings
 * <settings-file> --setting-sources project,local --strict-mcp-config`.
 * Anything that would prompt is denied (`dontAsk`, and
 * `--permission-prompts none`, so no one is asked); the allow and deny
 * lists and the sandbox come from the settings file. No bypass flag, no
 * `--resume`, no `--continue`.
 *
 * The owner's ruling of 2026-11-20 (L03) settles what else loads.
 * `--setting-sources project,local` leaves out the user's settings,
 * hooks, `~/.claude/CLAUDE.md` and skills; the `--settings` file and managed
 * policy load whatever the flag says. `--strict-mcp-config` with no
 * `--mcp-config` starts no MCP server: none from a project `.mcp.json`, none at
 * user scope and no claude.ai connector. The target repository's project and
 * local settings still load.
 *
 * The exact flags are confirmed only by the L3 subset run
 * (research/live/l3-subset/plan.md), which has not run. A brief that
 * starts with `-` would be read as an option.
 */
export const claudeEditingArgv = (
  input: EditingProfileInput,
): Arr.NonEmptyReadonlyArray<string> => [
  Clients.Claude,
  "-p",
  input.brief,
  "--output-format",
  "stream-json",
  "--verbose",
  "--permission-mode",
  "dontAsk",
  "--permission-prompts",
  "none",
  "--settings",
  input.settingsFile,
  "--setting-sources",
  "project,local",
  "--strict-mcp-config",
]

/**
 * The model the Claude reviewer runs (client selection design, "The Claude
 * reviewer"; dogfood-23 owner ruling 8): Claude Opus 5.5, which slice 0's
 * probe saw the pinned client honor (the init event's `model`).
 */
export const claudeReviewModel = "claude-opus-5-5"

/**
 * Claude's read-only review profile (dogfood-23 owner ruling 8): the
 * editing argv with `--model` {@link claudeReviewModel} after `--verbose`,
 * and `settingsFile` the review settings, which allow no write. As for the
 * editing profile, no bypass flag, no `--resume` and no `--continue`.
 */
export const claudeReviewArgv = (
  input: EditingProfileInput,
): Arr.NonEmptyReadonlyArray<string> => [
  Clients.Claude,
  "-p",
  input.brief,
  "--output-format",
  "stream-json",
  "--verbose",
  "--model",
  claudeReviewModel,
  "--permission-mode",
  "dontAsk",
  "--permission-prompts",
  "none",
  "--settings",
  input.settingsFile,
  "--setting-sources",
  "project,local",
  "--strict-mcp-config",
]

/**
 * Codex's read-only review profile (dogfood-9 owner ruling 2): `codex
 * exec --sandbox read-only -c approval_policy="never" -m <model> -c
 * model_reasoning_effort="<effort>" -c cli_auth_credentials_store="file"
 * --ignore-user-config --strict-config --ignore-rules -c
 * skills.bundled.enabled=false --disable plugins --disable apps --disable
 * hooks`, the tool switches the editing argv shares (codex-flags.ts;
 * Codex editing design, "The review profile's gaps"), then `--json
 * --output-last-message <file> -- <brief>`, with the model and effort of
 * {@link verifiedReviewProfile}. Each `-c` value is one argument, quotes
 * included, so Codex parses `"never"`, `"medium"` and `"file"` as TOML
 * strings; no element holds shell quotes. File storage of the login lets
 * tarlatan see whether the reviewer's own login exists. The user
 * configuration, exec-policy rules, bundled skills, plugins, apps and
 * hooks are left out; with the home tarlatan provisions, no MCP server
 * and no user skill loads. No bypass flag and no `resume`.
 *
 * The `--` ends the options, so a brief that starts with `-` is still
 * the prompt. The coordinator's probe of 2026-11-29 confirmed that Codex
 * 0.170.0 accepts the argv without `--strict-config` and the tool
 * switches and honors the `--`; probe E1 ran those additions in the
 * editing argv only, so the review argv as a whole needs one exec run
 * before it ships (design "The review profile's gaps").
 */
export const codexReviewArgv = (
  input: ReviewProfileInput,
): Arr.NonEmptyReadonlyArray<string> => [
  Clients.Codex,
  "exec",
  ...codexReadOnlyFlags,
  ...codexApprovalFlags,
  ...codexModelFlags(verifiedReviewProfile),
  codexIgnoreUserConfig,
  ...codexIsolationFlags,
  ...codexToolFlags,
  "--json",
  "--output-last-message",
  input.lastMessageFile,
  "--",
  input.brief,
]
