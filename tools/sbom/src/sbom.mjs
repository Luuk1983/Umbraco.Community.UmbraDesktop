/**
 * Writes a CycloneDX SBOM for every package a release ships: what each one brings with it, at the
 * versions it was built and tested against.
 *
 * Run by `.github/actions/build-packages` after the pack, so every pull request makes the same files a
 * release does and a broken step is found there rather than on a tag:
 *
 *   node tools/sbom/src/sbom.mjs <pack output folder>
 *
 * It writes `<id>.<version>.cdx.json` per package into `<pack output folder>/sbom`. Three things make
 * an SBOM from CycloneDX's .NET tool say what actually ships, and each is a function below:
 *
 * - The build-only package references (`PrivateAssets="all"`: MinVer, SourceLink, EF Core's design
 *   tools) never reach a consumer, and the tool lists them as required anyway, so they are excluded,
 *   read from each project rather than listed here.
 * - The sibling packages an add-on references as projects come out at 1.0.0, because MinVer only
 *   versions a project when it builds. Every package ships off one tag at one version, so they get
 *   the release's.
 * - NuGet's dependency list says nothing about the JavaScript inside a package. A package whose build
 *   bundles npm code writes `obj/npm-bundled-components.json` (the Media add-on's licence check does),
 *   and those packages are added as direct dependencies.
 *
 * Dependency-free on purpose, like `tools/umbracoffee-feed`: it needs Node, the .NET SDK and the
 * CycloneDX tool, which the workflow installs at a pinned version, and nothing from npm.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Every package this repository ships starts with this, and nothing else it depends on does. */
const OWN_PREFIX = 'Umbraco.Community.UmbraDesktop';

/**
 * The package id and version in a package's file name, `<id>.<version>.nupkg`.
 *
 * The version starts at the first dot-separated part that is a number, which no part of a package id
 * here is. Symbol packages (`.snupkg`) and anything else are not packages to describe.
 * @param {string} file A file name or path.
 * @returns {{ id: string; version: string } | null} The package, or null for any other file.
 */
export function packageOfNupkg(file) {
  const name = basename(file);
  if (!name.endsWith('.nupkg')) return null;
  const match = /^(.+?)\.(\d+\.\d+\.\d+(?:[-+].*)?)\.nupkg$/.exec(name);
  return match ? { id: match[1], version: match[2] } : null;
}

/**
 * The package references a project uses only to build: the ones with `PrivateAssets="all"`, which
 * NuGet leaves out of the packed dependencies, so a consumer never gets them.
 * @param {{ Items: { PackageReference?: Array<{ Identity: string; PrivateAssets?: string }> } }} msbuild
 *   What `dotnet msbuild -getItem:PackageReference` prints.
 * @returns {string[]} Their package ids.
 */
export function buildOnlyReferences(msbuild) {
  return (msbuild.Items.PackageReference ?? [])
    .filter((reference) => reference.PrivateAssets?.toLowerCase() === 'all')
    .map((reference) => reference.Identity);
}

/**
 * The SBOM CycloneDX wrote, made to say what the release ships: this repository's own packages at the
 * release's version, and the npm packages the bundle carries added as direct dependencies. Returns a
 * new object and leaves the one given alone.
 * @param {any} bom The SBOM as CycloneDX's .NET tool wrote it.
 * @param {{ version: string; bundled: any[] }} release The release's version, and the npm packages
 *   the package's bundle carries as CycloneDX components (possibly none).
 * @returns {any} The finished SBOM.
 */
export function finishBom(bom, { version, bundled }) {
  const result = structuredClone(bom);
  const renamed = new Map();
  for (const component of result.components) {
    if (!component.name.startsWith(OWN_PREFIX)) continue;
    const purl = `pkg:nuget/${component.name}@${version}`;
    renamed.set(component['bom-ref'], purl);
    Object.assign(component, { version, purl, 'bom-ref': purl });
  }
  const rename = (ref) => renamed.get(ref) ?? ref;
  result.dependencies = result.dependencies.map(({ ref, dependsOn = [] }) => ({ ref: rename(ref), dependsOn: dependsOn.map(rename) }));

  const root = result.metadata.component['bom-ref'];
  let rootEntry = result.dependencies.find((entry) => entry.ref === root);
  if (!rootEntry) result.dependencies.push((rootEntry = { ref: root, dependsOn: [] }));
  for (const component of bundled) {
    result.components.push(component);
    rootEntry.dependsOn.push(component['bom-ref']);
    result.dependencies.push({ ref: component['bom-ref'], dependsOn: [] });
  }
  return result;
}

/**
 * Writes one SBOM per package in the pack output.
 * @param {string} output The pack output folder.
 * @param {string} repository The repository root, where `src/<id>/<id>.csproj` is each package's project.
 */
function main(output, repository) {
  const target = join(output, 'sbom');
  mkdirSync(target, { recursive: true });
  const packages = readdirSync(output).map(packageOfNupkg).filter(Boolean);
  if (!packages.length) throw new Error(`No packages in ${output}: run this after the pack.`);
  for (const { id, version } of packages) {
    const folder = join(repository, 'src', id);
    const project = join(folder, `${id}.csproj`);
    if (!existsSync(project)) throw new Error(`${id} has no project at ${project}, so its SBOM cannot be made.`);
    const references = JSON.parse(execFileSync('dotnet', ['msbuild', project, '-getItem:PackageReference'], { encoding: 'utf8' }));
    const excluded = buildOnlyReferences(references);
    const file = `${id}.${version}.cdx.json`;
    execFileSync(
      'dotnet',
      [
        'CycloneDX', project,
        '--output-format', 'Json',
        '--output', target,
        '--filename', file,
        '--include-project-references',
        '--set-nuget-purl',
        '--set-name', id,
        '--set-version', version,
        '--set-type', 'Library',
        '--configuration', 'Release',
        '--disable-package-restore',
        ...(excluded.length ? ['--exclude-filter', excluded.join(',')] : []),
      ],
      { stdio: 'inherit' },
    );
    const bundledFile = join(folder, 'obj', 'npm-bundled-components.json');
    const bundled = existsSync(bundledFile) ? JSON.parse(readFileSync(bundledFile, 'utf8')).components : [];
    const path = join(target, file);
    const bom = finishBom(JSON.parse(readFileSync(path, 'utf8')), { version, bundled });
    writeFileSync(path, `${JSON.stringify(bom, null, 2)}\n`);
    console.log(`${file}: ${bom.components.length} components (${bundled.length} bundled npm), ${excluded.length} build-only references left out`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = process.argv[2];
  if (!output) throw new Error('Usage: node tools/sbom/src/sbom.mjs <pack output folder>');
  main(resolve(output), resolve(fileURLToPath(new URL('../../..', import.meta.url))));
}
