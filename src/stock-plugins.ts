import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { analyzeCommits } from '@semantic-release/commit-analyzer';
import type { generateNotes } from '@semantic-release/release-notes-generator';
import { z } from 'zod';

/**
 * Imports a stock plugin from the copy that the host semantic-release depends on, so each semantic-release major is wrapped around the plugin version it ships with (and that version's presets and Node requirement) instead of one version pinned here.
 */
async function importFromHost(name: string): Promise<unknown> {
  const host = createRequire(import.meta.url).resolve('semantic-release');

  return import(pathToFileURL(createRequire(host).resolve(name)).href);
}

function exportedFunction<Step>(): z.ZodType<Step> {
  return z.custom<Step>((value) => typeof value === 'function');
}

const analyzerSchema = z.object({ analyzeCommits: exportedFunction<typeof analyzeCommits>() });
const notesSchema = z.object({ generateNotes: exportedFunction<typeof generateNotes>() });

/** The `analyzeCommits` step of the host's `@semantic-release/commit-analyzer`. */
export async function stockAnalyzeCommits(): Promise<typeof analyzeCommits> {
  return analyzerSchema.parse(await importFromHost('@semantic-release/commit-analyzer')).analyzeCommits;
}

/** The `generateNotes` step of the host's `@semantic-release/release-notes-generator`. */
export async function stockGenerateNotes(): Promise<typeof generateNotes> {
  return notesSchema.parse(await importFromHost('@semantic-release/release-notes-generator')).generateNotes;
}
