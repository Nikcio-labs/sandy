# Sandy website

[sandy.nikcio.com](https://sandy.nikcio.com/) is a static Astro site. From the repository root, run `pnpm install --frozen-lockfile` and `pnpm -C website dev`. Use `pnpm -C website build` and `pnpm -C website preview` to check the published output.

## Downloads and previews

The build reads the latest published GitHub release. **Download Sandy** opens a platform picker with direct links to Sandy installers. Missing files link to the release instead. Without JavaScript, or if a local build cannot reach GitHub, the button links straight to the latest release. A failed API request in CI stops deployment so the existing site stays online. The release workflow rebuilds the site after publishing installers.

Use [testing mode](testing-mode.md) with synthetic projects for product images. Capture the dashboard, agent and tool steps of Create, and MCP catalog without the testing controls. Keep the same aspect ratio across previews.

Check desktop and mobile layouts, both download buttons, all six installer links, keyboard selection in the feature tour, and FAQ expansion. Check the canonical URL, social preview and sitemap against the custom domain.

Pull requests build the site without publishing it. A new commit supersedes an older build of the same PR. Main and release builds run independently and deployments are serialized. Only `website/dist` is deployed.
