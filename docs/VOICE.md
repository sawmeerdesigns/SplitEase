# Voice input (AI screen)

Speech is recognised on the device only. If a device can't do that, the mic says why and the user types. There is no cloud fallback.

## Architecture

```
AssistantScreen ─ VoiceInput.tsx (features/assistant)          UI: states, mic/stop button, messages
                     │ startListening(locale, handlers)
                     ▼
              src/infrastructure/voice/
                index.ts       iOS + Android, via expo-speech-recognition
                index.web.ts   web, via the browser's Web Speech API directly
                support.ts     pure rules: is on-device guaranteed? which message? (support.test.ts)
```

- `startListening(locale, { onStart, onText, onError, onEnd })` checks on-device support, asks for the microphone, then starts. It returns `{ ok: true, session }` (with `stop()` and `cancel()`) or `{ ok: false, reason }`. The reason is a message for the user.
- The locale is a parameter (`'en-US'` today). `VoiceInput` keeps it in one constant.
- The transcript only fills the text box. When listening ends, `AssistantScreen` reads it with the offline parser (`parseDescription`) into a draft. Nothing is saved until the user taps "Confirm and add".
- Listening ends after about 2 s without new words (a timer in `VoiceInput`, on every platform), or on a tap. iOS also stops by itself after 3 s of silence (fixed in the library); Android is asked for 2 s with `androidIntentOptions.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS`, which the recognizer may ignore.
- `startListening(locale, handlers, hints)`: `hints` are your friends' and groups' names plus a few everyday words (momo, hajar…). They go to `contextualStrings` (iOS `SFSpeechRecognitionRequest.contextualStrings`; Android 13+ `EXTRA_BIASING_STRINGS`) so names are spelled right. They stay on the device like the audio. Web ignores them.
- The parser is built for transcripts (`src/core/parsing/spoken.ts`): spoken numbers ("fifteen hundred", "paanch saya", "dui hajar"), fillers, romanised Nepali ("maile tire", "Ram ra Sita sanga"), lowercase names, and names heard one or two letters off a friend's first name.
- `VoiceInput` states: idle → preparing (support check, permission, language-pack install on web) → listening (only after the engine's `start` event) → done, or error with a recovery message. A synchronous guard stops two sessions starting at once. Unmounting cancels the session, and no handler runs after that.

## Engines and on-device behaviour per platform

| Platform | Engine | How on-device is enforced | When on-device isn't available |
|---|---|---|---|
| iOS | Apple Speech (`SFSpeechRecognizer`) via expo-speech-recognition | `requiresOnDeviceRecognition: true`. The library refuses to start if the recognizer doesn't support on-device recognition. | Before starting: `isRecognitionAvailable()` and `supportsOnDeviceRecognition()` must be true, or the user gets "This iPhone can't recognise speech on the device. Type it…". `supportsOnDeviceRecognition()` checks the device's default locale, not the one asked for. If en-US itself can't run on-device, `start()` emits `not-allowed` with "On-device recognition is unavailable for this locale". That becomes "On-device recognition isn't available for this language. Type it…". |
| Android 13+ (API 33) | `SpeechRecognizer.createOnDeviceSpeechRecognizer` (on Google phones this is Android System Intelligence, `com.google.android.as`) | `requiresOnDeviceRecognition: true`. On API 33+ the library then always builds the on-device recognizer, and that path has no network fallback. | The service must report on-device support (`supportsOnDeviceRecognition()`), and the locale must be in `getSupportedLocales().installedLocales`. If it isn't, the user is told to download the English speech model: Settings → Security and privacy → More privacy settings → Android System Intelligence → On-device speech recognition. This path comes from the library's README and differs between phone makers. |
| Android 12 and below | none | The library can only *prefer* offline here (`EXTRA_PREFER_OFFLINE`), which isn't a guarantee. | Refused: "Private voice input needs Android 13 or newer. Type it…". |
| Web | The browser's `SpeechRecognition` with `processLocally = true` (Web Speech API spec, Chrome's on-device speech) | Starts only if the browser has `SpeechRecognition.available()`, `SpeechRecognition.install()` and a `processLocally` property, and the property reads back `true` after it's set. The spec says a session with `processLocally` and no local model fails with `service-not-allowed` instead of using a server. | No API (Safari, Firefox, older Chrome): "Private voice input isn't available in this browser yet. Type it…". `unavailable`: "This browser can't recognise English on the device…". `downloadable` or `downloading`: `install()` runs from the tap, the browser downloads its language pack, then recognition starts. If the install fails, the user gets a message. |

Why the service package isn't passed on Android: the brief suggested `androidRecognitionServicePackage: 'com.google.android.as'`. In expo-speech-recognition 58.2.0, `requiresOnDeviceRecognition` on API 33+ takes priority over the package (see `ExpoSpeechService.createSpeechRecognizer`), so passing it would do nothing. `getSupportedLocales({})` is called without a package for the same reason: it then asks the same on-device recognizer that `start()` uses.

Why the library's web module isn't used: it creates a plain `webkitSpeechRecognition` without `processLocally`. Chrome then sends audio to Google.

## Permissions

- iOS: microphone and speech recognition (`requestPermissionsAsync()`). The prompt texts live in the `expo-speech-recognition` plugin entry in `app.json`. The library's README says on-device recognition needs only the microphone permission. Both are still requested, to be safe. Whether iOS really accepts mic-only for on-device recognition is unverified.
- Android: `RECORD_AUDIO`.
- Web: the browser asks for the microphone when recognition starts. `install()` needs a user gesture, so it's called from the mic tap.
- If permission is denied, the user gets "Allow the microphone in Settings, then try again."

## Privacy guarantees

- No audio and no transcript leaves the device for recognition on any platform. Network recognition is never requested, and nothing falls back to it.
- The app sends no audio or transcripts anywhere and records no telemetry about them. The transcript stays in local React state and the text box until the user confirms a draft.
- One network use remains, and it carries no audio: the speech **model** download (Android model, Chrome language pack) is done by the OS or browser from Google.
- What these guarantees rest on: the OS and browser honouring their on-device flags (`SFSpeechRecognitionRequest.requiresOnDeviceRecognition`, `createOnDeviceSpeechRecognizer`, `processLocally`). That is the platforms' documented contract. We haven't measured it.

## Languages

- English (`en-US`) now.
- Nepali (`ne-NP`) isn't verified. Whether Apple, Android System Intelligence or Chrome offer an on-device Nepali model is unknown. To try it, pass `'ne-NP'` instead of the `LOCALE` constant in `VoiceInput.tsx`. The adapter will refuse with a message if the model isn't available. The parser already reads romanised Nepali-English; Devanagari text is not handled.
- A whisper.cpp WebAssembly engine for browsers without on-device Web Speech is planned for later. It isn't built.

## Needs manual testing on real devices

Nothing here has run on a device or in a browser yet. The verified parts are type-checking, lint, the import boundaries and the unit tests for `support.ts`. To check:

1. iPhone, en-US: the mic starts, interim text appears, the draft is filled after a pause or a tap on stop.
2. iPhone in airplane mode: recognition still works, which shows it runs on the device.
3. iPhone with a device language that has no on-device model: check the message.
4. Android 13/14 Pixel with the English model downloaded: works, including in airplane mode.
5. Android 13+ without the model: check the download message and that the Settings path is right.
6. A Samsung or other non-Google Android 13+ phone: see what `supportsOnDeviceRecognition()` and `installedLocales` report.
7. Android 12: refused with the "Android 13" message.
8. Desktop Chrome (recent): first tap downloads the pack, then recognition works, including offline once installed.
9. Safari and Firefox: "not available in this browser yet".
10. Leave the AI screen while listening: the mic stops (no recording indicator), and no draft appears later.
11. Double-tap the mic: only one session starts.

## Troubleshooting

- **"Voice input needs the installed app"**: Expo Go doesn't include expo-speech-recognition. Use a development or release build.
- **Android says to download the model, but it's downloaded**: open Android System Intelligence → On-device speech recognition and check that "English (US)" is listed. Some phones only provide on-device speech through another vendor service, which this build doesn't use on purpose.
- **Android "Couldn't hear that"**: the README for expo-speech-recognition reports that on-device recognition can end with `no-speech` when the model is missing. Check the model.
- **iOS "isn't available for this language"**: Settings → General → Keyboard → Dictation languages. Make sure English (US) is enabled so its on-device model downloads.
- **Chrome "not available in this browser yet"**: update Chrome. On-device Web Speech is desktop-only so far, and Chrome on Android and iOS isn't covered. You can see the installed pack in `chrome://components` ("SODA en-US").
- **Chrome "Tap the mic again to download the speech pack"**: the browser didn't treat the download as user-initiated. Tapping again starts it.
