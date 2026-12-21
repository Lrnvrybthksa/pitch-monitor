# pitch-monitor
## Tests

The app is just `index.html` and needs no build. The checks in `tests/` load the real code out of it:

- `tests/engine.test.js`: the live pitch finder gets the right notes, its fast FFT maths equals the plain version, silence stays silent.
- `tests/songs.test.js`: uploaded-song analysis finds the right notes on made-up songs with a known melody (voice only, with a band, a phone recording...), with pass marks just under today's scores.
- `tests/browser.test.js`: the app in a real browser: hears a sung A3, screens switch, an uploaded song is charted, Compare lines up a cover and plays smoothly, no page errors.
- `tests/mp3.test.js`: MP3 export made in pieces on several cores joins seamlessly (same length and sound as one long encode) and is faster.

Run them with Node 18 or newer:

```
npm test                 # everything (about 30 s)
npm run test:engine      # without a browser
npm run speed            # speed report: processor use and smoothness with the CPU slowed 4x
```

The browser test needs Playwright (`npm install --no-save playwright && npx playwright install chromium`) and is skipped without it. GitHub runs all of it on every push (`.github/workflows/tests.yml`).

## Credits

- **AI vocal splitter** (optional, Song → "Finding the singer in a full song"): [Spleeter](https://github.com/deezer/spleeter) 2-stem vocals model by Deezer (MIT licence), converted to ONNX by the [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) project and downloaded from Hugging Face on first use; runs in the browser with [onnxruntime-web](https://github.com/microsoft/onnxruntime) (MIT licence), loaded from jsDelivr.
- **MP3 encoder**: wasm-media-encoders (MIT licence), see `lib/`.
