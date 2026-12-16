export const repository = "https://github.com/Nikcio-labs/sandy";
export const latest = `${repository}/releases/latest`;

type Release = {
  tag_name: string;
  assets: { name: string; browser_download_url: string }[];
};

async function getRelease(): Promise<Release | undefined> {
  const token = process.env.GITHUB_TOKEN;
  try {
    const response = await fetch("https://api.github.com/repos/Nikcio-labs/sandy/releases/latest", {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    return await response.json();
  } catch (error) {
    // Keep the published installers online if GitHub is unavailable during a rebuild.
    if (process.env.GITHUB_ACTIONS) throw error;
    console.warn("Using the releases page for downloads:", error);
  }
}

export const release = await getRelease();

export function installer(suffix: string) {
  const file = release?.assets.find(({ name }) => name.startsWith("Sandy_") && name.endsWith(suffix));
  return file?.browser_download_url ?? latest;
}
