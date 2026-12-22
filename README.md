# EtherAI — grounded audio storytelling

**Turn a music track into a short, sourced radio interlude with a deliberately engineered speech pipeline.**

EtherAI (Эфир AI, originally developed as NeuroRadio) combines music metadata, parallel fact retrieval, ranked evidence, constrained script generation and Russian speech preparation. The original application interleaves audio stories with music playback. Its backend retrieves material from MusicBrainz, multilingual Wikipedia, Wikidata and DuckDuckGo, verifies relevance to the current track, and prepares it for narration. This standalone edition packages reusable backend stages and a small CLI with a fully offline example.

```mermaid
flowchart LR
    M[Track identity] --> B[MusicBrainz metadata]
    B --> F[Parallel evidence retrieval]
    W[Wikipedia and Wikidata] --> F
    D[DuckDuckGo Instant and web snippets] --> F
    F --> R[Relevance, interest and novelty ranking]
    R --> P[Voice persona and duration prompt]
    P --> L[LLM or fixture]
    L --> Q{Grounded script validation}
    Q -->|Retry once with reason| L
    Q -->|Rejected| H[Hold and report]
    Q -->|Accepted| N[Russian normalization and speech markup]
    N --> Y[Yandex SpeechKit text or SSML]
    N --> S[Silero-compatible plain text trace]
    Y -->|Explicit opt-in| A[WAV or OGG Opus]
```

## Engineering decisions

| Stage | Implementation | What it handles |
| --- | --- | --- |
| Source retrieval | `musicbrainz.ts`, production `fact-aggregator.ts` | Entity resolution, eight bounded concurrent retrieval branches, source-labelled raw snippets, incomplete-source recovery |
| Evidence ranking | `fact-picker.ts`, `fact-ranking.ts`, `reference-fact-quality.ts` | Track/album/artist scope, wrong-entity collisions, fact novelty and interest |
| Script generation | `prompts.ts`, `story-narrator.ts`, `story-length.ts`, `llm-openai-chat.ts` | Persona and target duration independent of provider; structured generation |
| Script quality | `story-quality.ts`, `story-generate-loop.ts` | Fact anchors, incoherent endings, duplicated scripts, fabricated scenes, language leakage |
| Speech preparation | `tts-markup.ts`, `russian-stress.ts`, `tts-speech-polish.ts` | Russian stress hints, years, pacing, mixed-language names, provider-specific presentation |
| Synthesis | `yandex-tts.ts`, `tts-yandex-ssml.ts` | API request options, SSML, PCM-to-WAV wrapping, optional OGG Opus |
| Orchestration | `pipeline.ts` | Bounded two-attempt generation, stage timings, early rejection before paid synthesis |

The heuristics are not factual proof or an acoustic evaluation. They constrain the reference and script, while human listening and independent validation remain necessary for phonetic and acting quality. The project keeps the selected fact, raw script, speech markup and output disposition visible so failures can be traced to a stage.

## Production retrieval and provider integration

| Source or provider | Role in the original backend |
| --- | --- |
| MusicBrainz | Recording and artist identity, metadata and separate track/artist annotation lookup |
| Wikipedia and Wikidata | Multilingual track and artist context, structured entities, targeted article and lead-section retrieval |
| DuckDuckGo | Instant Answer and HTML search snippets, targeted backstory search and rescue for sparse fact bundles |
| Groq, Gemini, OpenRouter, local Ollama | Script generation and policy-dependent model routing; an evidence-bound LLM fact-hunt path can extract a candidate from retrieved snippets |
| Yandex SpeechKit, Azure Speech, ElevenLabs, SaluteSpeech, Silero | Production TTS routing implementations with provider-specific input/voice options and readiness checks |

The original aggregation path fans out eight requests or retrieval branches concurrently, applies branch-specific deadlines, then filters, deduplicates and ranks track and artist facts. When routine results are insufficient, it can attempt targeted indie-artist or backstory retrieval. An LLM-proposed fact must point to a retrieved snippet and a matching evidence quote before it can enter the script pipeline. The backend preserves source labels and reports missing or rejected evidence.

The public starter includes MusicBrainz enrichment, fact selection/validation, a configurable chat-completions client and Yandex synthesis. Its default CLI accepts a supplied fact bundle; the full retrieval fanout and provider router belong to the original deployment. [Read the production integration notes](docs/retrieval-and-routing.md) for the architecture and configuration boundaries.

## Run offline

Requirements: Node.js 20+ and npm. No API credentials, model download or audio input needed.

```sh
npm ci
npm run demo
npm test
```

The demonstration uses a clearly fictional track and two supplied candidate scripts. The first is rejected; the second passes the actual quality gate and produces speech representations. The default `audio` field is `null`. No synthesis or LLM requests are made. The tests exercise the production-derived stages, ensure a rejected story cannot reach synthesis, and verify a single injected synthesizer invocation after acceptance.

### Use your own inputs

Copy `examples/fictional-track.json` and change `artist`, `title` and `facts`. The source adapter supplies `trackFacts` and `artistFacts` as strings after gathering them. The original metadata enrichment service is available as `enrichTrackMetadata` in `src/services/musicbrainz.ts`; the CLI deliberately accepts a fact bundle so the offline route never calls external sources.

```sh
npm run build
node dist/cli.js examples/fictional-track.json
```

### Connect a text model and speech provider

Configure a compatible chat-completions endpoint, model, and key in your shell environment. The endpoint must return a JSON object with a `script` string. `--live-llm` enables model calls and may consume provider quota.

```sh
export LLM_URL='https://your-provider.example/v1/chat/completions'
export LLM_MODEL='your-model'
export LLM_API_KEY='your-key'
node dist/cli.js examples/fictional-track.json --live-llm
```

For Yandex Cloud SpeechKit, set `YANDEX_API_KEY`, `YANDEX_FOLDER_ID`, and optionally `AUDIO_DATA_DIR`. Add `--synthesize` to enable provider billing and write the resulting audio. The standalone CLI returns a file descriptor; serve audio yourself if integrating it with an HTTP client. Without the flag it always returns text/markup for inspection.

Both flags can be combined. API keys are supplied by the operator. They are never in the example or committed repository. The Yandex adapter is the original speech implementation, including its provider-specific format and parameter handling.

## Reuse and scope

The original product's route assembled media detection, metadata enrichment, multi-source retrieval, model routing, synthesis and playback. This edition extracts its backend logic and exposes a narrow orchestration entry point that can be used as a CLI, library, or basis for a service. See [`src/pipeline.ts`](src/pipeline.ts) for the injectable boundaries. Retrieval fanout, accounts, billing, authentication, deployment configuration and media player clients are outside this edition. The example contains invented artists and narratives, not real listening histories or production audio.

The project is written in TypeScript. `src/services/` contains the production-derived modules; `src/data/solo-artist-grammar.json` is their static grammar table. The new CLI and tests are the extraction's runnable integration layer. `npm test` requires no provider calls.
