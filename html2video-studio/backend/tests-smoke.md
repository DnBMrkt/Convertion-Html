# Manual smoke-test checklist — pending real-device verification

Automated FFmpeg/path tests are separate from this manual matrix. Mark a row only after testing on the target browser/device.

| Case | Preview | Render | Audio sync | Output playback | Status |
|---|---|---|---|---|---|
| 1. Single-file HTML / simple animation | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 2. CSS keyframes animation (Cloud) | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 3. JavaScript requestAnimationFrame (Canvas) | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 4. Canvas 2D animation | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 5. Multiple Canvas layers (Local) | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 6. SVG animation (Cloud) | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 7. DOM/CSS filters, shadows and positioned elements (Cloud) | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 8. Embedded MP3 element (Local) | ☐ | ☐ | ☐ | ☐ | NOT RUN |
| 9. Base64 audio (Local) | ☐ | ☐ | ☐ | ☐ | NOT RUN |
| 10. Web Audio API / AudioContext (Local) | ☐ | ☐ | ☐ | ☐ | NOT RUN |
| 11. Animation + uploaded narration/music (Cloud) | ☐ | ☐ | ☐ | ☐ | NOT RUN |
| 12. 120-second cloud render | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 13. 1440p / 4K / 60 FPS cloud stress test | ☐ | ☐ | N/A | ☐ | NOT RUN |
| 14. Android Chrome: upload, preview, render and download | ☐ | ☐ | ☐ | ☐ | NOT RUN |

Security checks already automated:
- [x] ZIP/entry traversal rejection tests.
- [x] FFmpeg MP4/WebM VP8/WebM VP9 output validation.
- [x] Uploaded audio mix produces a validated audio stream.
