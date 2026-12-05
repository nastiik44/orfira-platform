import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import "./server/env.mjs";

export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: (process.env.ORFIRA_ALLOWED_HOSTS || "").split(",").map(s=>s.trim()).filter(Boolean),
    fs: {strict:true,deny:[".env",".env.*","*.{crt,pem}","**/.git/**","**/server/**","**/database/**","**/scripts/**","**/tests/**"]},
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${process.env.PORT||3001}`,
        timeout: 0,        // без ограничения времени (загрузка больших видео)
        proxyTimeout: 0,
        configure: proxy => proxy.on("error", (error, req) => console.log("[proxy]", req.url?.split("?")[0], error.code || error.message))
      }
    }
  }
});
