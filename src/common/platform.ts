import * as desktop from "@sandy/external/desktop";

/**
 * The packaged Tauri webview enforces its own CSP (`script-src 'self'; style-src 'self'`) on
 * srcDoc frames, so the browser-only srcDoc preview fallback must not be used there. The test
 * bridge tags its mock internals so browser tests, testing mode, and Storybook still get the
 * fallback while a real desktop shell requires the native preview server.
 */
export function allowsHtmlPreviewFallback(): boolean {
  if (typeof window === "undefined") return true;
  const internals = (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ as
    | { __sandyBrowserMock?: boolean }
    | undefined;
  return !internals || internals.__sandyBrowserMock === true;
}

export const getVersion = () => desktop.getVersion();
export const openPath = (path: string) => desktop.openPath(path);
export const openUrl = (url: string) => desktop.openUrl(url);
export const relaunch = () => desktop.relaunch();
export const emit = (event: string) => desktop.emit(event);
export const listen = (event: string, handler: () => void) => desktop.listen(event, handler);
export const onDesktopDrop = (
  handler: (point: { x: number; y: number } | null, id: string | null) => void,
) =>
  desktop
    .getCurrentWindow()
    .listen<[{ x: number; y: number } | null, string | null]>(
      "desktop-drop",
      ({ payload: [point, id] }) => {
        handler(
          point && { x: point.x / window.devicePixelRatio, y: point.y / window.devicePixelRatio },
          id,
        );
      },
    );

export function getCurrentWindow() {
  const window = desktop.getCurrentWindow();
  return {
    label: window.label,
    show: () => window.show(),
    hide: () => window.hide(),
    close: () => window.close(),
    minimize: () => window.minimize(),
    toggleMaximize: () => window.toggleMaximize(),
    onFocusChanged: (handler: (event: { payload: boolean }) => void) =>
      window.onFocusChanged(({ payload }) => handler({ payload })),
  };
}

export const Window = {
  async getByLabel(label: string) {
    const window = await desktop.Window.getByLabel(label);
    return window && { close: () => window.close() };
  },
};

export type DownloadProgress =
  | { phase: "started"; total: number | null }
  | { phase: "progress"; bytes: number }
  | { phase: "installing" };

export async function check(options: { timeout: number }) {
  const update = await desktop.check(options);
  if (!update) return null;
  return {
    version: update.version,
    notes: update.body ?? null,
    downloadAndInstall(onProgress: (progress: DownloadProgress) => void) {
      return update.downloadAndInstall((event) => {
        switch (event.event) {
          case "Started":
            return onProgress({ phase: "started", total: event.data.contentLength ?? null });
          case "Progress":
            return onProgress({ phase: "progress", bytes: event.data.chunkLength });
          case "Finished":
            return onProgress({ phase: "installing" });
        }
      });
    },
  };
}
