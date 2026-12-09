// Test helper (dogfood-33 ruling 1): the Codex review argv written out
// element by element, independently of the production builder, with the
// three profile arguments immediately before the model flags and no
// `--sandbox`.
import { Clients } from "../../src/domain/clients.ts"

/** The review argv for the Codex home, the temporary directory and files. */
export const expectedArgv = (input: {
  readonly codexHome: string
  readonly tmp: string
  readonly lastMessage: string
  readonly brief: string
}) => [
  Clients.Codex,
  "exec",
  "-c",
  'approval_policy="never"',
  "-c",
  'default_permissions="tl-review"',
  "-c",
  "permissions.tl-review.filesystem=" +
    `{":root"="read","${input.codexHome}"="deny","${input.tmp}"="write"}`,
  "-c",
  "permissions.tl-review.network.enabled=false",
  "-m",
  "gpt-6.2-sol",
  "-c",
  'model_reasoning_effort="medium"',
  "-c",
  'cli_auth_credentials_store="file"',
  "--ignore-user-config",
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
  "--json",
  "--output-last-message",
  input.lastMessage,
  "--",
  input.brief,
]
