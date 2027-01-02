# Sandy website

[sandy.nikcio.com](https://sandy.nikcio.com/) is a static Astro site under `website/`. Run `pnpm install --frozen-lockfile`, then `pnpm -C website dev`, `build`, or `preview`.

## Downloads and previews

- The build reads the latest published GitHub release so **Download Sandy** links directly to each installer (falling back to the release page when JavaScript is off, a file is missing, or a local build is offline).
- A failed GitHub API request in CI aborts deployment so the live site stays intact. The release workflow rebuilds the site after publishing installers.
- Capture product previews from [testing mode](testing-mode.md) using synthetic projects, without testing controls, keeping a consistent aspect ratio.
- Verify desktop and mobile layouts, both download buttons, all six installer links, keyboard feature-tour selection, FAQ expansion, canonical URL, social preview, and sitemap.
- Pull requests build without publishing; only `website/dist` is deployed.
