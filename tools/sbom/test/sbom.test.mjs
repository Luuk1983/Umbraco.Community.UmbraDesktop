import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOnlyReferences, finishBom, packageOfNupkg } from '../src/sbom.mjs';

/**
 * The parts of the SBOM step that decide what the file says. Running CycloneDX itself is left to the
 * release, where `.github/actions/build-packages` runs it on every pull request too.
 */

test('reads the package id and version from a package file name, prereleases included', () => {
  assert.deepEqual(packageOfNupkg('Umbraco.Community.UmbraDesktop.Media.17.5.2.nupkg'), {
    id: 'Umbraco.Community.UmbraDesktop.Media',
    version: '17.5.2',
  });
  assert.deepEqual(packageOfNupkg('Umbraco.Community.UmbraDesktop.19.0.0-beta.2.nupkg'), {
    id: 'Umbraco.Community.UmbraDesktop',
    version: '19.0.0-beta.2',
  });
  assert.deepEqual(packageOfNupkg('artifacts/Umbraco.Community.UmbraDesktop.Services.Arcade.18.1.0.nupkg')?.id, 'Umbraco.Community.UmbraDesktop.Services.Arcade');
});

test('skips symbol packages and anything that is not a package', () => {
  assert.equal(packageOfNupkg('Umbraco.Community.UmbraDesktop.17.5.2.snupkg'), null);
  assert.equal(packageOfNupkg('Umbraco.Community.UmbraDesktop.17.5.2.cdx.json'), null);
  assert.equal(packageOfNupkg('readme.nupkg'), null);
});

test('finds the build-only package references: the ones that never reach a consumer', () => {
  const msbuild = {
    Items: {
      PackageReference: [
        { Identity: 'MinVer', PrivateAssets: 'all' },
        { Identity: 'Microsoft.SourceLink.GitHub', PrivateAssets: 'All' },
        { Identity: 'Umbraco.Cms.Persistence.EFCore' },
        { Identity: 'Something.Partial', PrivateAssets: 'contentfiles;analyzers' },
      ],
    },
  };
  assert.deepEqual(buildOnlyReferences(msbuild), ['MinVer', 'Microsoft.SourceLink.GitHub']);
  assert.deepEqual(buildOnlyReferences({ Items: {} }), [], 'a project with no package references');
});

/** A BOM shaped like CycloneDX's .NET tool writes one for an add-on, with its sibling projects at 1.0.0. */
function addOnBom() {
  return {
    bomFormat: 'CycloneDX',
    metadata: { component: { type: 'library', 'bom-ref': 'pkg:nuget/Umbraco.Community.UmbraDesktop.Media@17.5.2', name: 'Umbraco.Community.UmbraDesktop.Media', version: '17.5.2' } },
    components: [
      { type: 'library', 'bom-ref': 'pkg:nuget/Umbraco.Community.UmbraDesktop@1.0.0', name: 'Umbraco.Community.UmbraDesktop', version: '1.0.0', purl: 'pkg:nuget/Umbraco.Community.UmbraDesktop@1.0.0' },
      { type: 'library', 'bom-ref': 'pkg:nuget/Umbraco.Cms.Core@17.6.0', name: 'Umbraco.Cms.Core', version: '17.6.0', purl: 'pkg:nuget/Umbraco.Cms.Core@17.6.0' },
    ],
    dependencies: [
      { ref: 'pkg:nuget/Umbraco.Community.UmbraDesktop.Media@17.5.2', dependsOn: ['pkg:nuget/Umbraco.Community.UmbraDesktop@1.0.0'] },
      { ref: 'pkg:nuget/Umbraco.Community.UmbraDesktop@1.0.0', dependsOn: ['pkg:nuget/Umbraco.Cms.Core@17.6.0'] },
      { ref: 'pkg:nuget/Umbraco.Cms.Core@17.6.0', dependsOn: [] },
    ],
  };
}

test("gives the sibling packages the release's version, since all of them ship off one tag", () => {
  const bom = finishBom(addOnBom(), { version: '17.5.2', bundled: [] });
  const host = bom.components.find((c) => c.name === 'Umbraco.Community.UmbraDesktop');
  assert.equal(host.version, '17.5.2');
  assert.equal(host.purl, 'pkg:nuget/Umbraco.Community.UmbraDesktop@17.5.2');
  assert.equal(host['bom-ref'], 'pkg:nuget/Umbraco.Community.UmbraDesktop@17.5.2');
  assert.deepEqual(bom.dependencies[0].dependsOn, ['pkg:nuget/Umbraco.Community.UmbraDesktop@17.5.2'], 'what depends on it follows');
  assert.equal(bom.dependencies[1].ref, 'pkg:nuget/Umbraco.Community.UmbraDesktop@17.5.2', 'and so does its own entry');
  assert.equal(bom.components.find((c) => c.name === 'Umbraco.Cms.Core').version, '17.6.0', 'anything else keeps its version');
});

test('adds the npm packages the bundle carries, as direct dependencies of the package', () => {
  const fabric = { type: 'library', 'bom-ref': 'pkg:npm/fabric@7.4.0', name: 'fabric', version: '7.4.0', purl: 'pkg:npm/fabric@7.4.0' };
  const bom = finishBom(addOnBom(), { version: '17.5.2', bundled: [fabric] });
  assert.deepEqual(bom.components.at(-1), fabric);
  assert.ok(bom.dependencies[0].dependsOn.includes('pkg:npm/fabric@7.4.0'));
  assert.deepEqual(bom.dependencies.at(-1), { ref: 'pkg:npm/fabric@7.4.0', dependsOn: [] });
});

test('leaves every dependency pointing at something the BOM lists', () => {
  const fabric = { type: 'library', 'bom-ref': 'pkg:npm/fabric@7.4.0', name: 'fabric', version: '7.4.0', purl: 'pkg:npm/fabric@7.4.0' };
  const bom = finishBom(addOnBom(), { version: '17.5.2', bundled: [fabric] });
  const known = new Set([bom.metadata.component['bom-ref'], ...bom.components.map((c) => c['bom-ref'])]);
  for (const { ref, dependsOn } of bom.dependencies) {
    assert.ok(known.has(ref), ref);
    for (const target of dependsOn) assert.ok(known.has(target), `${ref} -> ${target}`);
  }
});

test('does not change the BOM it was given', () => {
  const original = addOnBom();
  finishBom(original, { version: '17.5.2', bundled: [] });
  assert.deepEqual(original, addOnBom());
});
