// Files a test imports as text through `import.meta.glob` with
// `query: "?raw"`: each module's default export is the file's text. The
// tests read it through the module's `default` property rather than Vite's
// `import` option, whose value would be the bare word "default", a closed
// vocabulary name since dogfood-24 (`PolicySources`, owner ruling 2).

/** A module imported raw: its text is its default export. */
export interface RawModule {
  readonly default: string
}

/** Each raw module's text, by the path the glob gave it. */
export const rawTexts = (
  modules: Readonly<Record<string, RawModule>>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(modules).map(([path, module]) => [path, module.default]),
  )
