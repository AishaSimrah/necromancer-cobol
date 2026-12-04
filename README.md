# Necromancer

> Resurrection you can prove. Legacy code never dies; Necromancer raises it from the dead and proves the resurrection is faithful.

**Live demo:** https://necromancer-cobol.onrender.com
(Free hosting sleeps when idle, so the first load can take about 50 seconds. The page says "Waking the crypt…" while it wakes.)

**Demo video:** https://youtu.be/_D0sN-hobdo

Kiroween 2026 entry, **Resurrection** category. Built with [Kiro](https://kiro.dev).

## What it does

Necromancer shows a COBOL program next to a TypeScript translation, then **proves** whether the two behave the same. It compiles and runs the real COBOL program (GnuCOBOL 3.1.2, the "oracle") and the translation on generated inputs, using property-based testing (fast-check). It then shows a match score and every input where the two disagree.

Pick a sample (Interest, Payroll or Tax) and a translation (correct, subtle or naive), press **Summon**, and watch the ritual run:

- **correct**: matches the real COBOL on every input.
- **subtle**: looks right, but breaks on edge cases such as per-year rounding and silent field overflow.
- **naive**: the translation most people would write; it fails on many inputs.

The score only appears after a real, complete run. If a run is interrupted, you get an "Interrupted, not a verdict" screen instead of a score.

## Why not just translate?

Translating COBOL is the easy part. Knowing the translation is faithful is the hard part, because COBOL has fixed-point money (`PIC 9(7)V99`), silent truncation and overflow, and rounding rules that differ from JavaScript floats. A translation can pass a handful of hand-written examples and still be wrong on real data. Necromancer does not ask you to trust the translation: it runs the original program and compares.

Example: for the interest sample, a naive translation prints `e+110` where the real COBOL prints `2414267.38`. A few spot checks would never find that.

## Samples only, by design

The public site runs only the bundled sample programs. There is no upload. Compiling and running arbitrary code from strangers on a free server would be unsafe, so each run uses only sample programs that were verified in advance. To try your own program, see "Add your own sample" below.

## Cost-free by design

No paid LLM API is used. The translations were generated with Kiro ahead of time and committed to the repo, and each was verified against the real COBOL. The app is hosted on Render's free tier.

## Run it locally

You need Docker.

```bash
docker build -f Dockerfile.app -t necromancer-app .
docker run --rm --tmpfs /tmp -p 8088:10000 --name necro-ui necromancer-app
```

Then open http://localhost:8088.

To work on the code:

```bash
npm install
npm run typecheck
npm run lint
npx vitest --run
```

To run the COBOL samples directly (needs GnuCOBOL, or use WSL on Windows):

```bash
./scripts/run-samples.sh
```

Compare the output with `cobol-samples/EXPECTED.md`.

## Add your own sample

1. Put your `.cbl` file in `cobol-samples/` and record its expected output in `cobol-samples/EXPECTED.md`.
2. Add a TypeScript translation (and, if you like, wrong variants) in the translator folder.
3. Register the sample in the sample catalog.
4. Run `npx vitest --run` and the sample script to check that the translation matches the real COBOL.
5. Rebuild the image.

## How it is built

- **Oracle:** the real GnuCOBOL compiler and runtime in a container, run as a non-root user.
- **Equivalence engine:** generates inputs with fast-check, runs both programs, and classifies each case as matched, mismatched or inconclusive.
- **Server:** a plain Node HTTP server that streams progress as NDJSON, runs one proof at a time, enforces a time budget, and serves the static front end.
- **Front end:** plain TypeScript bundled with esbuild, with no framework, no inline script or style, and decorations as same-origin SVG files.
- **Tests:** unit and property-based tests, plus real-oracle integration tests and a built-image check.

## Built with Kiro

Everything was built spec-first in Kiro. The `.kiro` folder is committed:

- **Specs:** five specs (oracle runner, sample catalog, equivalence engine, server, front end), each with requirements, design and tasks.
- **Steering:** project steering files for product, tech, structure and the spooky theme.
- **Hooks:** *Frontend guard* checks front-end files against our rules after the agent finishes; *Task verifier* runs typecheck, lint and the full test suite after each spec task.
- **Property-based testing:** the core correctness properties of the engine and the front end are property tests.
- **Custom agent:** *cobol-reviewer*, a read-only reviewer that lists the traps in a COBOL sample (rounding, truncation, overflow) with verified line numbers. See `.kiro/agents/cobol-reviewer.md`.

The full story, with credits and what worked and what didn't, is in `docs/kiro-log.md`.

## License

MIT. See `LICENSE`.
