// The size limits (eslint.limits.rules.js), run apart from the main
// configuration by `bun run limits` until the tree passes them.
import { buildLimitsConfig } from "./eslint.limits.rules.js"

export default buildLimitsConfig()
