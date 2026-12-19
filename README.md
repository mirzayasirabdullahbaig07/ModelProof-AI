# ModelProof AI

An agent that audits machine learning projects for data leakage, repeated people/groups, duplicate rows, class imbalance and misleading splits. Upload a CSV, get a trust score, charts, a ranked findings list, honest re-evaluation (group and time splits), a cleaned dataset, and an LLM agent (Groq) that investigates with real tools and writes a fix plan.

- Audit engine and model re-training run **in the browser**; raw rows are never uploaded.
- The Groq key lives only in a Vercel environment variable, used by `api/chat.js` (serverless). The browser never sees it.

## Run locally
    npm install
    copy .env.example .env.local     (then put your key in .env.local)
    npm test
    npm run dev

## Deploy on Vercel
1. Import the GitHub repo (Vite is detected automatically).
2. Project Settings > Environment Variables: add `GROQ_API_KEY` (mark it Sensitive) for Production, Preview and Development. Optional: `GROQ_MODEL` (default `llama-3.3-70b-versatile`).
3. Deploy (redeploy after adding the variable).

## Limits
Binary classification only. Checks are heuristics, not proof. Baseline is a class-weighted logistic regression on up to 6,000 rows.
