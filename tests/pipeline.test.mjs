import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { renderStory } from '../dist/pipeline.js';

const input = JSON.parse(await readFile(new URL('../examples/fictional-track.json', import.meta.url), 'utf8'));

test('a rejected draft gets a bounded retry and a grounded draft reaches speech preparation', async () => {
  let synthCalls = 0;
  const result = await renderStory(input, async ({ attempt }) => input.candidateScripts[attempt - 1], async script => {
    synthCalls++;
    assert.equal(script, input.candidateScripts[1]);
    return { fileName: 'fixture.wav', audioUrl: '/audio/fixture.wav' };
  });
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.attempts.map(row => row.accepted), [false, true]);
  assert.equal(result.selected.scope, 'track');
  assert.ok(result.speech.length > 0);
  assert.match(result.ssml, /<speak/);
  assert.ok(result.plainTextTrace.prepared.length > 0);
  assert.equal(synthCalls, 1);
  assert.equal(result.stages.at(-1).phase, 'synthesis');
});

test('no grounded fact skips both expensive stages', async () => {
  const fail = async () => { throw Error('provider called'); };
  const result = await renderStory({ ...input, facts: { trackFacts: [], artistFacts: [] } }, fail, fail);
  assert.equal(result.status, 'no-grounded-fact');
});

test('two rejected drafts never reach synthesis', async () => {
  const result = await renderStory(input, async () => input.candidateScripts[0], async () => { throw Error('synthesis called'); });
  assert.equal(result.status, 'story-rejected');
  assert.equal(result.attempts.length, 2);
  assert.ok(result.attempts.every(row => !row.accepted));
});

test('offline fixture stops with speech representations and no audio claim', async () => {
  const result = await renderStory(input, async ({ attempt }) => input.candidateScripts[attempt - 1]);
  assert.equal(result.status, 'ready');
  assert.equal(result.audio, null);
  assert.equal(result.stages.at(-1).phase, 'speech-preparation');
});
