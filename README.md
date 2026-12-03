# Keypad Lab

A local Next.js workbench for running LC-3 assembly against a musical keypad and piezo buzzer. The flat keypad and speaker illustrations are drawn with CSS and inline SVG. Reference PDFs and the photograph are never served by the app.

## Run locally

Requires Node.js 22.18+ (Node 24 LTS recommended) and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The editor starts blank and no program is loaded. Write or upload your own `.asm` file, select **Assemble & load**, and then **Run**. Audio starts after a user gesture; use the audio button to enable, mute, or unmute it. The volume starts low.

```sh
npm test               # Engine / assembler / audio tests, no external runner
npm run typecheck     # TypeScript checks
npm run build         # Production static export to out/
```

## Using the workbench

Edit the source or upload an `.asm` file, then select **Assemble & load**. Assembly errors leave the previous program intact. The editor saves student source locally; restored source must be assembled before it can run. Legacy storage from earlier instructor/demo versions is not restored. No sample solution or preassembled program is bundled. Download saves the current editor text.

Use **Pause**, **Step**, **Next**, and **Reset** to inspect execution. **Next** advances one instruction, or steps over a `JSR`/`JSRR` call until it returns. Reset restores the last loaded image. A key pressed while paused remains in KPDR until the next instruction executes or the program is reset. Click line numbers to toggle source breakpoints. Register, PC, and memory values can be edited while paused; enter hexadecimal (`x3000`) or decimal (`#440`) values. Memory search and paging cover all 65,536 words.

## Machine and devices

The engine supports LC-3 user instructions, branches and aliases, standard assembly directives, and host implementations of GETC, OUT, PUTS, IN, PUTSP, and HALT. Console traps are implemented in the engine, but the workbench has no console input/output interface. HALT prints a message to the engine output. RTI, supervisor mode, interrupts, and custom trap handlers produce errors rather than pretending to execute. The assembler uses the second-edition LC-3 convention that LEA updates condition codes.

| Device | Address | Behavior |
| --- | --- | --- |
| KPDR | x4400 | ASCII key; zero on release unless pressed while paused, when it remains until execution advances or reset |
| KPSR | x4402 | Milliseconds held; zero on release unless pressed while paused, when it remains until execution advances or reset |
| FGDR | x4408 | Output frequency in Hz |
| FGCR | x440A | Nonzero enables output |
| GLCR | x4600 | Elapsed running milliseconds, wrapping at 65,536 |

The newest press replaces the previous one. Input registers are read-only to program stores. Execution uses a fixed instruction rate. Both timers wrap at 16 bits and freeze during pause and stepping. This is an instruction-level model, not a cycle-accurate hardware implementation. Pause, HALT, faults, and backgrounding silence audio while preserving output registers. Backgrounding pauses execution; lost focus releases held keys unless they were latched while paused. Programs may wait for console input, but the workbench has no console interface. Invalid or above-Nyquist audio frequencies are silent.

The assignment’s nine frequencies are 440, 466, 493, 523, 554, 587, 622, 698, and 783 Hz. Device behavior includes the extra timer registers in the extended handout. No dedicated recording interface is included.

## Browser tests

Playwright tests are isolated so normal app installation and engine tests do not require browser downloads.

```sh
npm --prefix tests/e2e install
cd tests/e2e
npx playwright install chromium
cd ../..
npm run test:e2e
```

The suite starts the development server and checks blank startup, breakpoints, stepping, error recovery, the removed console interface, uploads, backgrounding, and desktop/mobile overflow. Browser tests require registry access during setup. Also manually check the keypad and buzzer appearance, hold/release with touch and mouse, and audible tones with mute and volume controls.

## Organization

- `app/`: responsive workbench UI and CSS/SVG device controls.
- `lib/`: pure assembler and CPU, typed worker protocol, execution worker and Web Audio adapter.
- `tests/`: automated engine tests and optional browser suite.

No backend, external services, account, or deployment is required. Runtime source and execution remain in the browser. Dependencies are pinned in the root lockfile.

## Specification and design references

The interface follows LC-3 Explorer’s compact editor/table approach without copying its source. See [LC-3 compatibility](docs/lc3-compatibility.md) for specification sources, deliberate edition differences, host-service limits, and the optional comparison command.

The optional release regression uses a locally supplied, git-ignored `test.asm`. It is skipped when that file is absent; no instructor solution is shipped with the app.

## Deploy to Vercel

From the repository root:

```sh
npx vercel@latest login
npx vercel@latest --prod
```

Complete sign-in in your browser. During setup, create a new project in your account, use `./` as the directory, and accept the detected Next.js settings. No environment variables are required. The CLI prints the deployment URL when complete. Future updates use the same production command.

`.vercelignore` uploads only application source and build inputs. Instructor `test.asm`, tests, reference PDFs/images, and local configuration folders are excluded. `.vercel/` remains git-ignored. If future features add a `public/` asset directory or additional build configuration, update the deployment allowlist deliberately.
