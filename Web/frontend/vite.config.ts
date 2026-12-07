import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Serves PDF.js character maps, standard fonts, colour profiles and image decoders
 * from our own origin under /pdfjs/ (Arabic PDFs need the cMaps, scanned PDFs need
 * the JBIG2/JPEG 2000 decoders). Nothing is loaded from a third-party CDN.
 */
function pdfjsAssets(): Plugin {
  const pkg = path.resolve(root, "node_modules/pdfjs-dist");
  const dirs = ["cmaps", "standard_fonts", "wasm", "iccs"];
  const types: Record<string, string> = {
    ".wasm": "application/wasm",
    ".js": "text/javascript",
    ".icc": "application/vnd.iccprofile",
  };
  return {
    name: "mashoora-pdfjs-assets",
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
        const [dir] = rel.split("/");
        const file = path.resolve(pkg, rel);
        if (!dirs.includes(dir) || !file.startsWith(pkg + path.sep)) return next();
        try {
          const body = readFileSync(file);
          res.setHeader("content-type", types[path.extname(file)] ?? "application/octet-stream");
          res.end(body);
        } catch {
          // A missing asset must not fall through to the SPA page (PDF.js would parse HTML).
          res.statusCode = 404;
          res.end();
        }
      });
    },
    generateBundle() {
      for (const dir of dirs) {
        for (const name of readdirSync(path.join(pkg, dir))) {
          const full = path.join(pkg, dir, name);
          if (!statSync(full).isFile() || name.startsWith("LICENSE")) continue;
          this.emitFile({ type: "asset", fileName: `pdfjs/${dir}/${name}`, source: readFileSync(full) });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssets()],
  resolve: {
    alias: { "@": path.resolve(root, "./src") },
  },
  build: {
    // The largest chunk is PDF.js (react-pdf), loaded only when a source is opened.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Separate vendor chunks so app updates do not re-download libraries.
        // react-pdf stays out of these: it is loaded only when a source is opened.
        manualChunks: {
          react: ["react", "react-dom", "react-router"],
          supabase: ["@supabase/supabase-js"],
          ui: ["radix-ui", "lucide-react", "sonner", "react-dropzone"],
          data: ["@tanstack/react-query", "i18next", "react-i18next"],
        },
      },
    },
  },
  server: {
    port: 5173,
    // In development the Express API runs on :4000; the browser calls /api on the same origin.
    proxy: { "/api": "http://localhost:4000" },
  },
});
