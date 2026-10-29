import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

const p = (rel) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@shadcn/ui": p("./src/components/ui/index.jsx"),
      "@nuwacom/sdk": p("./src/lib/sdk-stub.js"),
      "@": p("./src"),
    },
  },
});
