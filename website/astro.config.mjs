import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://sandy.nikcio.com",
  base: process.env.PAGES_BASE_PATH || "/",
  trailingSlash: "always",
  devToolbar: { enabled: false },
});
