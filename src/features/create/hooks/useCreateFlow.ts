import { useEffect, useMemo, useRef, useState } from "react";
import type { Catalog, KitArguments, KitOption, Provider } from "../../../domain/catalog";
import {
  discoverKits,
  getProviders,
  pickTemplatePath,
  pickWorkspace,
} from "../../../domain/catalog";
import {
  applyProviderRefreshes,
  isCompatibleMixin,
  kitLabel,
  resolvedArguments,
  sortAgents,
  transferInputs,
  validateAdditionalWorkspaceTarget,
  validateTemplateName,
  validateTemplateSavePath,
  validateWorkspaceHostPath,
  type AdditionalWorkspaceDraft,
} from "../kit";
import {
  launchTemplate,
  readTemplateDetails,
  saveTemplate,
  updateTemplate,
} from "../../../domain/templates";
import type {
  SavedTemplate,
  SaveTemplateRequest,
  UpdateTemplateRequest,
} from "../../../domain/templates";
import { listMcpServers } from "../../../domain/mcp";
import type { McpServer } from "../../../domain/mcp";
import { listSandboxes } from "../../../domain/sandbox";
import {
  launchSecretDraftError,
  saveLaunchSecrets,
  type LaunchSecretDraft,
  type LaunchSecretDrafts,
} from "../../templates";
import { useLaunchProgress } from "../../../common/hooks/useLaunchProgress";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { useBusyReporting } from "../../../common/hooks/useBusyReporting";
import { useTrustedProviders } from "../../../common/hooks/useTrustedProviders";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { useKitValidation } from "./useKitValidation";

export interface CreateFlowOptions {
  onBusyChange?: (busy: boolean) => void;
  /** Present when the wizard edits an existing template instead of creating one. */
  templateId?: string;
  /** Called with the saved template once save_template or update_template succeeds. */
  onSaved?: (template: SavedTemplate) => void;
}

export function useCreateFlow({ onBusyChange, templateId, onSaved }: CreateFlowOptions) {
  const mounted = useMountedRef();
  const launchProgress = useLaunchProgress();
  const trustedProviders = useTrustedProviders();
  const [step, setStep] = useState(0);
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [providersRevision, setProvidersRevision] = useState(0);
  const [providerSelection, setProviderSelection] = useState<Record<string, boolean>>({});
  const [freshCatalogs, setFreshCatalogs] = useState<Record<string, Catalog>>({});
  const [freshProvider, setFreshProvider] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [mcpServers, setMcpServers] = useState<McpServer[] | null>(null);
  const [mcpServersLoading, setMcpServersLoading] = useState(true);
  const [mcpServersError, setMcpServersError] = useState<string | null>(null);
  const [mcpServersRevision, setMcpServersRevision] = useState(0);
  const [selectedMcpServers, setSelectedMcpServers] = useState<string[]>([]);
  const [agent, setAgent] = useState<KitOption | null>(null);
  const [mixins, setMixins] = useState<KitOption[]>([]);
  const [values, setValues] = useState<KitArguments>({});
  const [agentSearch, setAgentSearch] = useState("");
  const [mixinSearch, setMixinSearch] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [name, setName] = useState("");
  const [hasWorkspace, setHasWorkspace] = useState(false);
  const [workspace, setWorkspace] = useState("");
  const [workspaceClone, setWorkspaceClone] = useState(false);
  const [additionalWorkspaces, setAdditionalWorkspaces] = useState<AdditionalWorkspaceDraft[]>([]);
  const nextAdditionalId = useRef(1);
  const [savePath, setSavePath] = useState("");
  const [busy, setBusy] = useState<
    "discover" | "save" | "secrets" | "launch" | "workspace" | "path" | "load" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedTemplate | null>(null);
  const [launchSecretsOpen, setLaunchSecretsOpen] = useState(false);
  const [secretDrafts, setSecretDrafts] = useState<LaunchSecretDrafts>({});
  const [secretsRefresh, setSecretsRefresh] = useState(0);
  const [launched, setLaunched] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [launchSummary, setLaunchSummary] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const lock = useRef(false);
  const editingId = templateId;
  const [loaded, setLoaded] = useState(false);
  const manualDiscovery = useRef(false);
  const discoveryCache = useRef(new Map<string, Catalog>());

  // Step 0 edits the provider selection for this wizard only. Load the saved configuration up front so the toggles default to Settings; a load failure is retried from the error banner.
  useEffect(() => {
    let active = true;
    setProvidersLoading(true);
    getProviders()
      .then((result) => {
        if (!active) return;
        setProviders(result);
        setProviderSelection(
          Object.fromEntries(result.map((provider) => [provider.id, provider.enabled])),
        );
        setFreshCatalogs({});
        discoveryCache.current.clear();
      })
      .catch((failure) => {
        if (active) setError(String(failure));
      })
      .finally(() => {
        if (active) setProvidersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [providersRevision]);

  // MCP selection is optional, so a failed listing stays separate from the wizard's blocking error and never clears saved selections.
  useEffect(() => {
    let active = true;
    setMcpServersLoading(true);
    listMcpServers()
      .then((result) => {
        if (!active) return;
        setMcpServers(result);
        setMcpServersError(null);
      })
      .catch((failure) => {
        if (active) setMcpServersError(actionErrorMessage(failure));
      })
      .finally(() => {
        if (active) setMcpServersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mcpServersRevision]);

  useEffect(() => {
    if (!templateId) return;
    let active = true;
    setBusy("load");
    readTemplateDetails(templateId)
      .then((details) => {
        if (!active) return;
        setCatalog({ kits: [details.agent, ...details.mixins], warnings: [] });
        setAgent(details.agent);
        setMixins(details.mixins);
        setValues(details.arguments);
        setName(details.template.name);
        setHasWorkspace(Boolean(details.template.workspace));
        setWorkspace(details.template.workspace);
        setWorkspaceClone(details.template.workspaceClone);
        setAdditionalWorkspaces(
          details.template.additionalWorkspaces.map((mount) => ({
            ...mount,
            id: `ws-${nextAdditionalId.current++}`,
          })),
        );
        setSelectedMcpServers([...new Set(details.template.mcpServers ?? [])]);
        setStep(details.mixins.length ? 2 : 1);
        setLoaded(true);
      })
      .catch((failure) => {
        if (active) setError(String(failure));
      })
      .finally(() => {
        if (active) setBusy(null);
      });
    return () => {
      active = false;
    };
  }, [templateId]);

  // Editing saved pins must work offline. A manual refresh takes precedence over this background lookup, even if the lookup finishes last.
  useEffect(() => {
    if (!loaded || !providers) return;
    let active = true;
    discoverKits(providers)
      .then((result) => {
        if (active && !manualDiscovery.current) setCatalog(result);
      })
      .catch((failure) => {
        if (!active || manualDiscovery.current) return;
        setCatalog((previous) =>
          previous ? { ...previous, warnings: [`Discovery failed: ${String(failure)}`] } : null,
        );
      });
    return () => {
      active = false;
    };
  }, [loaded, providers]);

  useBusyReporting(busy !== null, onBusyChange);

  const providerEnabled = (provider: Provider) => providerSelection[provider.id] ?? provider.enabled;
  const selectedProviders = (providers ?? []).filter(providerEnabled);
  const freshEntries = selectedProviders.flatMap((provider) => {
    const fresh = freshCatalogs[provider.id];
    return fresh ? [{ provider, catalog: fresh }] : [];
  });

  const selectedKits = useMemo(() => agent ? [agent, ...mixins] : [], [agent, mixins]);
  // Discovery describes the configured releases. A template may pin a different release for each selection, even after an explicit refresh.
  const kits = [...(catalog?.kits ?? [])];
  for (const selected of selectedKits) {
    if (!kits.some((kit) => kit.id === selected.id)) kits.push(selected);
  }
  const compatible = agent ? kits.filter((kit) => isCompatibleMixin(kit, agent)) : [];
  const matchingMixins = compatible.filter(
    (kit) =>
      (!providerFilter || kit.providerId === providerFilter) &&
      `${kitLabel(kit)} ${kit.name} ${kit.description} ${kit.source}`
        .toLowerCase()
        .includes(mixinSearch.trim().toLowerCase()),
  );
  const mixinGroups = [...new Set(matchingMixins.map((kit) => kit.providerId))];
  const agents = sortAgents(
    kits.filter(
      (kit) =>
        kit.kind !== "mixin" &&
        `${kitLabel(kit)} ${kit.name} ${kit.description} ${kit.source}`
          .toLowerCase()
          .includes(agentSearch.trim().toLowerCase()),
    ),
  );
  const providerLabel = (providerId: string) =>
    providers?.find((provider) => provider.id === providerId)?.label ??
    (providerId === "builtin" ? "Built-in agents" : providerId);
  const validation = useKitValidation(selectedKits, values);
  const resolvedAdditional = additionalWorkspaces.map(({ path, target, readOnly }) => ({
    path: path.trim(),
    target: target.trim(),
    readOnly,
  }));
  const request: SaveTemplateRequest | null = agent
    ? {
        name: name.trim(),
        workspace: hasWorkspace ? workspace.trim() : "",
        ...(hasWorkspace && workspaceClone ? { workspaceClone: true } : {}),
        ...(resolvedAdditional.length ? { additionalWorkspaces: resolvedAdditional } : {}),
        agent,
        mixins,
        arguments: resolvedArguments(selectedKits, values),
        mcpServers: selectedMcpServers,
        ...(savePath.trim() ? { savePath: savePath.trim() } : {}),
      }
    : null;
  const updateRequest: UpdateTemplateRequest | null =
    editingId && agent
      ? {
          name: name.trim(),
          workspace: hasWorkspace ? workspace.trim() : "",
          ...(hasWorkspace && workspaceClone ? { workspaceClone: true } : {}),
          ...(resolvedAdditional.length ? { additionalWorkspaces: resolvedAdditional } : {}),
          agent,
          mixins,
          arguments: resolvedArguments(selectedKits, values),
          mcpServers: selectedMcpServers,
        }
      : null;

  const moveTo = (next: number) => {
    setError(null);
    // Later steps render from the discovery snapshot; without one, send the user back to the provider step instead of showing a blank page.
    if (next > 0 && !catalog) {
      setStep(0);
      return;
    }
    setStep(next);
  };

  const reloadProviders = () => {
    setError(null);
    setProvidersRevision((revision) => revision + 1);
  };

  const toggleProvider = (providerId: string, enabled: boolean) => {
    setProviderSelection((previous) => ({ ...previous, [providerId]: enabled }));
    setError(null);
  };

  const trustProvider = async (provider: Provider) => {
    setError(null);
    try {
      await trustedProviders.trust(provider.repository);
    } catch (failure) {
      if (mounted.current) setError(String(failure));
    }
  };

  const fetchFreshKits = async (provider: Provider) => {
    if (lock.current || freshProvider !== null || !providerEnabled(provider)) return;
    lock.current = true;
    setFreshProvider(provider.id);
    setError(null);
    try {
      // Discover one provider so its refreshed kits can replace the cached snapshot for that source without refetching the others.
      const result = await discoverKits([{ ...provider, enabled: true }], true);
      if (!mounted.current) return;
      setFreshCatalogs((previous) => ({
        ...previous,
        [provider.id]: {
          kits: result.kits.filter((kit) => kit.providerId === provider.id),
          warnings: result.warnings,
        },
      }));
    } catch (failure) {
      if (mounted.current) setError(String(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setFreshProvider(null);
    }
  };

  const discover = async () => {
    if (editingId && !loaded) return;
    manualDiscovery.current = true;
    if (lock.current || !providers || !selectedProviders.length) return;
    lock.current = true;
    setBusy("discover");
    setError(null);
    try {
      // Keep the saved list shape and only replace each enabled flag so a selection that matches Settings still hits the stored catalog.
      const discoveryProviders = providers.map((provider) => ({
        ...provider,
        enabled: providerEnabled(provider),
      }));
      const signature = JSON.stringify(discoveryProviders);
      const cached = discoveryCache.current.get(signature);
      const result = cached ?? (await discoverKits(discoveryProviders));
      discoveryCache.current.set(signature, result);
      if (!mounted.current) return;
      setCatalog(applyProviderRefreshes(result, freshEntries));
      setProviderFilter("");
      setStep(1);
    } catch (failure) {
      if (mounted.current) setError(String(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const addMainWorkspace = () => {
    setHasWorkspace(true);
    setError(null);
  };

  const removeMainWorkspace = () => {
    setHasWorkspace(false);
    setWorkspace("");
    setWorkspaceClone(false);
    setError(null);
  };

  const addAdditionalWorkspace = () => {
    const id = `ws-${nextAdditionalId.current++}`;
    setAdditionalWorkspaces((previous) => [
      ...previous,
      { id, path: "", target: "", readOnly: false },
    ]);
    setError(null);
  };

  const updateAdditionalWorkspace = (
    id: string,
    patch: Partial<Omit<AdditionalWorkspaceDraft, "id">>,
  ) => {
    setAdditionalWorkspaces((previous) =>
      previous.map((mount) => (mount.id === id ? { ...mount, ...patch } : mount)),
    );
    setError(null);
  };

  const removeAdditionalWorkspace = (id: string) => {
    setAdditionalWorkspaces((previous) => previous.filter((mount) => mount.id !== id));
    setError(null);
  };

  const browse = async (target: "workspace" | "path" | { additional: string }) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(target === "path" ? "path" : "workspace");
    setError(null);
    try {
      const path = await (target === "path" ? pickTemplatePath() : pickWorkspace());
      if (path && mounted.current) {
        if (target === "workspace") {
          setHasWorkspace(true);
          setWorkspace(path);
        } else if (target === "path") {
          setSavePath(path);
        } else {
          updateAdditionalWorkspace(target.additional, { path });
        }
      }
    } catch (failure) {
      if (mounted.current) setError(String(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const updateSecretDraft = (service: string, draft: LaunchSecretDraft) => {
    setSecretDrafts((previous) => ({ ...previous, [service]: draft }));
  };

  const clearSecretDraft = (service: string) => {
    setSecretDrafts((previous) => {
      if (!(service in previous)) return previous;
      const next = { ...previous };
      delete next[service];
      return next;
    });
  };

  const shouldPromptSecrets = async (template: SavedTemplate): Promise<boolean> => {
    if (!(template.credentials?.length)) return false;
    try {
      const existing = await withActionTimeout(
        ACTION_TIMEOUT_MS,
        "Could not check existing sandboxes in time.",
        () => listSandboxes(),
      );
      return !existing.some((sandbox) => sandbox.name === template.name);
    } catch {
      // If we cannot check existing sandboxes, err on the side of offering secrets so a fresh launch is never stripped of its credentials step.
      return true;
    }
  };

  const launch = async (template: SavedTemplate) => {
    setResumed(false);
    setLaunchSummary(null);
    // Always pass the saved configuration's name, not a generated launch label.
    const outcome = await launchProgress.run((onProgress) =>
      launchTemplate(
        {
          id: template.id,
          name: template.name,
          // Omit the override when the template has no workspace so the saved configuration applies; an empty override would turn the launch mountless and drop the template's mounts.
          ...(template.workspace ? { workspace: template.workspace } : {}),
        },
        onProgress,
      ),
    );
    if (!mounted.current) return;
    setResumed(outcome.resumed);
    setLaunchSummary(outcome.summary || null);
    setLaunched(true);
  };

  const submit = async (shouldLaunch: boolean) => {
    if (lock.current || !request) return;
    const nameError = validateTemplateName(name);
    const mainError = hasWorkspace ? validateWorkspaceHostPath(workspace) : null;
    const additionalValid = additionalWorkspaces.every(
      (mount) =>
        validateWorkspaceHostPath(mount.path) === null &&
        validateAdditionalWorkspaceTarget(mount.target) === null,
    );
    // Save and Save & launch are both blocked: the wizard only writes environments sbx can launch, and it never drops configured folders.
    const extraOnly = !hasWorkspace && additionalWorkspaces.length > 0;
    const savePathError = editingId ? null : validateTemplateSavePath(savePath);
    if (
      !validation.inputValid ||
      nameError !== null ||
      mainError !== null ||
      !additionalValid ||
      extraOnly ||
      savePathError !== null ||
      !mixins.every((kit) => isCompatibleMixin(kit, request.agent))
    ) {
      setError(
        extraOnly
          ? "Docker Sandboxes requires a main workspace for additional workspaces. Add one, or remove the additional workspaces."
          : (nameError ??
              mainError ??
              savePathError ??
              "Choose a compatible agent and tools, complete required inputs, and fix any workspace validation issues."),
      );
      return;
    }
    lock.current = true;
    setBusy("save");
    setError(null);
    let persisted = false;
    try {
      const result = editingId
        ? await updateTemplate(editingId, updateRequest!)
        : await saveTemplate(request);
      persisted = true;
      if (!mounted.current) return;
      setSaved(result);
      // The template exists on disk from here on, launch or not.
      onSaved?.(result);
      if (shouldLaunch) {
        if (await shouldPromptSecrets(result)) {
          if (!mounted.current) return;
          setLaunchSecretsOpen(true);
        } else {
          if (!mounted.current) return;
          setBusy("launch");
          await launch(result);
        }
      }
    } catch (failure) {
      if (mounted.current) {
        setError(
          `${persisted ? "Template saved, but the sandbox could not be launched. " : ""}${actionErrorMessage(failure)}`,
        );
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const beginLaunch = async () => {
    if (lock.current || !saved) return;
    lock.current = true;
    setError(null);
    try {
      if (await shouldPromptSecrets(saved)) {
        if (!mounted.current) return;
        setLaunchSecretsOpen(true);
      } else {
        if (!mounted.current) return;
        setBusy("launch");
        await launch(saved);
      }
    } catch (failure) {
      if (mounted.current) setError(actionErrorMessage(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const confirmLaunchWithSecrets = async () => {
    if (lock.current || !saved) return;
    const draftError = launchSecretDraftError(secretDrafts);
    if (draftError) {
      setError(draftError);
      return;
    }
    lock.current = true;
    setError(null);
    try {
      const hasPendingSecrets = Object.values(secretDrafts).some((draft) =>
        Boolean(draft.value.trim()),
      );
      if (hasPendingSecrets) {
        setBusy("secrets");
        let savedAny = false;
        try {
          await saveLaunchSecrets(saved.name, secretDrafts, (service) => {
            savedAny = true;
            if (mounted.current) clearSecretDraft(service);
          });
        } finally {
          if (savedAny && mounted.current) {
            setSecretsRefresh((token) => token + 1);
          }
        }
        if (!mounted.current) return;
      }
      setLaunchSecretsOpen(false);
      setBusy("launch");
      await launch(saved);
    } catch (failure) {
      if (mounted.current) setError(actionErrorMessage(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const openLaunchSecrets = () => {
    if (lock.current || !saved?.credentials?.length) return;
    setError(null);
    setLaunchSecretsOpen(true);
  };

  const closeLaunchSecrets = () => {
    if (lock.current) return;
    setError(null);
    setLaunchSecretsOpen(false);
  };

  const retryLaunch = async () => {
    if (lock.current || !saved) return;
    lock.current = true;
    setBusy("launch");
    setError(null);
    try {
      await launch(saved);
    } catch (failure) {
      if (mounted.current) setError(actionErrorMessage(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const copy = async () => {
    if (!saved) return;
    try {
      await navigator.clipboard.writeText(saved.content);
      setCopyNotice("YAML copied to clipboard.");
    } catch (failure) {
      setCopyNotice(
        `Couldn’t copy YAML. Select the preview to copy it manually. ${String(failure)}`,
      );
    }
  };

  const selectAgent = (kit: KitOption) => {
    setAgent(kit);
    setMixins((previous) =>
      previous.filter((mixin) => mixin.name !== kit.name && isCompatibleMixin(mixin, kit)),
    );
    setError(null);
  };

  const toggleMixin = (kit: KitOption, checked: boolean) => {
    setMixins((previous) =>
      checked ? [...previous, kit] : previous.filter((item) => item.id !== kit.id),
    );
  };

  const toggleMcpServer = (name: string, checked: boolean) => {
    setSelectedMcpServers((previous) =>
      checked
        ? previous.includes(name)
          ? previous
          : [...previous, name]
        : previous.filter((item) => item !== name),
    );
  };

  const reloadMcpServers = () => {
    setMcpServersError(null);
    setMcpServersRevision((revision) => revision + 1);
  };

  const removeMixin = (kit: KitOption) => {
    setMixins((previous) => previous.filter((item) => item.id !== kit.id));
  };

  const moveMixin = (fromIndex: number, toIndex: number) => {
    setMixins((previous) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= previous.length ||
        toIndex >= previous.length ||
        fromIndex === toIndex
      ) {
        return previous;
      }
      const next = [...previous];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const replaceMixin = (from: KitOption, to: KitOption) => {
    setMixins((previous) => previous.map((kit) => (kit.id === from.id ? to : kit)));
    setValues((previous) => transferInputs(previous, from, to));
  };

  const changeArgument = (kitId: string, argument: string, value: string) => {
    setValues((previous) => ({
      ...previous,
      [kitId]: { ...previous[kitId], [argument]: value },
    }));
  };

  const editing = Boolean(editingId);

  return {
    /** True when the wizard edits an existing template instead of creating one. */
    editing,
    loaded,
    step,
    moveTo,
    busy,
    error,
    /** All selected kits (agent first); drives argument validity and the review. */
    selectedKits,
    providers,
    providersLoading,
    reloadProviders,
    providerSelection,
    toggleProvider,
    trustedProviders: trustedProviders.list,
    trustingProvider: trustedProviders.trusting,
    reloadTrustedProviders: trustedProviders.reload,
    trustProvider,
    freshProvider,
    fetchFreshKits,
    catalog,
    mcpServers,
    mcpServersLoading,
    mcpServersError,
    selectedMcpServers,
    toggleMcpServer,
    reloadMcpServers,
    discover,
    agents,
    agent,
    agentSearch,
    setAgentSearch,
    selectAgent,
    compatible,
    matchingMixins,
    mixinGroups,
    mixins,
    mixinSearch,
    setMixinSearch,
    providerFilter,
    setProviderFilter,
    providerLabel,
    toggleMixin,
    replaceMixin,
    removeMixin,
    moveMixin,
    changeArgument,
    validation,
    request,
    updateRequest,
    name,
    setName,
    hasWorkspace,
    workspace,
    setWorkspace,
    workspaceClone,
    setWorkspaceClone,
    addMainWorkspace,
    removeMainWorkspace,
    additionalWorkspaces,
    addAdditionalWorkspace,
    updateAdditionalWorkspace,
    removeAdditionalWorkspace,
    savePath,
    setSavePath,
    submit,
    browse,
    saved,
    launchSecretsOpen,
    secretDrafts,
    secretsRefresh,
    updateSecretDraft,
    clearSecretDraft,
    beginLaunch,
    confirmLaunchWithSecrets,
    openLaunchSecrets,
    closeLaunchSecrets,
    launched,
    resumed,
    launchSummary,
    launchPhase: launchProgress.phase,
    launchLines: launchProgress.lines,
    copyNotice,
    retryLaunch,
    copy,
  };
}
