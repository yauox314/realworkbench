# RealmWorkbench — AI Studio, Self-Healing Verifier & Auto-UI for Gno.land (`onyx-1`)

**RealmWorkbench** is an AI-powered development workbench and verification studio built specifically for **Gno.land (`onyx-1` / Gno 0.9)**. Describe a realm or dApp in plain English (or Korean UI), generate idiomatic Onyx-compatible Gno code + unit tests, automatically verify and self-heal compiler/test failures via a real `gno test` Docker runner, preview `gnoweb` `Render()` Markdown/SVG output live, inspect any deployed realm on Onyx with generated Auto-UI forms, and deploy directly via **Adena Wallet** with built-in **`status=inert` detection**.

---

## Architecture

```text
+-----------------------------------------------------------------------------+
|  1. WEB STUDIO (Next.js App Router + Tailwind + EN/KO i18n + Adena Wallet)  |
|     • AI Architect (Plan / Build modes, Self-Healing Tool Loop)             |
|     • Code & Verify Editor + Static Onyx 2026 Guardrails + ZIP Export       |
|     • Live gnoweb Render() Markdown/SVG Preview                             |
|     • Onyx Realm Inspector & Auto-UI + Live ABCI RPC / Wallet Tracer        |
+---------------+------------------------------+------------------------------+
                | Streaming + Tools            | ABCI JSON-RPC & Adena Tx
                v                              v
+-------------------------------+  +------------------------------------------+
| 2. AI AGENT HARNESS           |  | 3. GNO.LAND ONYX TESTNET (onyx-1)        |
|    (Vercel AI SDK)            |  |    • gno/p/blueprint                     |
|    • Scope Guardrails         |  |      (validators + CSP-safe SVG badges)  |
|    • Modular Gno Skills Pack  |  |    • gno/r/realmworkbench                |
|    • Onyx RPC Tools           |  |      (Blueprint & Receipt Registry)      |
|    • Gemini / Claude / OpenAI |  |    • gno/r/demo_guestbook                |
+---------------+---------------+  +------------------------------------------+
                | HTTP JSON
                v
+-------------------------------+
| 4. GNO VERIFY RUNNER (Docker) |
|    • POST /verify  (gno test) |
|    • POST /preview (Render()) |
+-------------------------------+
```

---

## Key Features

1. **Onyx-Scoped AI Architect (Plan & Build Modes):**
   - Built on a modular `studio/skills/` knowledge pack covering Onyx 2026 standards (`gnomod.toml`, `chain/runtime`, `cur realm` crossing functions, `chain/banker`, `gnoweb` `Render(path)` + CSP-safe base64 SVG).
   - Actively blocks legacy `std.*` APIs (`std.PrevRealm`, `std.GetOrigCaller`) and unavailable Go stdlib imports (`fmt`, `os`, `net/http`).
   - Supports **Demo Mode** (server-side key with per-IP daily quota) and **BYOK** (Gemini, Anthropic Claude, or OpenAI stored only in browser `localStorage`).
2. **Self-Healing `gno test` Verification Loop:**
   - Isolated Go microservice (`runner/`) executes real `gno test -v .` and `Render()` previews with strict timeouts and file limits.
   - When `runner` is offline, the Studio degrades gracefully to TypeScript static guardrails (`static-fallback`).
3. **Live Onyx Inspector, Auto-UI & ABCI RPC Tracer:**
   - Queries `vm/qfuncs`, `vm/qrender`, and `vm/qpkgmeta_json` on `https://rpc.onyx.testnets.gno.land:443`.
   - Automatically generates interactive function forms wired to Adena Wallet (`/vm.m_call`) and logs every RPC/wallet call in the **RPC Tracer**.
4. **1-Click Adena Deployment with `inert` Guard:**
   - Broadcasts `/vm.m_addpkg` directly from the browser and checks `vm/qpkgmeta_json` post-deploy to warn builders immediately if a package lands in `status=inert` on `onyx-1`.
5. **On-Chain Gno Core (`gno/`):**
   - `gno/p/blueprint`: Reusable validation & CSP-safe SVG telemetry library.
   - `gno/r/realmworkbench`: Stateful blueprint catalog & deployment verification registry.
   - `gno/r/demo_guestbook`: Cross-package consumer realm importing `blueprint`.
6. **Bilingual Studio UI:** Instant **`EN | 한국어`** language switcher in the header.

---

## Quick Start (Local Docker Compose)

### Prerequisites
- Docker & Docker Compose
- Optional for AI Demo Mode: a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) (or configure BYOK directly inside the Studio UI Settings modal).

### 1. Configure Environment
```bash
cp .env.example .env
# Optionally set GEMINI_API_KEY=... inside .env
```

### 2. Run Runner + Studio
```bash
docker compose up --build
```
- Studio UI: `http://localhost:3010`
- Gno Verify Runner healthcheck: `http://localhost:8080/health`

### Optional: Run Local `gnodev` Node
```bash
docker compose --profile local-chain up
```

---

## Running Studio Locally Without Docker (Next.js Only)

```bash
cd studio
npm install
npm run dev
```
Open `http://localhost:3000`. In this mode, `Verify` uses the built-in Onyx 2026 static guardrail engine (`static-fallback`), while live Onyx RPC inspection, Auto-UI, AI Architect, and Adena deployment work out of the box.

---

## Deploying the On-Chain Gno Realms to Onyx (`onyx-1`)

1. Set your Onyx bech32 address (`g1...`) across `gno/` and `.env.example`:
   ```bash
   node scripts/set-namespace.mjs <your_g1_address>
   ```
2. Fund your account with test GNOT from [faucet.gno.land](https://faucet.gno.land) (keep >= 10 GNOT to cover package activation deposits).
3. Deploy in order (`p/blueprint` -> `r/realmworkbench` -> `r/demo_guestbook`) using `gnokey` or the Studio Deploy modal, then verify each package is active (not `inert`):
   ```bash
   gnokey query vm/qpkgmeta_json -remote https://rpc.onyx.testnets.gno.land:443 -data "gno.land/r/<your_g1_address>/registry"
   ```

---

## 3-Minute Judge Verification Guide

1. **Open Studio:** Launch `http://localhost:3010` (when running via Docker Compose) or `http://localhost:3000` (standalone Next.js dev). Toggle `EN | 한국어` in the top bar.
2. **Test AI Architect (Build Mode):** Click the **Guestbook Realm** quick-start prompt (or enter any custom realm prompt). Observe `load_gno_skill` and `verify_gno_package` tool calls, then click **Load into Editor**.
3. **Verify & Preview:** Click **Run gno test** in **Code & Verify**, then switch to **gnoweb Preview** and click **Render Preview**.
4. **Inspect Live Onyx & Auto-UI:** Open **Auto-UI & Inspect**, query `gno.land/r/sys/users` (or your deployed realm), review the generated function forms and live `Render("")` output, and open **RPC Tracer** to inspect the decoded ABCI payloads.
