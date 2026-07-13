import { loadEnvFile } from 'node:process'
import type { NextConfig } from 'next'

// Next only auto-loads .env files from apps/web; the API's BASE_URL lives in
// the repo-root .env shared with apps/api.
try {
  loadEnvFile(new URL('../../.env', import.meta.url))
} catch {
  // No root .env (e.g. CI): fall back to the environment / defaults.
}

const nextConfig: NextConfig = {
  env: { BASE_URL: process.env.BASE_URL ?? '' }
}

export default nextConfig
