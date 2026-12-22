/** Types for `licences.mjs`, which is plain JS so the Vite config and the test runner both import it. */

/** An npm package in the bundle, with what its licence says. */
export interface BundledPackage {
  /** Its name, with its scope. */
  name: string;
  /** Its version. */
  version: string;
  /** Its `license` field, an SPDX expression. */
  license: string;
  /** Its licence file's full text. */
  licenseText: string;
}

/** The licences a bundled package may carry, by SPDX id. */
export declare const ALLOWED_LICENCES: string[];

/** The npm package a bundled module belongs to, or null outside `node_modules`. */
export declare function packageOf(moduleId: string): { name: string; root: string } | null;

/** Everything wrong with the bundle's packages, one message each. */
export declare function licenceProblems(packages: BundledPackage[], notices: string): string[];

/** The `/*!` comment that heads a chunk with its packages' notices. */
export declare function noticeBanner(packages: BundledPackage[]): string;

/** An npm package as a CycloneDX component, for the release's SBOM. */
export interface SbomComponent {
  /** Always a library. */
  type: 'library';
  /** Its id within the SBOM, which is its package URL. */
  'bom-ref': string;
  /** Its name, with its scope. */
  name: string;
  /** Its version. */
  version: string;
  /** Its npm package URL, with a scope's `@` encoded. */
  purl: string;
  /** Its `license` field as one SPDX expression. */
  licenses: Array<{ expression: string }>;
}

/** The bundle's npm packages as CycloneDX components, sorted by name. */
export declare function sbomComponents(packages: BundledPackage[]): SbomComponent[];
