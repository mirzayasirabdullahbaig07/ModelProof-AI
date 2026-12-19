import { defineConfig, loadEnv } from 'vite';
import handler from './api/chat.js';
// Local dev only: serves /api/chat from the same handler Vercel runs, reading .env.local
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (env.GROQ_API_KEY) process.env.GROQ_API_KEY = env.GROQ_API_KEY;
  if (env.GROQ_MODEL) process.env.GROQ_MODEL = env.GROQ_MODEL;
  return { plugins: [{ name: 'local-api', configureServer(s) { s.middlewares.use('/api/chat', (req, res) => handler(req, res)); } }] };
});
