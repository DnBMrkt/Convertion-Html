# HTML2VIDEO STUDIO 1.1.0

A hybrid HTML-animation-to-video converter. The browser app is served by the same Node.js service as the optional cloud renderer. The original interface is retained.

## What is actually implemented

### Local rendering (browser / Android Chrome)
- Requires a secure context (HTTPS or localhost), `MediaRecorder`, a supported WebM codec, and at least one live HTML Canvas.
- Composites visible Canvas elements in DOM order and their approximate on-screen positions into one output Canvas, then captures it with `captureStream()` + `MediaRecorder`.
- Attempts to capture Web Audio output by tapping Web Audio graph connections and HTML media element `captureStream()` tracks.
- Supports WebM VP8/VP9 only. MP4 is not falsely advertised as a local format.
- Resolution, aspect ratio, frame rate, bitrate and duration are applied to the local compositor/recorder.
- Does **not** capture ordinary DOM text, CSS-only animation, SVG elements outside a Canvas, or arbitrary WebGL/DOM overlays as a complete page composition. Use Cloud Rendering for those projects.
- Audio capture is browser-dependent. AudioContext autoplay restrictions may require the user to tap Play inside the preview before starting the render. The monitor reports whether audio tracks were detected.

### Cloud rendering (self-hosted Node.js + Playwright + Chromium + FFmpeg)
- Opens the uploaded entry HTML in Chromium and records the full browser viewport, including DOM, CSS, SVG and Canvas.
- Re-encodes the browser recording to H.264/AAC MP4, VP8/Opus WebM or VP9/Opus WebM.
- Mixes up to two uploaded audio tracks (narration and music) with independent volume settings.
- Validates the resulting file with `ffprobe` before the job is marked completed.
- Default limits: 50 MB total upload, 120 seconds per cloud job, 4K maximum output dimensions. Limits can be adjusted with environment variables, but higher settings require more memory/CPU.
- Project network requests are blocked by default. Projects relying on remote CDNs, APIs, remote fonts, or online assets may need to be packaged with their dependencies or intentionally run in a separately secured environment.
- **Important audio limit:** Playwright's built-in video recording records the browser viewport, not the browser's internal audio mix. Cloud mode mixes audio files explicitly uploaded in the Audio Tracks panel. Audio generated internally by the HTML project is not automatically captured by cloud mode.

## Install / run on a server

Requirements:
- Node.js 20+
- FFmpeg and FFprobe available in `PATH`
- Playwright Chromium and its Linux dependencies

```bash
npm install
npx playwright install chromium
# Install ffmpeg/ffprobe using your server's package manager
npm start
```

Open `http://localhost:3000`. The server also serves the frontend, so the browser app and API can use the same origin.

### Docker (recommended for cloud rendering)

The included Dockerfile uses the matching Playwright Chromium image and installs FFmpeg/FFprobe.

```bash
docker build -t html2video-studio .
docker run --rm -p 3000:3000 \
  --memory=4g --cpus=2 --pids-limit=256 \
  -e PORT=3000 \
  -e MAX_UPLOAD_BYTES=52428800 \
  html2video-studio
```

The health endpoint `/api/health` checks that FFmpeg, FFprobe and the Playwright Chromium executable are present. A degraded server is not reported as connected.

### Environment variables

| Variable | Default | Purpose |
|---|---:|---|
| `PORT` | `3000` | HTTP port |
| `MAX_UPLOAD_BYTES` | `52428800` | Total uploaded project + audio size |
| `ALLOWED_ORIGINS` | empty | Comma-separated CORS allowlist for a separately hosted frontend |
| `FFMPEG_PATH` | `ffmpeg` | FFmpeg executable |
| `FFPROBE_PATH` | `ffprobe` | FFprobe executable |
| `JOB_TTL_MS` | `3600000` | Time before completed/old job files are cleaned up |

Do not expose the service as a public multi-tenant renderer without authentication, per-user quotas, rate limiting, strict job isolation and an infrastructure-level sandbox. Uploaded HTML is untrusted executable code. The Dockerfile is a starting isolation boundary, not a complete security sandbox.

## Android-only use (no laptop or PC required)

You do **not** need to install Node.js or FFmpeg on your Android phone. Use the phone's browser to access the hosted app.

1. Download the project ZIP from this chat to your phone's Downloads folder.
2. To make Cloud Rendering available, deploy this project to a server that supports the included Dockerfile. This is a one-time cloud setup; it is not run on your phone.
3. A phone-only deployment route is to use GitHub in Chrome plus a browser-based development workspace such as GitHub Codespaces:
   - Create a GitHub repository using Chrome.
   - Upload the ZIP file to the repository.
   - Open a Codespace for that repository, use its terminal to extract the ZIP, move the `html2video-studio` contents to the repository root, then commit and push the extracted source.
   - On a Docker-capable hosting provider, create a Web Service from that GitHub repository and select Dockerfile deployment. The service must have enough memory for Chromium and FFmpeg; a small free/static-only service is not sufficient for this Docker renderer.
   - Wait for `/api/health` to report `status: ok`.
4. Open the deployed HTTPS URL on Android Chrome. The frontend is served by the same service as the rendering API.
5. Import an HTML file or ZIP, wait for Preview, then select:
   - **Local + WebM** for Canvas-based projects and shorter renders.
   - **Cloud + MP4/WebM** for full-page DOM/CSS/SVG projects and uploaded narration/music.
6. Keep Chrome in the foreground during local rendering. Android may pause timers, animation frames or MediaRecorder when the tab is backgrounded or the phone enters power-saving mode.
7. Download the video and verify playback before deleting the source project.

If you only open the ZIP or `index.html` directly from Downloads, browser security rules may prevent ES modules, object URLs or MediaRecorder from working. Use the deployed HTTPS address.

## Security and compatibility notes
- ZIP parsing supports ordinary ZIP stored and DEFLATE entries. Encrypted ZIPs, ZIP64 and uncommon compression methods are not supported.
- External network requests in the cloud browser are blocked by default to reduce SSRF/data-exfiltration risk.
- The browser preview uses a sandboxed iframe. It is a preview isolation measure, not a guarantee that untrusted HTML is harmless.
- 4K, 1440p, long duration and 60 FPS require substantial device/server memory and CPU. A mobile browser may be killed by Android under memory pressure.
- CSS/DOM-only and SVG-only projects should use Cloud Rendering. Local mode is a Canvas compositor, not a full browser screen recorder.

## Tests

```bash
npm test
```

The automated tests cover path traversal and FFmpeg encoding/output validation when FFmpeg is installed. Real Android device tests are still required for device-specific `MediaRecorder`, Web Audio capture, memory limits, background-tab behavior and file downloads.
