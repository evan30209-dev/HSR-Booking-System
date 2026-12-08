import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Vite 專案設定檔
 * 依 docs/RULES.md 與 docs/09_API_Handbook.md 規範：
 * 所有 API 請求統一呼叫相對路徑 /api/...，
 * 開發環境透過此處 proxy 轉送至本機 Flask 後端 http://127.0.0.1:5000，禁止使用 mode: "no-cors"。
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // docs/ 僅放文件，不需監看；避免文件被其他程式鎖定（EBUSY）時導致開發伺服器中止
    watch: {
      ignored: ['**/docs/**'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
});
