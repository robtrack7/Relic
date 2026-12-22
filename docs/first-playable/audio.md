# Stage audio and transcription

## Campaign authoring update

Stage offers local recording and a separate choice to send clips through Relic to OpenAI with everyone’s consent. The local path uses on-device recognition when available. Cloud transcription sends one-minute WAV clips and a final partial clip. Relic stores searchable passages, speaker labels and revisions. A transcript remains evidence until the GM accepts an account.

Capturing a transcript keeps the recording. Discard removes the browser copy. Local recordings provides playback, download, preservation and deletion. Expiry applies to sealed, fully transcribed recordings after the configured retention period. An incomplete recording remains protected from automatic expiry. Clearing browser storage can still destroy it.

After a network or budget stop, keep recording locally. Open Local recordings on the same device and choose Resume with OpenAI. A repeated submission checks for a saved transcript first. If the previous attempt has no saved result, Relic allows time for the original request to finish. After 105 seconds the GM can approve a potentially chargeable retry. The old reservation or charge remains in the ledger and the replacement must fit the current budget.

Push-to-talk has its own consent and mutes the session stream while the command is captured. Stage starts with spoken replies disabled. The Chrome Command Isolation story feeds a synthetic oscillator through real cloned tracks and the audio worklet. It checks silence during the command, sound on either side, quarter-second clip offsets and track release. Headless Chrome allows audio startup without a gesture for these tests. A separate stalled-context test verifies local fallback after five seconds.

The Interrupted Charge story checks unattended recovery, declined retries and approved retries against IndexedDB. The voice route test uses a synthetic provider failure and disposable Postgres to check duplicate submissions, the spending limit and preservation of an unresolved reservation. Real speaker separation, provider latency and a long consented recording remain unverified.

## Original First Playable behavior

The following records the earlier local-only release. The campaign update above supersedes its capture and retention behavior.

Stage recording now has two explicit layers. The existing Session recording manifest still records consent and segment start/stop on the server. After the GM confirms consent, the browser asks for microphone permission and records with `MediaRecorder`. Audio chunks are written to IndexedDB under a Session/recording key and never uploaded by this slice.

Stopping the segment releases the microphone and opens a transcript review panel. The GM can edit the text, capture it as a normal Fragment through the existing Stage capture operation, or discard it. Capture remains Pencil and does not establish world truth. Saving the transcript or discarding the review removes local chunks. The GM can download the audio first. Interrupted recordings can be found and deleted on the original device. Clearing browser data can destroy them.

Where supported, speech recognition is started only when the browser reports an installed on-device language pack. `processLocally` is set explicitly and the app does not use a remote transcription endpoint. Browsers without on-device recognition continue recording locally and explain that transcription is unavailable. A transcript is never saved silently.

Recording errors leave an actionable error state, stop the server-side segment, and release media tracks. Microphone denial does not leave an active recording segment. The local chunk store is isolated behind `lib/stage/audio-recorder.ts` and read by Local recordings in Stage and Settlement.

## Contract decision

The current STG-007 contract describes transcription as downstream post-session processing and says real-time transcription is not required. This slice follows the explicit First Playable objective and adds optional on-device transcription while preserving the contract's consent gate, local-first audio boundary, and human review before capture. No authoritative catalogue file was changed. The difference should be reviewed before any live transcription becomes a required workflow.

## Verification

- `tests/stage-audio.test.tsx` mocks microphone, MediaRecorder, on-device SpeechRecognition, local chunk persistence, and URL handling.
- Five focused tests cover consent flow, recording, mocked speech results, permission denial, cancellation and the local recording count.
- `pnpm --filter @relic/web lint` passes for the current tree.
- Chrome recorded nine seconds of synthetic Web Audio via MediaRecorder. With speech disabled, a manually entered transcript was captured and IndexedDB contained zero remaining chunks. The stale recording count found here now refreshes after deletion. No real microphone, language pack or multi-speaker session was tested.

## Browser evidence

The implementation follows the browser recording lifecycle described by [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder), including `dataavailable` before `stop`, periodic chunk delivery, and error handling. On-device speech availability follows the [SpeechRecognition install and availability API](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/install_static). Browser support remains uneven, so the no-transcription fallback is intentional.
