<div align="center">

<img src="docs-images/banner.png" alt="ModelProof AI" width="100%">

# 🛡️ ModelProof AI

### An AI agent that audits machine learning projects for data leakage before anyone trusts them.

[**Live demo**](https://modelproof-ai.vercel.app/) · [**Report a bug**](https://github.com/mirzayasirabdullahbaig07/ModelProof-AI/issues)

Built for the **PakAngels Generative & Agentic AI Training, Cohort 12 Hackathon**

</div>

---

## The problem

A machine learning model can score 98% in a notebook and still be useless in the real world, because the evaluation was flawed:

| Hidden mistake | What happens |
|---|---|
| **Target leakage** | A column quietly contains the answer, such as a field only filled in *after* the outcome happens. |
| **Repeated groups** | The same patient, customer or machine appears in both training and test data, so the model memorises them. |
| **Duplicate rows** | Copies land in both splits and inflate the score. |
| **Misleading metrics** | When the outcome is rare, always predicting "no" still scores high accuracy. |

These mistakes are invisible in the headline number, so flawed models get shipped.

**Example (built-in hospital dataset):** a readmission model reports about **99%** balanced accuracy. Remove the leaky billing column and an honest evaluation gives about **62%**.

## Screenshots

| Home | Audit results |
|---|---|
| ![Home](docs-images/home.png) | ![Audit results](docs-images/audit-results.png) |

| Findings and model results | How it works |
|---|---|
| ![Findings](docs-images/audit-findings.png) | ![How it works](docs-images/how-it-works.png) |

![Team](docs-images/team.png)

## What ModelProof AI does

Upload a CSV (or pick a built-in sample) and ModelProof AI will:

1. **Profile** the data: types, missing values, unique counts and class balance.
2. **Check** it for leakage, group overlap, duplicates, class imbalance, ID-like columns, constant columns and missing data.
3. **Re-test** the model with honest splits: leaks removed, deduplicated, group split and time split.
4. **Investigate** with an AI agent that calls real tools on your data, retrains the model without suspect columns to test its own theories, and writes a verdict and fix plan.
5. **Export** a Markdown audit report and a cleaned CSV.

## Features

- 📊 **Trust score** from 5 to 100 with a plain verdict, and charts for evaluation comparison, leak signals, class balance and missingness
- 🔎 **Six kinds of checks**, each with a clear, visible rule (see below)
- 🤖 **AI audit agent** with a visible tool-call trace and follow-up chat, for example *"what if I also drop age?"*
- 🗂️ **7 built-in datasets** (hospital, loans, churn, fraud, maintenance, dropout, and a clean control) plus **upload your own CSV**
- 🔒 **Private by design**: the CSV is parsed and modelled in your browser, and the agent only ever sees compact tool results, never raw rows
- 💸 **Free to run**: static front end on Vercel plus one serverless function, with no database

## How the checks work

| Check | Why it matters | Flag rule |
|---|---|---|
| Target leakage | A column that reveals the label makes the score meaningless | One column alone reaches 90%+ balanced accuracy (critical) or 70%+ (warning) |
| Group overlap | The model recognises the person, not the pattern | Over 20% of test groups also in train (warning), over 50% (critical) |
| Duplicate rows | Copies in train and test inflate accuracy | Over 1% of rows (warning), over 10% (critical) |
| Class imbalance | Accuracy rewards predicting the majority class | Minority under 20% (warning), under 5% (critical) |
| ID-like columns | A unique key can be memorised | Over 95% unique text values |
| Time order | Random splits let the model see the future | Time split reported when a time column is chosen |

**Trust score** = `100 − 28 × critical findings − 9 × warnings`, kept between 5 and 100.

The checks are heuristics: they flag risks, they are not proof.

## Demo results

Balanced accuracy on the built-in demo datasets, using a simple class-weighted logistic regression baseline. These datasets are synthetic, with mistakes planted on purpose, so they show the tool works as designed, not how often real projects fail.

| Dataset | What was planted | Naive random split | Leaks removed |
|---|---|---|---|
| Hospital readmission | Billing leak, repeated patients | 99% | 62% |
| Loan default | Account status leak, imbalance, duplicates | 99% | 69% |
| Customer churn | Survey leak, repeated customers | 100% | 71% |
| Card fraud | Chargeback leak, under 4% fraud | 98% | 79% |
| Machine failure | Maintenance ticket leak, repeated machines | 98% | 78% |
| Student dropout | Withdrawal form leak, repeated students | 100% | 84% |
| Clean control | Nothing planted | 66% | No leak found |

## Architecture

```text
┌────────────────────────────── Browser ───────────────────────────────┐
│  CSV ─► PapaParse ─► Audit engine ─► Baseline model ─► Charts/Report │
│                          ▲                                           │
│                          │ runs tools locally                        │
│                    Agent loop (max 7 steps)                          │
└──────────────────────────┬───────────────────────────────────────────┘
                           │ compact messages only
                  ┌────────▼─────────┐
                  │  Vercel function │  key in an environment variable,
                  │   /api/chat      │  never sent to the browser
                  └────────┬─────────┘
                           ▼
                   Language model API
```

**Agent tools:** `get_dataset_profile`, `get_findings`, `get_model_results`, `get_column_detail`, `retrain_without_columns`.

**Server function safeguards:** fixed endpoint, the client cannot choose the model, message validation, per-IP rate limiting, and automatic fallback across several models.

## Tech stack

| Layer | Choice |
|---|---|
| Front end | Vite, vanilla JavaScript single-page app with hash routing |
| Charts and parsing | Chart.js 4, PapaParse |
| Modelling | Custom logistic regression baseline in JavaScript |
| AI agent | LLM with OpenAI-style tool calling |
| Hosting | Vercel (free tier) |

## Getting started

**Prerequisites:** Node.js 18 or newer.

```bash
git clone https://github.com/mirzayasirabdullahbaig07/ModelProof-AI.git
cd ModelProof-AI
npm install
```

Create a `.env.local` file (it is git-ignored) with your language model API key:

```bash
cp .env.example .env.local
# then edit .env.local and set GROQ_API_KEY=your_key_here
```

Run it:

```bash
npm run dev
```

Open the local address Vite prints. The audit works without a key. Only the AI agent needs one.

### Run the tests

```bash
npm test
```

The test suite covers every sample dataset, the agent tools, the cleaned-data export and the server function.

### Build

```bash
npm run build
npm run preview
```

## Deploy on Vercel

1. Push the repo to GitHub and import it in Vercel.
2. Under **Settings → Environment Variables**, add `GROQ_API_KEY` with your key. Mark it **Sensitive** and enable it for Production and Preview.
3. Deploy (or redeploy after adding the variable).

The key stays on the server. It is never bundled into the front end.

## Project structure

```text
├── api/
│   └── chat.js          # Serverless proxy for the AI agent
├── src/
│   ├── audit.js         # Profiling, checks, evaluation, trust score, exports
│   ├── agent.js         # Agent prompt, tools and loop
│   ├── main.js          # Routing, UI, charts, downloads
│   ├── sample.js        # 7 built-in datasets
│   └── style.css
├── docs-images/         # README screenshots
├── test/
│   └── audit.test.mjs
├── index.html
├── vite.config.js
├── vercel.json
└── .env.example
```

## Limitations

- Binary classification targets only.
- The baseline model is deliberately simple.
- The checks are heuristics and can miss subtle leaks or raise false alarms.
- The AI agent needs the server key to be configured, and its explanations are only as good as the tool results it receives.

## Roadmap

- [ ] Multiclass and regression targets
- [ ] More model families for re-evaluation
- [ ] Run the audit automatically inside a project's test pipeline

## Team

| Name | Role |
|---|---|
| **Mirza Yasir Abdullah Baig** | Team Leader |
| Maham Fatima | AI Engineer |
| Sana Batool | NLP Engineer |
| Nishat Noor | Data Scientist |
| Wajeeha Nisar | Web Developer |
| Muhammad Zubair | Backend Engineer |

---

<div align="center">

**Audit before you trust.**

</div>
