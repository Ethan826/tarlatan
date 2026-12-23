/// <reference types="vite/types/importMeta.d.ts" />

declare module "*.svg?raw" {
  const text: string
  export default text
}

// eslint.rules.js is plain JavaScript; tests read the layer table.
declare module "*/eslint.rules.js" {
  export const layers: ReadonlyArray<string>
  export const mayImport: Readonly<Record<string, ReadonlyArray<string>>>
}

// The identity parity test reads the vendored configuration.
declare module "../../.claude/skills/effect-v4/lint/eslint.*" {
  export const buildConfig: (options: {
    tsconfigRootDir: string
    layers: Readonly<Record<string, ReadonlyArray<string>>>
    coreLayers: ReadonlyArray<string>
    aliases: Readonly<Record<string, ReadonlyArray<string>>>
  }) => ReadonlyArray<import("eslint").Linter.Config>
}

declare module "*/eslint.rules.identities.js" {
  interface Identity {
    readonly selector: string
    readonly message: string
  }
  export const emptyArrayIdentity: Identity
  export const stringAndSeedIdentities: ReadonlyArray<Identity>
}

declare module "*/bundle.verify.js" {
  export const verifyBundle: (directory: string) => unknown
}
