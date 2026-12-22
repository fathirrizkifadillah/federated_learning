# Y News — Privacy-Preserving Bilingual Editorial Platform & Federated Learning Engine

[![Live Demo](https://img.shields.io/badge/Live%20Demo-ynews.vedora.my.id-C2410C?style=flat-square)](https://ynews.vedora.my.id)
[![CI Status](https://img.shields.io/github/actions/workflow/status/fathirrizkifadillah/federated_learning/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/fathirrizkifadillah/federated_learning/actions/workflows/ci.yml)
[![Privacy: Zero-Leakage](https://img.shields.io/badge/Privacy-0--Byte%20Raw%20Telemetry-059669?style=flat-square)](#3-privacy-by-design--zero-knowledge-e2ee)
[![Next.js 14](https://img.shields.io/badge/Next.js-14%20App%20Router-111110?style=flat-square)](https://nextjs.org)
[![Express + Prisma](https://img.shields.io/badge/API-Express%20%2B%20Prisma%20%2B%20PostgreSQL%2017-336791?style=flat-square)](https://www.prisma.io)
[![PyTorch + Flower](https://img.shields.io/badge/ML%20Research-PyTorch%20%2B%20Flower%20FL-EE4C2C?style=flat-square)](https://flower.ai)

> **Live Application:** [https://ynews.vedora.my.id](https://ynews.vedora.my.id)  
> **Portfolio Reviewer Account:** `reviewer@ynews.demo` / `Reviewer123!` *(or register your own account — guests can also read freely with FL tracking disabled)*

---

## 1. Overview & Motivation

Modern news and content feeds personalize recommendations by centralizing granular behavioral logs (dwell times, scroll depths, clicks, and reading histories) in cloud databases — exposing users to profiling, data breaches, and strict regulatory risk (GDPR Article 25 / UU PDP).

**Y News** demonstrates an end-to-end production architecture for **Privacy-Preserving Personalized Content Recommendation** powered by **Browser-Native Bilingual Federated Learning** and **Per-Account Zero-Knowledge End-to-End Encryption (E2EE)**:

- **9,000+ Verified Long-Form Bilingual Articles & Live News (50:50 ID / EN):** 9 editorial topics (*AI & Tech*, *Politics & Policy*, *Economy & Business*, *Sports*, *Science & Space*, *Health & Medicine*, *Climate & Nature*, *History*, *Arts & Culture*) combining a verified long-form Wikipedia CC BY-SA 4.0 & academic corpus with automated daily live RSS/Atom news sync (21 curated feeds: Antara, BBC, NASA, arXiv, The Guardian, Smithsonian) and 100% clickable canonical sources.
- **Open Community Publishing (`/write`) with Source Verification:** Signed-in readers can draft, preview, publish, edit, and delete factual articles with mandatory public `https://` reference URLs, server-side HTML/XSS sanitization, and serverless DB rate limiting (3 articles/24h for standard users, unlimited for `ADMIN`).
- **Browser-Native Web Worker Federated Learning (`BPR + FedProx`):** Authenticated readers train a decoupled 9-topic bilingual recommendation model directly inside an off-thread browser Web Worker — learning both **9-topic affinity** and **language preference** (`id`, `en`).
- **0-Byte Raw Telemetry Leakage:** Raw dwell times, scroll depths, and private 16-d `userEmbedding` vectors stay strictly on-device in browser `IndexedDB`. Only **748-byte L2-clipped, Gaussian DP-noised ($\sigma = 0.01$) shared weight deltas** ever reach the server aggregator; raw telemetry endpoints (`/api/v1/events`) and forbidden payload keys are actively rejected with HTTP `403 PRIVACY_VIOLATION_BLOCKED`.
- **Cross-Device Per-Account Zero-Knowledge E2EE (`AES-256-GCM`):** Personalization profiles sync seamlessly across a user's devices as opaque client-encrypted ciphertext derived via `PBKDF2-SHA256` in the browser Web Crypto API. The server cannot decrypt user preferences, and users can wipe their vault anytime (GDPR Article 17 Right to Erasure).
- **6-Stage Composable Client-Side RecSys Pipeline:** `Source → Hydrator → Filter → Multi-Action Bilingual Scorer → Adaptive MMR Diversity Selector → Fire-and-Forget FL SideEffect`.

---

## 2. System Architecture

```text
                       SERVERLESS / CLOUD LAYER (Zero Raw Telemetry)
           +-------------------------------------------------------------------+
           |            Express API + Prisma + PostgreSQL 17 (Neon)            |
           |  - Verified Bilingual Catalog (9,000+ Real Articles + Live RSS)     |
           |  - Open Community Publishing (/write, HTTPS Source Guard, XSS-Safe) |
           |  - FederatedGlobalModel (MaskedFedProx-Bilingual, 748B deltas)    |
           |  - Zero-Knowledge E2EE Vault (Opaque AES-256-GCM Ciphertext Only) |
           |  - Privacy Firewall: 403 on /api/v1/events & raw/embedding fields |
           +-------------------------------------------------------------------+
                     ▲                                           ▲
                     | GET Public Catalog                        | POST 748B DP-Clipped Delta
                     | PUT/GET Opaque AES-GCM Ciphertext         | (0B raw logs, 0B userEmbedding)
                     ▼                                           ▼
    +-----------------------------------------------------------------------------------+
    |                        USER BROWSER (CLIENT EDGE BOUNDARY)                        |
    |                                                                                   |
    |  +-----------------------------------+   +-------------------------------------+  |
    |  |  Next.js 14 Editorial Reader UI   |   |  Web Worker Bilingual FL Trainer    |  |
    |  |  - Continuous Dwell Tracker (ms)  |   |  - Decoupled Pairwise BPR Loss      |  |
    |  |  - Scroll Depth + 30s Idle Filter |   |  - FedProx Regularization (mu=0.01) |  |
    |  |  - 6-Stage On-Device RecSys       |   |  - Joint L2 Clip + DP Noise (0.01)  |  |
    |  |  - Web Crypto AES-256-GCM E2EE    |   |  - Topic (9x16) + Language (2x16)   |  |
    |  +-----------------------------------+   +-------------------------------------+  |
    |                     ▲                                       ▲                     |
    |                     +-------------------+-------------------+                     |
    |                                         ▼                                         |
    |               +---------------------------------------------------+               |
    |               |           Browser IndexedDB (Local Only)          |               |
    |               |  - Raw dwell/scroll events (never uploaded)       |               |
    |               |  - Private 16-d userEmbedding + affinity vectors  |               |
    |               +---------------------------------------------------+               |
    +-----------------------------------------------------------------------------------+
```

---

## 3. Privacy-by-Design & Zero-Knowledge E2EE

| Security / Privacy Layer | Mechanism | Enforcement |
| :--- | :--- | :--- |
| **Telemetry Blocking** | Central event ingestion disabled | `POST /api/v1/events` returns `403 PRIVACY_VIOLATION_BLOCKED` |
| **FL Payload Firewall** | Recursive key inspection on `/api/v1/fl/submit-delta` | Rejects `userEmbedding`, `dwellMs`, `articleId`, `email`, etc. with `403` |
| **Poisoning Defense** | Server + client L2 norm validation | Rejects deltas exceeding `MAX_DELTA_L2_NORM = 6.5` with `400 DELTA_NORM_EXCEEDED` |
| **Differential Privacy** | Calibrated Box-Muller Gaussian noise ($\sigma = 0.01$) | Applied locally inside browser Web Worker before upload |
| **Zero-Knowledge Sync** | Browser Web Crypto `PBKDF2` + `AES-256-GCM` | Backend rejects plaintext JSON with `400 PLAINTEXT_REJECTED` |
| **Guest Opt-Out** | Unauthenticated readers bypass all local tracking & FL | Guests read freely; FL activates strictly for signed-in accounts |
| **Right to Erasure** | `/edge-data` local wipe + `DELETE /api/v1/fl/e2ee-profile` | Instant deletion of both local IndexedDB and cloud E2EE ciphertext |

---

## 4. Empirical ML Research Benchmarks (PyTorch + Flower FL)

Alongside the live web platform, the repository contains a full reproducible ML research suite ([`ml/notebooks/`](ml/notebooks/) — **19 executed Jupyter notebooks** & **9 publication-grade 300 DPI plots** in [`ml/visualizations/`](ml/visualizations/)) evaluating decoupled federated recommendation under severe Non-IID Dirichlet skew ($\alpha = 0.5$) across 10 clients and Leave-Last-2-Out chronological evaluation:

| Paradigm / Strategy | NDCG@10 | Hit Rate@10 | MRR | Centralized Parity | Fairness (Gini ↓) | Privacy Guarantee |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Centralized Gold Standard** | **0.1061** | **0.2400** | **0.0926** | 100.0% (Ref) | N/A (Pooled) | Full raw telemetry centralized |
| **Isolated Local-Only** | 0.0898 | 0.2057 | 0.0841 | 84.67% | 0.3786 | 0 B leakage (cold-start starved) |
| **Masked FedAvg ($\alpha=0.5$)** | 0.0500 | 0.1232 | 0.0615 | 47.10% | 0.3528 | **0 B user telemetry leakage** |
| **Masked FedProx ($\mu=0.01$)** | **0.0742** | **0.1551** | **0.0825** | **69.90%** | **0.3230 (-14.7%)** | **0 B user telemetry leakage** |

> **Key Finding:** Adding FedProx proximal regularization ($\mu = 0.01$) lifts **NDCG@10 by +48.4%** over vanilla FedAvg under Non-IID client skew while reducing cross-client inequality (Gini) from `0.3786` to `0.3230` at strictly **0 bytes of raw user telemetry leakage**.

<p align="center">
  <img src="ml/visualizations/05_centralized_vs_federated_benchmark.png" alt="Centralized vs Federated Benchmark" width="48%" />
  <img src="ml/visualizations/08_zero_leakage_privacy_flow.png" alt="Zero Leakage Privacy Flow" width="48%" />
</p>

---

## 5. How to Try Federated Learning Live (60-Second Walkthrough)

1. Visit **[https://ynews.vedora.my.id](https://ynews.vedora.my.id)** and sign in (`reviewer@ynews.demo` / `Reviewer123!` or create your own account).
2. Open and read **3 articles** in a chosen topic & language (e.g., *Olahraga* in Indonesian or *Artificial Intelligence* in English) — optionally click **Like** or **Save**.
3. Open **Settings → Edge Data Inspector (`/edge-data`)** to see your on-device **Topic Affinity** and **Bilingual Language Preference (`ID` vs `EN`)** shift immediately inside browser IndexedDB.
4. Open **Settings → Federated Learning Network (`/fl-network`)** to observe the anonymized global round counter increment (`748B` 9-topic bilingual delta, `0B` raw logs) or manually trigger an on-device Web Worker round.
5. Return to the Home Feed (**For You** tab, language filter **All**) to see your feed dynamically re-ranked to prioritize your learned topic and language!

---

## 6. Monorepo Structure

```text
federated_learning/
├── apps/
│   ├── api/                        # Express + TypeScript + Prisma ORM + PostgreSQL 17
│   │   ├── api/index.js            # Vercel Serverless Express entrypoint
│   │   ├── prisma/                 # Schema, seed.ts, load-corpus.ts, sync-live-news.ts
│   │   ├── src/modules/federated/  # Privacy firewall, 9-topic FedProx aggregator & E2EE vault API
│   │   ├── src/modules/news/       # Curated 21-feed ID/EN RSS/Atom live news ingestion + Vercel Cron
│   │   └── tests/                  # Automated Privacy Guard, FL, E2EE & Publishing security tests (8/8)
│   └── web/                        # Next.js 14 App Router + Tailwind CSS
│       ├── app/                    # Home feed, /write composer, /posts/[slug], /edge-data, /fl-network, /profile
│       ├── modules/federated/      # Browser Web Worker bilingual BPR+FedProx trainer & orchestrator
│       ├── modules/e2ee/           # Web Crypto PBKDF2 + AES-256-GCM cross-device vault sync
│       └── modules/recsys/         # 6-stage composable client-side ranking pipeline
├── packages/
│   └── shared-types/               # Shared TypeScript contracts (@fedsocial/shared-types)
├── ml/
│   ├── src/                        # PyTorch models (BPR-MF, NCF, Content-Aware) & Flower FL engine
│   ├── notebooks/                  # 19 reproducible research notebooks (00–18)
│   ├── visualizations/             # 9 publication figures (300 DPI)
│   └── tests/                      # 10 Pytest unit & zero-leakage privacy invariant tests
├── scripts/                        # Corpus collector, port cleaner, live FL log viewer & deploy script
└── docs/                           # Architecture docs + Vercel/Neon & Proxmox deployment guides
```

---

## 7. Local Development & Testing

### Prerequisites
- **Node.js 20+** and **PostgreSQL 17+**
- *(Optional, for ML notebooks/pytest)* **Python 3.11+**

### Run Locally
```bash
# 1. Install workspace dependencies & build shared types
npm install
npm run build --workspace=packages/shared-types

# 2. Configure environment files
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# 3. Push schema, seed 8 topics + base corpus, and pull live RSS news
npm run db:generate --workspace=apps/api
cd apps/api && npx prisma db push && npm run db:seed && npm run news:sync && cd ../..

# Optional: Fetch & bulk-load all 8,000 long-form real bilingual articles
python scripts/data/fetch_real_bilingual_corpus.py
npm run db:load-corpus --workspace=apps/api

# 4. Launch API (:4000) + Web (:3000) concurrently
npm run dev
```

### Verification Suites
```bash
npm run build:api     # TypeScript build check for Express API
npm run build:web     # Production Next.js build verification
npm run test:api      # 8/8 API, Privacy Firewall, 8-Topic FL, E2EE & Publishing security tests
npm run test:ml       # 10/10 PyTorch, Flower FL & zero-leakage invariant pytest suite
```

---

## 8. Deployment Guides

- **Production 24/7 Portfolio (Free — Vercel + Neon PostgreSQL + Cloudflare DNS):** [`docs/deployment-vercel-neon.md`](docs/deployment-vercel-neon.md)
- **Self-Hosted Linux Container (Proxmox LXC + PM2 + Cloudflare Tunnel):** [`docs/deployment-proxmox.md`](docs/deployment-proxmox.md)

---

## 9. Author

**Fathir Rizki Fadillah**  
GitHub: [@fathirrizkifadillah](https://github.com/fathirrizkifadillah)
