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
  /**
   * The model passed to `-m`: the configured `models.codex`, the verified
   * model when none is configured (dogfood-31 ruling 4).
   */
  readonly model: string
  /**
   * The rendered permission profile's arguments, inserted before the model
   * flags: three `-c` pairs selecting `tl-review`, its filesystem table and
   * its network switch (dogfood-33 ruling 1). Format renders and checks
   * them (`codexReviewPermissions`); Program passes them in.
   */
  readonly permissions: ReadonlyArray<string>
}

const codexPinUnverifiedClass = Schema.TaggedError<CodexPinUnverified>()
/**
 * The configured (Codex pin, model) pair is not the one a profile was
 * verified on nor one the owner accepted (dogfood-29 ruling 3; dogfood-31
 * ruling 2), so the command is refused before anything is staged; the
 * fields name the pins alone, `configured` and the profile's `verified`,
 * and `status` shows both models and the pair's trust.
 */
export class CodexPinUnverified extends codexPinUnverifiedClass(
  "CodexPinUnverified",
  {
    configured: Schema.String,
    verified: Schema.String,
  },
) {}

/** The configured pin and model are the pair the profile was verified on. */
export class PinVerified extends Schema.TaggedClass<PinVerified>()(
  "PinVerified",
  {},
) {}

/**
 * The configured pair is not the verified one, but an `acceptedPins`
 * entry's version equals the pin exactly and its model the configured
 * model, an entry without one standing for the verified model (dogfood-29
 * ruling 3; dogfood-31 ruling 2); `note` is that entry's.
 */
export class PinAccepted extends Schema.TaggedClass<PinAccepted>()(
  "PinAccepted",
  { note: Schema.String },
) {}

/**
 * The configured pair is neither the verified one nor an accepted one, a
 * missing pin included: the command is refused with
 * {@link CodexPinUnverified}.
 */
export class PinUnverified extends Schema.TaggedClass<PinUnverified>()(
  "PinUnverified",
  {},
) {}

/**
 * A Codex (pin, model) pair's trust against one profile's verified pair
 * (dogfood-29 ruling 3): verified, accepted with the entry's note, or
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
 * --version` prints it, the model it was checked with, which the argv runs
 * when `models.codex` is absent, and the reasoning effort the argv pins. A
 * configured pair other than (`codexVersion`, `model`) refuses `review`
 * and the task review ({@link CodexPinUnverified}) unless `acceptedPins`
 * names it ({@link PinAccepted}); `implement` and `correct` do not read it.
 */
export const verifiedReviewProfile = {
  codexVersion: "codex-cli 0.170.0",
  model: "gpt-6.2-sol",
  effort: "medium",
} as const

/**
 * The flag that leaves out the user configuration (dogfood-9 owner ruling
 * 2), so a review never loads the `config.toml` that a Codex editing
 * launch writes into the same home (Codex editing design, D1).
 */
const codexIgnoreUserConfig = "--ignore-user-config"

/**
 * The model every Claude launch runs, editing and review alike (client
 * selection design, "The Claude reviewer"; dogfood-23 owner ruling 8;
 * owner, 2026-12-11, for the editors): Claude Opus 5.5, which slice 0's
 * probe saw the pinned client honor (the init event's `model`). No launch
 * leaves the model to the account's default.
 */
export const claudeModel = "claude-opus-5-5"

/**
 * Claude's editing profile, for the implementer and the corrector:
 * `claude -p <brief> --output-format stream-json --verbose
 * --model claude-opus-5-5 --permission-mode dontAsk --permission-prompts
 * none --settings <settings-file> --setting-sources project,local
 * --strict-mcp-config`.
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
 * `--model` {@link claudeModel} follows `--verbose` (owner, 2026-12-11):
 * without it the client runs the account's default model, which changed
 * under a running session from Claude Opus 5.5 to Claude Fable 5.2 with
 * no one choosing it.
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
  "--model",
  claudeModel,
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
 * Claude's read-only review profile (dogfood-23 owner ruling 8): the
 * editing argv, `--model` {@link claudeModel} included, with
 * `settingsFile` the review settings, which allow no write. As for the
 * editing profile, no bypass flag, no `--resume` and no `--continue`.
 */
export const claudeReviewArgv = (
  input: EditingProfileInput,
): Arr.NonEmptyReadonlyArray<string> => claudeEditingArgv(input)

/**
 * Codex's review profile (dogfood-9 owner ruling 2; dogfood-33 ruling 1):
 * `codex exec -c approval_policy="never" <permissions> -m <model> -c
 * model_reasoning_effort="<effort>" -c cli_auth_credentials_store="file"
 * --ignore-user-config --strict-config --ignore-rules -c
 * skills.bundled.enabled=false --disable plugins --disable apps --disable
 * hooks`, the tool switches the editing argv shares (codex-flags.ts;
 * Codex editing design, "The review profile's gaps"), then `--json
 * --output-last-message <file> -- <brief>`, with the input's model, the
 * configured one (dogfood-31 ruling 4), and the effort of
 * {@link verifiedReviewProfile}. The `permissions` replaced `--sandbox
 * read-only` (dogfood-33): everything readable but the Codex home, only
 * the launch's temporary directory writable, no network (probe P2,
 * research/live/reviewer-tmpdir-probe-2026-12-09.md); with the verified
 * model the argv is otherwise v0.3.1's. Each `-c` value is one argument,
 * quotes included, so Codex parses `"never"`, `"medium"` and `"file"` as TOML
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
  ...codexApprovalFlags,
  ...input.permissions,
  ...codexModelFlags({
    model: input.model,
    effort: verifiedReviewProfile.effort,
  }),
  codexIgnoreUserConfig,
  ...codexIsolationFlags,
  ...codexToolFlags,
  "--json",
  "--output-last-message",
  input.lastMessageFile,
  "--",
  input.brief,
]
