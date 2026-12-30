import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

import { exactCaseResolve } from "./exactCaseResolve";
import { sharedLibraries } from "./sharedLibraries";
import { startupLimit } from "./startupLimit";

export default defineConfig(({ mode }) => {
  // `pnpm dev` points the proxy at the api container; otherwise the API runs on this host.
  const { API_PROXY_TARGET: apiTarget = "http://localhost:3000" } = loadEnv(
    mode,
    ".",
    "API_PROXY_",
  );
  return {
    // The router plugin must run before the React plugin.
    plugins: [
      exactCaseResolve(),
      tanstackRouter({ target: "react", autoCodeSplitting: true }),
      react(),
      tailwindcss(),
      sharedLibraries(),
      startupLimit(),
    ],
    resolve: { tsconfigPaths: true },
    test: {
      // Each test file loads these libraries afresh; one pre-bundled file each loads in a tenth of the time.
      deps: {
        optimizer: {
          ssr: {
            enabled: true,
            include: [
              "react-day-picker",
              "react-day-picker/locale",
              "@phosphor-icons/react",
              "lucide-react",
            ],
          },
        },
      },
    },
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: {
        "/healthz": apiTarget,
        "/readyz": apiTarget,
        // Keeps the browser's Host: sign-in only trusts the address the browser used.
        "/api": { target: apiTarget, changeOrigin: false },
        // Agents find the MCP server's OAuth metadata here, at the address they connect to.
        "/.well-known": { target: apiTarget, changeOrigin: false },
      },
    },
  };
});
