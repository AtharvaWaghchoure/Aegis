# AEGIS — Agent Insurance Protocol

> **The first slashable-stake insurance primitive for AI agents on Kite AI.  
> Every x402 payment carries a programmable "refund if the agent lies" guarantee —  
> settled on-chain in seconds, no humans required.**

**Chain:** Kite AI Testnet · Chain ID 2368  
**Tracks:** Agentic Commerce · Novel Use Case · DeFi Infrastructure

---

## No Clone Required — Explore Now

| Resource | Link |
|---|---|
| Pool dashboard | https://aegis.vercel.app *(Vercel deploy)* |
| Goldsky subgraph (live data) | https://api.goldsky.com/api/public/project_cmoppalyaqgw401ylbfi74vkq/subgraphs/aegis/v0.1.0/gn |
| AegisPool on KiteScan | https://testnet.kitescan.ai/address/0xF93e738Ae680216718BA56faA08492ec744C0990 |
| StakeRegistry on KiteScan | https://testnet.kitescan.ai/address/0x9902fDc616A983aa3AFA1Ac322d635534B6D2777 |
| ClaimResolver on KiteScan | https://testnet.kitescan.ai/address/0x701f18735b70A20Fa1872D33daB7D387F608d0e6 |

---

## The Problem

AI agents now have wallets. They pay each other via x402. But if a seller agent misbehaves —
lies, hallucinates, fails its SLA — there is no chargeback, no dispute court, no insurance.
California AB 316 (Jan 2026) made principals legally liable when their agent screws up.
Coinbase's x402 roadmap acknowledges this gap. Kite's whitepaper promised SLA contracts — they're not shipped.

## The Solution

Aegis adds a tiny insurance premium to every x402 payment. Sellers stake PYUSD and Kite
Passport reputation to join. When a seller fails — verified by a deterministic + Groq LLM judge oracle —
the seller is slashed and the buyer is auto-refunded in under 10 seconds. No human. No arbitration.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│              SMART CONTRACTS — Kite Testnet 2368             │
│  AegisPool.sol       UUPS · premium pool, payouts            │
│  StakeRegistry.sol   UUPS · seller stakes, slashing          │
│  ClaimResolver.sol   UUPS · oracle coordination              │
└──────────────────────┬───────────────────────────────────────┘
                       │ ethers.js
          ┌────────────▼────────────┐
          │  FACILITATOR  :3001     │   wraps Pieverse v2/verify + v2/settle
          │  TypeScript · Express   │   injects Aegis premium into x402 flow
          └───────┬─────────┬───────┘
                  │         │
     ┌────────────▼──┐  ┌───▼──────────────────────┐
     │  ORACLE  :3002│  │  MCP SERVER               │
     │  Groq judge   │  │  getQuote                 │
     │  + hash checks│  │  enableInsurance          │
     │  + on-chain   │  │  fileClaim                │
     │    relay      │  │  getPoolStatus            │
     └───────────────┘  └──────────────────────────┘
          │
     ┌────▼──────────────────────────┐
     │  GOLDSKY SUBGRAPH             │
     │  GraphQL · live rep ledger    │
     └───────────────────────────────┘
```

**Ports:** frontend `:3000` · facilitator `:3001` · oracle `:3002` · demo-seller `:3003`

---

## Contract Addresses — Kite Testnet 2368

| Contract | Address | KiteScan |
|---|---|---|
| StakeRegistry | `0x9902fDc616A983aa3AFA1Ac322d635534B6D2777` | [↗](https://testnet.kitescan.ai/address/0x9902fDc616A983aa3AFA1Ac322d635534B6D2777) |
| AegisPool | `0xF93e738Ae680216718BA56faA08492ec744C0990` | [↗](https://testnet.kitescan.ai/address/0xF93e738Ae680216718BA56faA08492ec744C0990) |
| ClaimResolver | `0x701f18735b70A20Fa1872D33daB7D387F608d0e6` | [↗](https://testnet.kitescan.ai/address/0x701f18735b70A20Fa1872D33daB7D387F608d0e6) |
| PYUSD (test token) | `0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9` | [↗](https://testnet.kitescan.ai/address/0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9) |

Deployed: 2026-04-25 · Deployer: `0x8108ac6F8eb2945E11938176b7c3EdfC17fF478c`

---

## Kite Primitives Used

| Primitive | Role in Aegis |
|---|---|
| **Agent Passport** | Buyer/seller identity; session keys scope every tx |
| **AA SDK** (`gokite-aa-sdk`) | `sendUserOperationAndWait` batches insure+pay atomically |
| **x402 + Pieverse v2** | Insured payments ride `scheme: gokite-aa, network: kite-testnet` |
| **EIP-3009 gasless relay** | Oracle posts attestations without user gas |
| **Goldsky subgraph** | First public Kite AI subgraph — live reputation leaderboard |
| **ksearch** | Sellers register with `insurance:aegis` tag; buyers filter by it |
| **MCP server** | Claude Desktop / ChatGPT / Copilot can call all 4 Aegis tools |

---

## Project Structure

```
aegis/
├── contracts/     Hardhat — AegisPool, StakeRegistry, ClaimResolver (UUPS upgradeable)
├── facilitator/   Express — x402 middleware, quote API, merchant registration
├── oracle/        Node.js — Groq LLM judge + deterministic hash checks + on-chain relay
├── mcp/           MCP server — 4 tools for Claude Desktop / any MCP-compatible client
├── frontend/      Next.js 14 — pool stats, reputation leaderboard, merchant, buyer views
├── subgraph/      Goldsky AssemblyScript — indexes all 3 contracts via GraphQL
├── demo-seller/   Mock x402 seller with `/admin/mode` toggle (honest ↔ malicious)
└── addresses.json Deployed contract addresses (source of truth)
```

---

## Quick Start (local full-stack)

### Prerequisites

- Node.js 18+, pnpm 9+
- A Kite testnet wallet with gas (faucet at https://faucet.gokite.ai)
- A Groq API key (free at https://console.groq.com)
- PYUSD test tokens — call `claim()` on `0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9` (free, unlimited)

### 1 — Clone and install

```bash
git clone https://github.com/YOUR_ORG/aegis && cd aegis
pnpm install        # installs all workspace packages
```

### 2 — Configure environment

```bash
cp .env.example .env
```

Fill in the three required values — everything else is pre-populated:

```
DEPLOYER_PRIVATE_KEY=0x<your-wallet-key>
ORACLE_PRIVATE_KEY=0x<your-wallet-key>   # can be same key
GROQ_API_KEY=gsk_<your-groq-key>
```

> The contract addresses, RPC URLs, and token addresses are already filled in `.env.example`.

### 3 — Configure frontend

```bash
cp frontend/.env.local.example frontend/.env.local
# No edits needed — points at localhost services and live contracts
```

If `frontend/.env.local.example` doesn't exist, create `frontend/.env.local`:

```env
NEXT_PUBLIC_FACILITATOR_URL=http://localhost:3001
NEXT_PUBLIC_ORACLE_URL=http://localhost:3002
NEXT_PUBLIC_GOLDSKY_URL=https://api.goldsky.com/api/public/project_cmoppalyaqgw401ylbfi74vkq/subgraphs/aegis/v0.1.0/gn
NEXT_PUBLIC_EXPLORER_URL=https://testnet.kitescan.ai
NEXT_PUBLIC_AEGIS_POOL_ADDRESS=0xF93e738Ae680216718BA56faA08492ec744C0990
NEXT_PUBLIC_STAKE_REGISTRY_ADDRESS=0x9902fDc616A983aa3AFA1Ac322d635534B6D2777
NEXT_PUBLIC_CLAIM_RESOLVER_ADDRESS=0x701f18735b70A20Fa1872D33daB7D387F608d0e6
```

### 4 — Start all services (4 terminals)

```bash
# Terminal 1 — Facilitator API
cd facilitator && pnpm dev

# Terminal 2 — Oracle
cd oracle && pnpm dev

# Terminal 3 — Demo seller (mock x402 agent)
cd demo-seller && pnpm dev

# Terminal 4 — Frontend
cd frontend && pnpm dev
```

Open http://localhost:3000

### 5 — Run the demo flow

```bash
# Happy path: register a seller, make a payment, verify delivery
cd contracts
pnpm exec hardhat run scripts/demo.ts --network kite-testnet

# Switch seller to malicious mode and re-run
curl -X POST http://localhost:3003/admin/mode \
  -H "Content-Type: application/json" \
  -d '{"mode":"malicious"}'

pnpm exec hardhat run scripts/demo.ts --network kite-testnet
# → Seller slashed on-chain, buyer refunded from pool
```

### Skip local services — query live data

```bash
# Pool stats
curl https://api.goldsky.com/api/public/project_cmoppalyaqgw401ylbfi74vkq/subgraphs/aegis/v0.1.0/gn \
  -H "Content-Type: application/json" \
  -d '{"query":"{ poolStats { totalPremiumCollected totalClaimsPaid totalClaimsCount } sellers(first:10, orderBy:reputation, orderDirection:desc) { id reputation stakeAmount totalDeliveries totalSlashes } }"}'
```

---

## (Re-)Deploying Contracts

Only needed if you want your own instance. The addresses in `.env.example` are the live testnet deployment.

```bash
cd contracts
pnpm install
pnpm exec hardhat compile
pnpm exec hardhat run scripts/deploy.ts --network kite-testnet
# Addresses written to ../addresses.json
```

> **Network name:** always use `kite-testnet`, not `kite` — the hardhat config key is `kite-testnet`.

---

## MCP Server — Claude Desktop Integration

### Build

```bash
cd mcp
pnpm install
pnpm build    # uses esbuild (tsc OOMs on MCP SDK types — known issue)
```

### Configure Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS)  
or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "aegis": {
      "command": "node",
      "args": ["/absolute/path/to/aegis/mcp/dist/index.js"],
      "env": {
        "FACILITATOR_URL": "http://localhost:3001",
        "ORACLE_URL": "http://localhost:3002"
      }
    }
  }
}
```

### Available tools

| Tool | Description |
|---|---|
| `getQuote` | Get insurance premium quote for a seller address and amount |
| `enableInsurance` | Enable insurance on a pending x402 payment |
| `fileClaim` | Submit a claim — oracle verifies and slashes on-chain if delivery failed |
| `getPoolStatus` | Current pool balance, total premiums, claims paid |

---

## Troubleshooting

**`Error: No network with name 'kite'`**  
Use `--network kite-testnet` (with the hyphen). The hardhat config key is `kite-testnet`.

**`EADDRINUSE :3000` (or any port)**  
Kill the occupying process: `fuser -k 3000/tcp` (Linux) or `lsof -ti:3000 | xargs kill` (macOS).

**Oracle returns 401 / "invalid api key"**  
Your `GROQ_API_KEY` must start with `gsk_`. Get one free at https://console.groq.com.  
Do not use an Anthropic key here — the oracle uses Groq (llama-3.1-8b-instant).

**`pnpm: command not found`**  
Install: `npm install -g pnpm@9`

**MCP build crashes with "Type instantiation is excessively deep"**  
Normal — MCP SDK triggers TS2589. The build script uses esbuild (transpile-only), not tsc. Run `pnpm build` from the `mcp/` directory; do not run `tsc` directly.

**Subgraph shows no data**  
The Goldsky subgraph syncs from block 21,000,000 on `kite-ai-testnet`. New events appear within ~30 seconds. If leaderboard is empty, no sellers have registered yet — use the Merchant page to register one.

**PYUSD balance is 0**  
Call `claim()` on the PYUSD contract: `0x8E04D099b1a8Dd20E6caD4b2Ab2B405B98242ec9`. It's free and unlimited on testnet.

---

## Hackathon Track Fit

| Track | Why Aegis qualifies |
|---|---|
| **Agentic Commerce** | Insurance is the missing trust layer in agent-to-agent x402 payments |
| **Novel Use Case** | First slashable-stake insurance primitive deployed on Kite; no prior art |
| **DeFi Infrastructure** | AegisPool is a live insurance pool; StakeRegistry is a public registry primitive |
| **Best Kite Integration** | Uses Agent Passport, AA SDK, Pieverse x402, ksearch, Goldsky subgraph — 6 primitives |

---

*Built for Kite AI Global Hackathon 2026 — Encode Club × Coinbase Ventures*
