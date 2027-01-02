import { posix, relative, sep } from "node:path";

const external = "packages/external/";
const ipc = "src/domain/ipc/";
const platform = "src/common/platform.ts";
/** @param {string} path */
const feature = (path) => /^src\/features\/([^/]+)/.exec(path)?.[1];
/** @param {string} path */
const isApp = (path) => /^src\/(app\/|(?:App|main)(?:\.tsx)?$)/.test(path);
/** @param {string} path */
const isSpecimen = (path) => /\.(?:stories|properties|rules|story-helpers)(?:\.tsx?)?$/.test(path);

/**
 * @param {string} file Project-relative, with slash separators on every OS.
 * @param {string} source
 */
export function violation(file, source) {
  const adapter = file.startsWith(external);
  if (source.startsWith("@tauri-apps/") && !adapter) {
    return "Only packages/external may depend on the Tauri SDK.";
  }
  if (source.startsWith("@sandy/external")) {
    if (source === "@sandy/external" && file.startsWith(ipc)) return;
    if (source === "@sandy/external/desktop" && file === platform) return;
    return "Use a domain operation or common/platform, not the external client.";
  }
  if (!source.startsWith(".")) {
    if (adapter && !source.startsWith("@tauri-apps/")) {
      return "External adapters must be independent of Sandy and UI libraries.";
    }
    if (file.startsWith("src/domain/") && !source.startsWith("vite-plus/test")) {
      return "Domain code must be independent of UI libraries and SDKs.";
    }
    if (source.startsWith("/") || source.startsWith("src/")) {
      return "Use relative paths for internal modules.";
    }
    return;
  }

  const target = posix.join(posix.dirname(file), source.split(/[?#]/)[0]).replace(/\/$/, "");
  if (adapter) {
    if (!target.startsWith(external)) return "External adapters cannot import application code.";
    return;
  }
  if (!target.startsWith("src/")) return "Use a package entry point for dependencies outside src.";
  if (file.startsWith("src/test/")) return;
  if (target.startsWith("src/test/")) {
    if (isSpecimen(file)) return;
    return "Application code cannot import test fixtures.";
  }
  if (isSpecimen(target) && !isSpecimen(file))
    return "Application code cannot import stories or properties.";
  if (file.endsWith(".stories.tsx") && target === "src/App") return;
  if (!isApp(file) && isApp(target)) return "Only the composition root may depend on app modules.";
  if (file.startsWith("src/domain/") && !target.startsWith("src/domain/")) {
    return "Domain modules may only depend on other domain modules.";
  }
  if ((target.startsWith(ipc) || target === "src/domain/ipc") && !file.startsWith("src/domain/")) {
    return "Use domain models and operations, not IPC DTOs.";
  }
  const slice = feature(target);
  if (slice && slice !== feature(file)) {
    if (file.startsWith("src/common/")) return "Shared code cannot depend on features.";
    const root = `src/features/${slice}`;
    if (![root, `${root}/index`, `${root}/index.ts`].includes(target)) {
      return `Import ${slice} through its public index.ts.`;
    }
  }
}

export default {
  meta: { name: "sandy" },
  rules: {
    boundaries: {
      /** @param {{cwd: string, filename: string, report: (finding: {node: object, message: string}) => void}} context */
      create(context) {
        const file = relative(context.cwd, context.filename).split(sep).join("/");
        if (!file.startsWith("src/") && !file.startsWith(external)) return {};
        /** @param {{source?: {value?: unknown}}} node */
        function check(node) {
          if (!node.source) return;
          const source = node.source.value;
          const message =
            typeof source === "string"
              ? violation(file, source)
              : "Use a literal import so the module boundary can be checked.";
          if (message) context.report({ node: node.source, message });
        }
        return {
          /** @param {object} node */
          Program(node) {
            if (
              !file.startsWith(external) &&
              !isApp(file) &&
              !(file.startsWith("src/styles/") && isSpecimen(file)) &&
              !/^src\/(common|domain|features|test)\//.test(file) &&
              file !== "src/vite-env.d.ts"
            ) {
              context.report({
                node,
                message: "Put code in a feature, common, domain, or the app composition root.",
              });
            }
          },
          ImportDeclaration: check,
          ExportNamedDeclaration: check,
          ExportAllDeclaration: check,
          ImportExpression: check,
          TSImportType: check,
        };
      },
    },
  },
};
