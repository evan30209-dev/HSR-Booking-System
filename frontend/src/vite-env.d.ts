/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 是否啟用假資料模擬模式（"true" 或 "false"） */
  readonly VITE_USE_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
