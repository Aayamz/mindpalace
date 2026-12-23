/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional pre-filled Cloudflare Hub URL for deployed dashboards (never a token). */
  readonly VITE_HUB_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
