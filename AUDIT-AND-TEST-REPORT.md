# HTML2VIDEO STUDIO — Audit & Test Report 1.1.0

## Source audit

The supplied archive contained 32 entries: the frontend HTML/CSS/JavaScript, backend Express server, storage/job/renderer/FFmpeg modules, Dockerfile, package manifest and initial tests. The existing UI structure and stylesheets were retained.

## Root causes found and repaired

1. **Multer upload structure mismatch:** `upload.fields()` returns an object of arrays, but the server treated `req.files` as a flat array. Project and audio files are now read from their named fields.
2. **Project directory structure loss:** Multer path preservation is enabled so nested project resources can be written using their relative paths. Server-side path validation remains in place.
3. **Undefined FFmpeg audio variable:** the encoder referenced `audioInputs` without receiving it. The renderer now passes explicit audio input paths and volume settings.
4. **Audio input handling:** uploaded narration/music files are written into the isolated job directory, passed to FFmpeg, mixed, and verified with FFprobe.
5. **Cloud video validation:** FFmpeg output is checked for a decodable video stream, valid duration, dimensions and expected MP4 H.264 codec. Uploaded audio must produce an audio stream before the job can complete.
6. **Cloud completion state:** elapsed time is updated while rendering, and a job is marked completed only after encoding and validation.
7. **Health status:** `/api/health` checks FFmpeg, FFprobe and the Playwright Chromium executable instead of returning a hard-coded connected status.
8. **Local Canvas limitation:** the previous recorder selected only the largest Canvas. The preview recorder now composites visible Canvas elements using their viewport positions and z-index ordering.
9. **Local audio capture:** the preview now attempts to tap Web Audio graph output and HTML media element capture streams. The actual audio track count is reported in output metadata.
10. **Preview resource handling:** CSS files and common CSS `url()` / `@import` references are rewritten to local object URLs; preview handshake and runtime error reporting remain.
11. **Cloud browser resource loading:** cloud projects are served from an intercepted localhost origin instead of `file://`, allowing relative paths and ES module requests while continuing to block external network requests.
12. **Render monitor accuracy:** capture progress is tied to elapsed recording time and FFmpeg encoding progress is read from FFmpeg's progress stream.
13. **False completion risk:** export is not shown as complete until the browser can read the generated video metadata.
14. **History URL lifetime:** prior export download URLs are retained while their history entries exist.
15. **Settings mismatch:** 48 FPS, 4:3 and additional bitrate choices were added; same-origin server URL is prefilled when the app is served by the backend.

## Automated tests actually run

| Test | Result |
|---|---|
| JavaScript syntax check across frontend and backend files | PASS |
| Reject `../` entry traversal | PASS |
| Reject absolute entry path | PASS |
| Generate test video with FFmpeg | PASS |
| Encode MP4 H.264 and validate with FFprobe | PASS |
| Encode WebM VP8 + Opus and validate with FFprobe | PASS |
| Encode WebM VP9 + Opus and validate with FFprobe | PASS |
| Mix uploaded WAV audio and verify audio stream | PASS |
| Browser-based Playwright render from the complete application | NOT RUN |
| Android Chrome/WebView device testing | NOT RUN |
| Preview interaction and real project animation matrix | NOT RUN |
| Long-duration / 4K / 60 FPS device stress testing | NOT RUN |

The automated test command is `npm test`. The FFmpeg test skips itself when FFmpeg/FFprobe are not installed. Package installation for a full Playwright server integration run did not complete in this environment, so browser automation is explicitly marked NOT RUN.

## Remaining limitations — do not interpret as universal support

- Local mode records Canvas composition only. It does not reproduce the complete DOM/CSS/SVG page. Ordinary text and HTML overlays outside Canvas are not included.
- Local mode is WebM only. MP4 requires the cloud FFmpeg encoder.
- Local audio capture is best-effort and browser-dependent. Web Audio capture relies on intercepting `AudioNode.connect()` calls to the default AudioContext destination. Audio contexts created before the injected preview hook, custom audio routing, unsupported media capture, autoplay restrictions or browser changes can prevent capture.
- Cloud Playwright video recording captures the visual viewport. The cloud renderer explicitly mixes uploaded narration/music files, but does not automatically capture the HTML page's internal audio output.
- Cloud requests to external network hosts are blocked. Projects that depend on remote assets/APIs need a reviewed, secured network policy change or packaged local dependencies.
- Browser automation and Android hardware behavior were not verified in this environment. The ZIP is a repaired candidate with tested FFmpeg encoding, not a claim of 100% device compatibility.
- ZIP64, encrypted ZIPs and uncommon compression methods are unsupported.
- The cloud backend is intended for a private, single-owner deployment. Do not expose it as a public multi-tenant service without authentication, quotas, rate limits and stronger per-job isolation.

## Manual validation still required

Use `backend/tests-smoke.md` as the device test checklist. At minimum, validate a Canvas animation, multiple Canvas layers, CSS/DOM-only animation through Cloud, SVG through Cloud, relative ZIP assets, a project with Web Audio, uploaded narration/music, Android file download and output playback.
