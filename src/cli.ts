import { readFile } from 'node:fs/promises';
import { renderStory, yandexSynthesizer, type StoryInput, type Generate } from './pipeline.js';
import { callOpenAiChatCompletion } from './services/llm-openai-chat.js';

const args = process.argv.slice(2);
const filename = args.find(arg => !arg.startsWith('--')) ?? 'examples/fictional-track.json';
const input = JSON.parse(await readFile(filename, 'utf8')) as StoryInput & { candidateScripts?: string[] };
const generate: Generate = args.includes('--live-llm') ? async prompt => {
  const url = process.env.LLM_URL;
  const model = process.env.LLM_MODEL;
  const apiKey = process.env.LLM_API_KEY;
  if (!url || !model || !apiKey) throw new Error('Provide LLM_URL, LLM_MODEL and LLM_API_KEY.');
  const response = await callOpenAiChatCompletion({ url, model, apiKey, ...prompt, maxTokens: 512 });
  const payload = JSON.parse(response) as { script?: unknown };
  if (typeof payload.script !== 'string') throw new Error('Expected JSON with a script string.');
  return payload.script;
} : async ({ attempt }) => input.candidateScripts?.[attempt - 1] ?? '';
const result = await renderStory(input, generate, args.includes('--synthesize') ? yandexSynthesizer : undefined);
console.log(JSON.stringify(result, null, 2));
if (result.status !== 'ready') process.exitCode = 1;
