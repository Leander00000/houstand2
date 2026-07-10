import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    sourcemap: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|react-router)/ },
            { name: "charts", test: /node_modules[\\/]recharts/ },
            { name: "data", test: /node_modules[\\/](@supabase|@tanstack)/ },
          ],
        },
      },
    },
  },
});
