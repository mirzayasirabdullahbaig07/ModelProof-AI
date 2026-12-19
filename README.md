# ModelProof AI

Browser-only tool that audits a CSV-based ML project for data leakage, duplicate rows, class imbalance, ID-like columns and group/time overlap, then compares model scores under a naive random split and corrected splits. No backend: your data never leaves the browser.

## Run
    npm install
    npm run dev      # local
    npm test         # checks on built-in sample data
    npm run build    # output in dist/

## Deploy (free)
Push to GitHub, import the repo at vercel.com. Vercel detects Vite automatically (build: `npm run build`, output: `dist`).

## Limits
Binary classification only. Checks are heuristics, not proof. Logistic regression baseline on up to 6000 sampled rows. Optional explanation uses your own free Gemini API key, sends only the findings text.
