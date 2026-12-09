// The flag lists Codex's two argvs share (design
// 2026-12-07-codex-editing-design.md, "Argv" and "The review profile's
// gaps"): approval, the model, isolation and the tool switches. Each `-c`
// value is one argument, quotes included, so Codex parses `"never"`,
// `"medium"`, `"file"` and `"disabled"` as TOML strings; no element holds
// shell quotes. The review argv in profiles.ts and the editing argv in
// codex-editing-profile.ts build from these lists, so a switch added for
// one reaches both.

/**
 * The model a Codex launch runs, the configured one (dogfood-31 ruling 4),
 * and its profile's reasoning effort.
 */
export interface CodexModelChoice {
  readonly model: string
  readonly effort: string
}

/**
 * The flags that never ask for approval (dogfood-9 owner ruling 2): under
 * `never` an escalation is refused, not asked.
 */
export const codexApprovalFlags: ReadonlyArray<string> = [
  "-c",
  'approval_policy="never"',
]

/**
 * The flags that leave out exec-policy rules, bundled skills, plugins,
 * apps and hooks (dogfood-9 owner ruling 2), after `--strict-config`,
 * which makes an unknown key in a `-c` override or in `config.toml` an
 * error instead of a silent no-op (design "Argv"; SOURCE
 * `config/src/loader/mod.rs:262-266, 694-709`). It does not catch a `-c`
 * value that fails to parse as TOML, which Codex keeps as a string; every
 * value here is a fixed literal, pinned by the Domain tests.
 */
export const codexIsolationFlags: ReadonlyArray<string> = [
  "--strict-config",
  "--ignore-rules",
  "-c",
  "skills.bundled.enabled=false",
  "--disable",
  "plugins",
  "--disable",
  "apps",
  "--disable",
  "hooks",
]

/**
 * The switches that turn off Codex's tools acting outside the session
 * (design "Tools the argv turns off, and two that stay"; probe E1):
 * multi-agent, goals, memories and image generation as features;
 * `agents.enabled=false`, which removes the `collaboration.*` tools that
 * the model's own multi-agent version keeps despite `--disable
 * multi_agent`; web search; and the user-input tool.
 * `send_message_to_user_async` and `clock.sleep` stay (owner, D14).
 */
export const codexToolFlags: ReadonlyArray<string> = [
  "--disable",
  "multi_agent",
  "--disable",
  "goals",
  "--disable",
  "memories",
  "--disable",
  "image_generation",
  "-c",
  "agents.enabled=false",
  "-c",
  'web_search="disabled"',
  "-c",
  "tools.experimental_request_user_input.enabled=false",
]

/**
 * The flags that name the model, its reasoning effort and file storage of
 * the login, for `choice`: `-m <model> -c
 * model_reasoning_effort="<effort>"`, the model one argument.
 */
export const codexModelFlags = (
  choice: CodexModelChoice,
): ReadonlyArray<string> => [
  "-m",
  choice.model,
  "-c",
  `model_reasoning_effort="${choice.effort}"`,
  "-c",
  'cli_auth_credentials_store="file"',
]
