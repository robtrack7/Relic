# Stage audio and transcription

## Implemented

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
