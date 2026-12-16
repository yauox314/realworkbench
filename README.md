# RealmWorkbench — AI App Studio, Self-Healing Verifier & Auto-UI for Gno.land (`onyx-1`)

**RealmWorkbench** is an AI-powered no-code/low-code workbench and verification studio built specifically for **Gno.land (`onyx-1` / Gno 0.9)**. Describe a dApp or smart contract in plain language, generate idiomatic Onyx-compatible Gno code + unit tests, automatically compile and self-heal failures inside a real `gno test` Docker runner, preview live `gnoweb` `Render()` Markdown/SVG output, explore any deployed realm with generated Auto-UI forms, and launch directly to Onyx via **Adena Wallet** with built-in **`status=inert` detection**.

---

## Live Deployment & On-Chain Proof (`onyx-1`)

| Resource | Status | Live URL |
| :--- | :---: | :--- |
| **Web Studio (Vercel)** | `LIVE` | https://realworkbench.vercel.app/ |
| **Gno Verify Runner (Cloud Run `us-east1`)** | `LIVE` | https://realmworkbench-runner-758774032085.us-east1.run.app/health |
| **GitHub Repository** | `PUBLIC` | https://github.com/yauox314/realworkbench |
| **On-Chain `p/blueprint` (`onyx-1`, block `1874146`)** | `LIVE` | https://onyx.testnets.gno.land/p/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/blueprint |
| **On-Chain `r/registry` (`onyx-1`, block `1874151`)** | `LIVE` | https://onyx.testnets.gno.land/r/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/registry |
| **On-Chain `r/demo_guestbook` (`onyx-1`, block `1874155`)** | `LIVE` | https://onyx.testnets.gno.land/r/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/demo_guestbook |

---

## Why RealmWorkbench?

Building on Gno.land has a steep initial learning curve for newcomers and hackathon builders:
1. **Stale AI training data:** General LLMs frequently emit deprecated `std.*` APIs (`std.PrevRealm`, `std.GetBanker`, 1-arg `NewBanker`, `runtime.CurrentRealm()`, Go `fmt`/`os`, or non-deterministic map iteration) that fail on **Onyx (`gno 0.9`)**.
2. **Slow feedback loop:** Non-technical creators and frontend devs must install Go, build `gno`, set up `gnomod.toml`, write `testing.SetRealm` / `testing.SetOriginSend` harnesses, and interpret `vm.InvalidPkgPathError` or `status=inert` on deploy.

**RealmWorkbench solves both:** It combines a curated **Onyx 2026 Skills Pack** with a **real `gno test` verification tool loop** so the AI sees exact compiler/test errors and repairs its own code before rendering the live app preview in the browser.

---

## Production Architecture

```text
+------------------------------------------------------------------------------+
|  1. WEB STUDIO (Next.js App Router on Vercel · EN/한국어 i18n · Adena Wallet) |
|     • Prompt-First Hero Home & Multi-Project / Multi-Thread Workspace        |
|     • AI Builder (Plan / Build Modes, Self-Healing Tool Loop)                |
|     • Live GnoVM Render() Markdown/SVG Preview & Code + ZIP Export           |
|     • Dev Tools: Live Onyx Explorer (Auto-UI), Activity Tracer, Templates    |
+---------------+-------------------------------+------------------------------+
                | Streaming + Tools             | ABCI JSON-RPC & Adena Tx
                v                               v
+-------------------------------+   +------------------------------------------+
| 2. AI AGENT HARNESS           |   | 3. GNO.LAND ONYX TESTNET (onyx-1)        |
|    (Vercel AI SDK)            |   |    https://rpc.onyx.testnets.gno.land    |
|    • Onyx 2026 Scope Guard    |   |    • p/.../blueprint (validators + SVG)  |
|    • Modular skills/*.md Pack |   |    • r/.../registry  (on-chain catalog)  |
|    • Dynamic Model Discovery  |   |    • r/.../demo_guestbook (live dApp)    |
|      + 404/429 Auto Failover  |   +------------------------------------------+
|    • Tiered Quota + BYOK      |
+---------------+---------------+
                | HTTPS POST + X-Runner-Secret
                v
+----------------------------------------------+
| 4. GNO VERIFY RUNNER (Google Cloud Run)      |
|    • Go Microservice + Official gno Binary   |
|    • POST /verify  -> gno test -v .          |
|    • POST /preview -> gno Render(path)       |
|    • 401 Auth Guard + Concurrency Semaphore  |
+----------------------------------------------+
```

---

## Key Features

1. **Prompt-First Multi-Project Workspace & Bilingual UI (`EN | 한국어`):**
   - Start from plain-language ideas on the Hero Home (Guestbook, Savings Time-Vault, Team Poll, or custom prompts), switch cleanly between independent project threads (`localStorage`-persisted), rename/delete projects, and toggle English or Korean UI at any time.
2. **Onyx 2026 Scoped AI Architect (Plan & Build Modes):**
   - Enforces current **Onyx / Gno 0.9** rules via `studio/skills/` (`00-core-guardrails.md` through `04-golden-examples.md`): `gnomod.toml`, `chain/runtime`, `chain/runtime/unsafe` (`unsafe.OriginSend()` + `AssertOriginCall()` + `IsUserCall()`), 2-arg `banker.NewBanker(bt, cur)`, `cur realm` crossing functions, `address` type safety, and CSP-safe base64 SVG rendering.
   - Features **Dynamic Model Discovery + automatic 404/429 failover**, **Gemini `thoughtSignature` preservation**, and supports both **Demo Mode** (tiered daily limits: Guest `5/day`, Connected Adena Wallet `20/day`, burst cooldown) and **BYOK** (bring your own Gemini, Anthropic Claude, or OpenAI key stored only in browser `localStorage` for unlimited runs).
3. **Self-Healing `gno test` & Live `gnoweb` Preview Runner (`runner/`):**
   - Isolated Go microservice on Google Cloud Run (`us-east1`) executes real `gno test -v .` and `Render()` evaluations under strict per-job timeouts and concurrency caps (`RUNNER_MAX_CONCURRENT`).
   - Protected by `X-Runner-Secret` authentication (unauthenticated `/verify` and `/preview` calls return `401 Unauthorized`). Degrades gracefully to TypeScript static guardrails (`static-fallback`) if offline.
4. **Live Onyx Explorer, Auto-UI & Network Activity Tracer:**
   - Queries `vm/qfuncs`, `vm/qrender`, `vm/qeval`, and `vm/qpkgmeta_json` on `https://rpc.onyx.testnets.gno.land:443`.
   - Automatically builds interactive transaction forms wired to Adena Wallet (`/vm.m_call`) and logs every ABCI query, runner job, and wallet signature in the **Activity Tracer**.
5. **1-Click Adena Deployment with MemPackage Sorting & `inert` Guard:**
   - Automatically sorts deployable `package.files` strictly in ASCII order (`a.name < b.name`), strips test files (`*_test.gno` / `*_filetest.gno`), configures `max_deposit`, broadcasts `/vm.m_addpkg` via Adena Wallet, and polls `vm/qpkgmeta_json` post-deploy to detect `status=inert`.
6. **Verified On-Chain Gno Core (`gno/` — 9/9 Unit Tests Passing):**
   - `gno/p/blueprint`: Validation helpers (`ValidateSlug`, `ValidatePkgPath`, `ValidateBlueprint`, `ValidateReceipt`) and CSP-safe base64 SVG status/telemetry generators (`4/4` tests).
   - `gno/r/realmworkbench`: Stateful blueprint catalog & deployment verification registry with `StatsJSON()` and `Render()` sub-routes (`4/4` tests).
   - `gno/r/demo_guestbook`: Cross-package consumer realm importing `p/blueprint` (`1/1` test).

---

## 3-Minute Judge Verification Guide (No Local Setup Required)

1. **Open Live Studio:** Visit https://realworkbench.vercel.app/. Optionally switch `EN | 한국어` in the top bar.
2. **Generate & Self-Heal an App:** Click **Community Guestbook** or **Savings Time-Vault** (or type any prompt in plain words). Watch the AI Builder call `load_gno_skill` and `verify_gno_package` (real `gno test` on Cloud Run), then automatically display the **Live App Preview** rendered by GnoVM.
3. **Inspect Code & Run Verify:** Switch the segmented control from **Preview** to **Code**, inspect the generated `gnomod.toml`, `*.gno`, and `*_test.gno` files, click **Verify** to re-run `gno test`, or **Export ZIP** to download the package.
4. **Explore Live Onyx Realms & Registry:** Open **Dev Tools → Explore** (auto-loads `gno.land/r/sys/users`, or enter `gno.land/r/g1j46hhu72j644zqayhw4g7gz3g72afnm78ts8ku/registry`), then check **Dev Tools → Templates** (`LIVE ONYX` synced from `StatsJSON()`) and **Dev Tools → Activity** for full RPC/Runner latency traces.
5. **Optional On-Chain Launch:** Connect **Adena Wallet** on `onyx-1` to unlock `20/day` wallet quota and test **Launch App** (`/vm.m_addpkg`).

---

## Local Development

### Option 1: Full Stack with Docker Compose (Studio + Real `gno` Runner)

```bash
cp .env.example .env
# Optionally set GEMINI_API_KEY=... and RUNNER_SHARED_SECRET=... inside .env
docker compose up --build
```
- Studio UI: `http://localhost:3010`
- Gno Verify Runner healthcheck: `http://localhost:8080/health`

Optional local `gnodev` chain node:
```bash
docker compose --profile local-chain up
```

### Option 2: Studio Only (Next.js Standalone Dev)

```bash
cd studio
npm install
npm run dev
```
Open `http://localhost:3000`. Without the Go runner container, verification uses the built-in Onyx 2026 TypeScript static guardrail engine (`static-fallback`), while live Onyx RPC inspection, Auto-UI, AI Architect, and Adena deployment work immediately.

---

## Production Deployment Architecture (Zero-Cost Cloud Run + Vercel)

- **`runner/` on Google Cloud Run (`us-east1`):** Built from `/runner/Dockerfile`, `512 MiB` / `1 CPU`, `Request-based` billing (`min=0`, `max=2`, concurrency `4`, timeout `30s`), secured with `RUNNER_SHARED_SECRET`.
- **`studio/` on Vercel (Hobby Tier):** Root Directory set to `studio`, `outputFileTracingIncludes` bundles `skills/**/*` into `/api/agent`, connected to Cloud Run via `GNO_RUNNER_URL` and `RUNNER_SHARED_SECRET`.

---

## Deploying the Core Gno Realms Under Your Own Namespace

1. Update the namespace across `gno/`, `.env.example`, `docker-compose.yml`, and Studio defaults:
   ```bash
   node scripts/set-namespace.mjs <your_g1_address>
   ```
2. Run the cross-package `gno test` suite via the runner image:
   ```bash
   docker run --rm -v "$(pwd)/gno:/work" -w /work hackathon-runner:latest gno test -v ./...
   ```
3. Fund your address on [faucet.gno.land](https://faucet.gno.land) (`onyx-1`) and deploy in order (`p/blueprint` → `r/realmworkbench` → `r/demo_guestbook`), verifying each lands in `status="live"` via `vm/qpkgmeta_json`.
