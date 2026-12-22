import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pickReferenceFact, type ReferenceFactBundle } from './services/fact-picker.js';
import { buildStoryUserPrompt, buildSystemPrompt } from './services/prompts.js';
import { buildPersonaForNarrator, type StoryNarratorId } from './services/story-narrator.js';
import { getStoryLengthPreset, type StoryLengthId } from './services/story-length.js';
import { qualityOptionsForProductionAttempt, validateGeneratedStory } from './services/story-generate-loop.js';
import { prepareSileroTtsTextTrace, prepareYandexTtsText } from './services/tts-markup.js';
import { buildYandexSsml } from './services/tts-yandex-ssml.js';
import { synthesizeSpeech } from './services/yandex-tts.js';

export interface StoryInput { artist: string; title: string; facts: ReferenceFactBundle; previousScripts?: string[]; length?: StoryLengthId; narrator?: StoryNarratorId }
export interface Prompt { systemPrompt: string; userPrompt: string; attempt: number }
export type Generate = (prompt: Prompt) => Promise<string>;
export type Synthesizer = (script: string, input: StoryInput) => Promise<{ fileName: string; audioUrl: string }>;

export async function renderStory(input: StoryInput, generate: Generate, synthesize?: Synthesizer) {
  const stages: Array<{ phase: string; elapsedMs: number }> = [];
  const start = performance.now();
  const mark = (phase: string) => stages.push({ phase, elapsedMs: Math.round(performance.now() - start) });
  const selected = pickReferenceFact(input.facts, input.previousScripts ?? [], undefined, input.artist, input.title);
  mark('fact-selection');
  if (!selected) return { status: 'no-grounded-fact' as const, stages, attempts: [] };
  const length = input.length ?? '30s';
  const narrator = input.narrator ?? 'auto';
  const referenceFacts = [selected.fact];
  const persona = buildPersonaForNarrator(narrator, undefined, undefined, input.artist, input.title);
  const systemPrompt = buildSystemPrompt(persona, getStoryLengthPreset(length));
  const attempts: Array<{ attempt: number; accepted: boolean; reason?: string }> = [];
  let script = '';
  let retryReason: string | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const userPrompt = buildStoryUserPrompt({ artist: input.artist, title: input.title, storyLength: length,
      storyNarrator: narrator, voiceId: 'filipp', referenceFacts, selectedReferenceFact: selected,
      previousScripts: input.previousScripts, retryReason });
    const candidate = await generate({ systemPrompt, userPrompt, attempt });
    mark(`generation-${attempt}`);
    const verdict = validateGeneratedStory(candidate, length, input.artist, input.title, {
      ...qualityOptionsForProductionAttempt(referenceFacts), previousScripts: input.previousScripts,
    });
    attempts.push({ attempt, accepted: verdict.ok, ...(!verdict.ok ? { reason: verdict.reason } : {}) });
    if (verdict.ok) { script = candidate; break; }
    retryReason = verdict.reason;
  }
  mark('story-validation');
  if (!script) return { status: 'story-rejected' as const, selected, stages, attempts };
  const options = { artist: input.artist, title: input.title };
  const speech = prepareYandexTtsText(script, options);
  const ssml = buildYandexSsml(speech);
  const plainTextTrace = prepareSileroTtsTextTrace(script, options);
  mark('speech-preparation');
  const audio = synthesize ? await synthesize(script, input) : null;
  if (audio) mark('synthesis');
  return { status: 'ready' as const, selected, script, speech, ssml, plainTextTrace, stages, attempts, audio };
}

export const yandexSynthesizer: Synthesizer = async (script, input) =>
  synthesizeSpeech(script, 'filipp', randomUUID(), { artist: input.artist, title: input.title });
