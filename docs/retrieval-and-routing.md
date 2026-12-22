# Evidence retrieval and provider routing

The original EtherAI backend turns an observed track into a short audio story in stages. The public starter is an extraction of the reusable downstream stages, including metadata enrichment and a pluggable source bundle. This document describes the upstream integration implemented in the original backend; its full source fanout and account-aware routing are not exposed by the starter CLI.

## From track identity to candidate facts

The story route enriches the detected artist and track through MusicBrainz and supplies recording and artist MBIDs to the aggregation service when available. It then invokes `fetchAggregatedFactContext` in `fact-aggregator.ts`. The aggregator launches eight concurrent branches, each with a separate cap:

| Branch | Cap in the original caller |
| --- | ---: |
| Merged Wikipedia track/artist bundle | 14 s |
| Wikipedia artist article lead | 10 s |
| DuckDuckGo Instant Answer retrieval | 12 s |
| DuckDuckGo HTML web-search snippets | 14 s |
| Wikidata entity facts | 10 s |
| MusicBrainz recording annotations | 8 s |
| MusicBrainz artist annotations | 8 s |
| Fast Wikipedia track lookup | 8 s |

These are configured branch timeouts, not observed latency measurements. A failed or timed-out branch can contribute an empty result while the others continue. The aggregate response keeps the raw snippets and their source labels alongside the selected track and artist bundles. The broader route can fall back to targeted artist retrieval or a last-resort track/backstory search.

```mermaid
flowchart TD
  I[Detected artist and track] --> M[MusicBrainz identity and metadata]
  M --> P[Parallel lookup orchestration]
  P --> W[Wikipedia bundle, lead, fast track]
  P --> K[Wikidata]
  P --> A[MusicBrainz annotations]
  P --> D[DuckDuckGo Instant / HTML]
  W --> E[Tagged snippets and candidate facts]
  K --> E
  A --> E
  D --> E
  E --> V[Entity relevance, ranking and deduplication]
  V -->|Sparse or weak| H[Targeted rescue / evidence-bound LLM hunt]
  H --> V
  V -->|Usable context| S[Script generation and quality validation]
  S --> T[Speech normalization and synthesis]
```

## Evidence quality

The system keeps facts scoped to the requested track, album or artist. Ranking and relevance checks reduce wrong-entity collisions, generic trivia and redundant stories. The rescue logic addresses sparse coverage, including less documented artists, and the fact-hunt stage can ask an LLM to choose or rephrase a candidate from collected snippets. That candidate has to identify a snippet and provide a quote verified against the retrieved text. This is a grounding check; a matching snippet is not independent proof that an external source is correct.

The original route also calls a curated-fact lookup and a fact-bank ingestion layer. These components support reuse of available evidence and the downstream novelty filter. Private listening history and collected production facts are not part of this repository.

## Model and speech-provider boundaries

The original `story-llm-router.ts` implements Groq, Gemini, OpenRouter and local Ollama generation. The eligible route depends on configured credentials, client-owned versus server-managed policy and availability; it records the provider that returned a usable story and propagates failure when the configured chain is exhausted. An explicitly client-owned route stays with that provider. `story-llm-fact-hunt.ts` uses Groq, Gemini or OpenRouter for evidence-bound extraction when enabled.

Credential names in the original configuration include `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPEN_ROUTER_API_KEY`, `YANDEX_API_KEY`, `YANDEX_FOLDER_ID`, `AZURE_SPEECH_KEY`, `ELEVENLABS_API_KEY` and `SALUTE_SPEECH_AUTH_KEY`. Local services have endpoint configuration such as `SILERO_TTS_URL`. Values are supplied by the deployment/operator. Public metadata retrieval uses public HTTP endpoints; model or commercial TTS credentials are separate from source selection.

The original `tts-router.ts` dispatches Yandex SpeechKit, Azure Speech, ElevenLabs, SaluteSpeech or Silero, subject to provider and credential policy. This is adapter coverage in the original implementation, not a claim that every service is currently enabled, available or equally qualified for speech quality.

## Running the public edition

[`enrichTrackMetadata`](../src/services/musicbrainz.ts) is available in this repository. The CLI starts from a fact bundle, and the ranking, validation, normalization and provider-independent story pipeline are runnable offline. An operator can opt into a compatible LLM endpoint and Yandex SpeechKit with their own credentials, as described in the [README](../README.md). The tests exercise the offline pipeline and injected synthesis boundary; this publication does not call external retrieval, LLM or speech APIs for validation.
