import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createTestRepo, fixtureEnvironment, type TestRepo } from '../helpers/repo.js';

/**
 * What a consumer of each supported semantic-release major installs beside this package. Up to 25 the stock release notes generator bundles no `conventionalcommits` preset and loads `conventional-changelog-writer` 8, so the consumer adds the 9.x preset; from 26 the generator ships a preset it can render.
 */
const hosts: Readonly<Record<string, readonly string[]>> = {
  '24': ['semantic-release@24.2.9', 'conventional-changelog-conventionalcommits@9.3.1'],
  '25': ['semantic-release@25.0.9', 'conventional-changelog-conventionalcommits@9.3.1'],
  '26': ['semantic-release@26.0.2'],
};

const major = process.env['SEMANTIC_RELEASE_MAJOR'] ?? '';
const hostPackages = hosts[major];
if (hostPackages === undefined) {
  throw new Error(`SEMANTIC_RELEASE_MAJOR must be one of ${Object.keys(hosts).join(', ')}, not "${major}"`);
}

const projectRoot = dirname(dirname(import.meta.dirname));

/** The hook installs a whole semantic-release tree from the registry, which on a cold npm cache is bounded by the network rather than by the test. */
const installTimeoutMs = 600_000;

/** A consumer's release script: the plugins are named as the README names them, so semantic-release's own loader resolves them from the installed package. */
const releaseScript = `
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import semanticRelease from 'semantic-release';

const options = { preset: 'conventionalcommits', presetConfig: { types: [{ type: 'feat', section: 'Features' }, { type: 'docs', section: 'Documentation' }] } };
const result = await semanticRelease({
  branches: ['main'],
  repositoryUrl: process.argv[2],
  plugins: [['semantic-release-user-facing', options], ['semantic-release-user-facing/notes', options]],
  dryRun: true,
  ci: false,
});
const require = createRequire(import.meta.url);
await writeFile('result.json', JSON.stringify({
  version: result === false ? null : result.nextRelease.version,
  notes: result === false ? '' : result.nextRelease.notes,
  requirable: typeof require('semantic-release-user-facing').analyzeCommits === 'function' && typeof require('semantic-release-user-facing/notes').generateNotes === 'function',
}));
`;

const resultSchema = z.object({ version: z.string().nullable(), notes: z.string(), requirable: z.boolean() });

async function run(command: string, args: readonly string[], cwd: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    execFile(command, args, { cwd, env: fixtureEnvironment(), encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error === null) {
        resolve();
      } else {
        reject(new Error(`${command} ${args.join(' ')} failed:\n${stdout}\n${stderr}`, { cause: error }));
      }
    });
  });
}

describe(`the packed package installed beside semantic-release ${major}`, () => {
  let consumer: TestRepo;
  let remote: TestRepo;
  let packDirectory: string;

  beforeAll(async () => {
    packDirectory = await mkdtemp(join(tmpdir(), 'user-facing-pack-'));
    await run('npm', ['pack', '--ignore-scripts', '--pack-destination', packDirectory], projectRoot);
    const { version } = z.object({ version: z.string() }).parse(JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf8')));

    consumer = await createTestRepo();
    remote = await createTestRepo();
    await remote.git('config', 'receive.denyCurrentBranch', 'ignore');
    await consumer.write('.gitignore', 'node_modules\nrelease.mjs\nresult.json\n');
    await consumer.write('package.json', JSON.stringify({ name: 'fixture', version: '1.0.0', private: true }));
    await consumer.write('release.mjs', releaseScript);
    await run('npm', ['install', '--save-dev', '--ignore-scripts', '--no-audit', '--no-fund', join(packDirectory, `semantic-release-user-facing-${version}.tgz`), ...hostPackages], consumer.directory);
    await consumer.write('src/a.ts', 'a');
    await consumer.commit('feat: baseline');
    await consumer.git('tag', 'v1.0.0');
    await consumer.git('remote', 'add', 'origin', remote.directory);
    await consumer.git('push', '--quiet', 'origin', 'main', '--tags');
  }, installTimeoutMs);

  afterAll(async () => {
    await Promise.all([consumer.dispose(), remote.dispose(), rm(packDirectory, { recursive: true, force: true })]);
  });

  it('loads by name, releases the user-facing commit and renders its notes', async () => {
    await consumer.write('test/a.test.ts', 'new');
    await consumer.commit('feat: test only change');
    await consumer.write('src/b.ts', 'b');
    await consumer.commit('docs: describe b');
    await consumer.write('src/c.ts', 'c');
    await consumer.commit('feat: user facing change');

    await run(process.execPath, ['release.mjs', pathToFileURL(remote.directory).href], consumer.directory);
    const result = resultSchema.parse(JSON.parse(await readFile(join(consumer.directory, 'result.json'), 'utf8')));

    expect(result.version).toBe('1.1.0');
    expect(result.notes).toContain('### Features');
    expect(result.notes).toContain('user facing change');
    expect(result.notes).toContain('### Documentation');
    expect(result.notes).not.toContain('test only change');
    expect(result.requirable).toBe(true);
  });
});
