# Stage audio and transcription

## Implemented

Stage recording now has two explicit layers. The existing Session recording manifest still records consent and segment start/stop on the server. After the GM confirms consent, the browser asks for microphone permission and records with `MediaRecorder`. Audio chunks are written to IndexedDB under a Session/recording key and never uploaded by this slice.

Stopping the segment releases the microphone and opens a transcript review panel. The GM can edit the text, capture it as a normal Fragment through the existing Stage capture operation, or discard it. Capture remains Pencil and does not establish world truth. Audio remains on the device until the GM discards the review or the browser retention policy is implemented.

Where supported, speech recognition is started only when the browser reports an installed on-device language pack. `processLocally` is set explicitly and the app does not use a remote transcription endpoint. Browsers without on-device recognition continue recording locally and explain that transcription is unavailable. A transcript is never saved silently.

Recording errors leave an actionable error state, stop the server-side segment, and release media tracks. Microphone denial does not leave an active recording segment. The local chunk store is isolated behind `lib/stage/audio-recorder.ts` so crash recovery and future upload queue work can be added without changing the Stage controls.

## Contract decision

The current STG-007 contract describes transcription as downstream post-session processing and says real-time transcription is not required. This slice follows the explicit First Playable objective and adds optional on-device transcription while preserving the contract's consent gate, local-first audio boundary, and human review before capture. No authoritative catalogue file was changed. The difference should be reviewed before any live transcription becomes a required workflow.

## Verification

- `tests/stage-audio.test.tsx` mocks microphone, MediaRecorder, on-device SpeechRecognition, local chunk persistence, and URL handling.
- Focused audio tests pass with 2 tests.
- `pnpm --filter @relic/web lint` passes for the current tree.
- No microphone was accessed during verification.

## Browser evidence

The implementation follows the browser recording lifecycle described by [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder), including `dataavailable` before `stop`, periodic chunk delivery, and error handling. On-device speech availability follows the [SpeechRecognition install and availability API](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/install_static). Browser support remains uneven, so the no-transcription fallback is intentional.
