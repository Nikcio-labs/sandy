import type { Provider } from "../../domain/catalog";
import { normalizeRepository } from "../../common/lib/providerSources";

export {
  isAbsoluteLocalPath,
  normalizeLocalPath,
  normalizeProviderLocation,
  normalizeRepository,
  providerLocationIsValid,
  repositoryIsValid,
} from "../../common/lib/providerSources";

export const folderBasename = (path: string) =>
  path
    .trim()
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() ?? "";

export const defaultProviderLabel = (kind: Provider["kind"], repository: string) =>
  kind === "local" ? folderBasename(repository) : normalizeRepository(repository);
