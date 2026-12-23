import { readFileSync, realpathSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { ESLint } from "eslint"
import tseslint from "typescript-eslint"
import { admitInput, failedInventory } from "./recursion.adapter.js"
import { digest } from "./bundle.verify.js"
import { ruleId } from "./recursion.model.js"
import { readSourceIdentity, recursionRule } from "./recursion.rule.js"
import { ruleOptions } from "./recursion.validation.js"
import { enumerate, relativeFile } from "./recursion.audit-files.js"

import { compareResults, finding } from "./recursion.audit-compare.js"
import {
  authorize, matchMirror, reconcileExternal, reconcileScope,
} from "./recursion.authority.js"

const effectiveRule = (config, inputs) => {
  const setting = config?.rules?.[ruleId]
  if (!Array.isArray(setting) || setting[0] !== 2 || setting.length !== 2) {
    throw new Error("recursion-rule-severity")
  }
  if (config.linterOptions?.noInlineConfig !== true) {
    throw new Error("inline-config-enabled")
  }
  const options = ruleOptions(setting[1])
  if (options.projectRoot !== inputs.root ||
      options.sourceRoot !== inputs.sourceRoot) {
    throw new Error("recursion-option-mismatch")
  }
  if (config.plugins?.rigor?.rules?.["no-unbounded-recursion"] !==
      recursionRule) {
    throw new Error("recursion-rule-identity")
  }
  return options
}

const typedLanguage = (config, inputs) => {
  if (config.processor) throw new Error("scoped-processor")
  const language = config.languageOptions
  if (language?.parser !== tseslint.parser) throw new Error("untyped-parser")
  if (!language.parserOptions) throw new Error("missing-parser-options")
  if (!language.parserOptions.project &&
      !language.parserOptions.projectService) {
    throw new Error("missing-type-services")
  }
  if (language.parserOptions.programs ||
      typeof language.parserOptions.tsconfigRootDir !== "string" ||
      realpathSync(language.parserOptions.tsconfigRootDir) !== inputs.root) {
    throw new Error("parser-project-root-mismatch")
  }
  return language
}

const effectiveConfig = async (eslint, inputs, file) => {
  if (await eslint.isPathIgnored(file)) throw new Error("ignored-scoped-file")
  const config = await eslint.calculateConfigForFile(file)
  const options = effectiveRule(config, inputs)
  const language = typedLanguage(config, inputs)
  return { config, language, options }
}

// These parser options contain paths or path patterns. Preserve relative
// patterns and normalize absolute spellings against the validated root.
const relativeOption = (root, value) =>
  typeof value === "string" && isAbsolute(value)
    ? relativeFile(root, value) || "." : value

const pathOption = (root, value) => Array.isArray(value)
  ? value.map(path => relativeOption(root, path)) : relativeOption(root, value)

const parserIdentity = (root, options) => {
  const normalized = { ...options, tsconfigRootDir: "." }
  for (const key of ["project", "projectFolderIgnoreList", "filePath"]) {
    if (key in options) normalized[key] = pathOption(root, options[key])
  }
  if (options.projectService && typeof options.projectService === "object") {
    const service = { ...options.projectService }
    for (const key of ["defaultProject", "allowDefaultProject"]) {
      if (key in service) service[key] = pathOption(root, service[key])
    }
    normalized.projectService = service
  }
  return normalized
}

const configIdentity = (root, effective, file, path) => {
  const { config, language, options } = effective
  const parserOptions = parserIdentity(root, language.parserOptions)
  const rules = { ...config.rules,
    [ruleId]: [2, { ...options, projectRoot: "." }] }
  return {
    file, config: relativeFile(root, path),
    sha256: digest(readFileSync(path)), sourceRoot: options.sourceRoot,
    effectiveSha256: digest(JSON.stringify({
      rules, linterOptions: config.linterOptions,
      languageOptions: { parserOptions,
        sourceType: language.sourceType, ecmaVersion: language.ecmaVersion },
    })),
    rule: config.rules[ruleId][0], noInlineConfig: true,
    parser: language.parser.meta, parserOptions,
  }
}

const toolFailure = (inputs, report, file, category, error) => {
  const message = String(error?.message ?? error)
  report.toolDetails.push({ file, category, message })
  report.findings.push(finding(file, category,
    message.replaceAll(inputs.root, ".")))
}

const inspect = async (eslint, inputs, file, report, analyzed) => {
  const absolute = join(inputs.root, file)
  let effective
  try {
    effective = await effectiveConfig(eslint, inputs, file)
    const path = await eslint.findConfigFile(absolute)
    if (!path) throw new Error("missing-config-file")
    report.configurations.push(configIdentity(
      inputs.root, effective, file, path))
  } catch (error) {
    toolFailure(inputs, report, file, "effective-config", error)
    return
  }
  const mirrorMatches = matchMirror(inputs, report, file, effective.options)
  const manifest = mirrorMatches ? undefined : inputs.records
  const result = parseFile(effective, absolute, file, report, manifest)
  report.files.push(result.inventory)
  if (result.analyzed) analyzed.add(file)
  if (result.external) {
    reconcileExternal(report, result.inventory, result.external.inventory)
  }
  authorize(inputs, report, result.accepted, mirrorMatches)
}

const failedParse = (file, category, reason) => ({
  inventory: failedInventory(file, category, reason),
  accepted: [], analyzed: false,
})

const parseForAnalysis = (language, text, absolute) => {
  // Explicit environment overrides take precedence over parser options.
  const previous = process.env.TSESTREE_SINGLE_RUN
  process.env.TSESTREE_SINGLE_RUN = "false"
  try {
    return language.parser.parseForESLint(text, {
      ...language.parserOptions, filePath: absolute,
      disallowAutomaticSingleRunInference: true,
      sourceType: language.sourceType, ecmaVersion: language.ecmaVersion,
      loc: true, range: true, tokens: true, comment: true,
    })
  } finally {
    if (previous === undefined) delete process.env.TSESTREE_SINGLE_RUN
    else process.env.TSESTREE_SINGLE_RUN = previous
  }
}

const parseFile = (effective, absolute, file, report, manifest) => {
  const { language, options } = effective
  let source
  try {
    source = readSourceIdentity(absolute)
  } catch (error) {
    return failedParse(file, "invalid-source", String(error.message))
  }
  const { text, sha256 } = source
  report.sources.push({ file, sha256 })
  try {
    const result = parseForAnalysis(language, text, absolute)
    return admitInput(result.services?.program, absolute, file, text,
      options.boundedRecursions, sha256, manifest)
  } catch (error) {
    report.toolDetails.push({ file, category: "parser-analysis",
      message: String(error.message) })
    return failedParse(file, "parse-or-analysis-failure",
      "parser or analyzer refused source")
  }
}

const requirements = (inputs, report) => {
  if (report.scanned.length < inputs.minFiles) {
    report.findings.push(finding("", "scan-floor", "too few scoped files"))
  }
  const scanned = new Set(report.scanned)
  for (const name of inputs.expected) {
    if (!scanned.has(name)) {
      report.findings.push(finding(name, "expected-file", "missing named file"))
    }
  }
}

const sortFindings = (left, right) => {
  const a = JSON.stringify(left)
  const b = JSON.stringify(right)
  return a < b ? -1 : Number(a > b)
}

export const audit = async (inputs, report) => {
  const analyzed = new Set()
  try {
    Object.assign(report, enumerate(inputs.root, inputs.sourceRoot))
  } catch (error) {
    report.findings.push(finding(error.file ?? inputs.sourceRoot,
      "source-inventory", String(error.message)))
    reconcileScope(inputs, report, analyzed)
    return 1
  }
  requirements(inputs, report)
  const eslint = new ESLint({
    cwd: inputs.root, cache: false, globInputPaths: false,
  })
  for (const file of report.scanned) {
    await inspect(eslint, inputs, file, report, analyzed)
  }
  reconcileScope(inputs, report, analyzed)
  if (report.findings.some(entry => entry.category === "effective-config")) {
    report.findings.sort(sortFindings)
    return 2
  }
  if (report.scanned.length) {
    try {
      const results = await eslint.lintFiles(report.scanned)
      compareResults(inputs, report, results)
    } catch (error) {
      toolFailure(inputs, report, "", "eslint-failure", error)
      return 2
    }
  }
  report.lintReports.sort((left, right) =>
    left.file < right.file ? -1 : Number(left.file > right.file))
  report.findings.sort(sortFindings)
  return Number(report.findings.length > 0 ||
    report.files.some(file => file.diagnostics.length > 0))
}
