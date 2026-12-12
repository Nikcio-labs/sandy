import { useEffect, useRef, useState } from "react";
import type { Catalog, KitArguments, KitOption, Provider } from "../../../domain/catalog";
import {
  discoverKits,
  getProviders,
  pickTemplatePath,
  pickWorkspace,
} from "../../../domain/catalog";
import { argumentsAreValid, isCompatibleMixin, resolvedArguments, transferInputs } from "../kit";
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
import { useLaunchProgress } from "../../../common/hooks/useLaunchProgress";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import { useBusyReporting } from "../../../common/hooks/useBusyReporting";
import { actionErrorMessage } from "../../../common/lib/actionTimeout";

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
  const [step, setStep] = useState(0);
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [providersRevision, setProvidersRevision] = useState(0);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [agent, setAgent] = useState<KitOption | null>(null);
  const [mixins, setMixins] = useState<KitOption[]>([]);
  const [values, setValues] = useState<KitArguments>({});
  const [agentSearch, setAgentSearch] = useState("");
  const [mixinSearch, setMixinSearch] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [name, setName] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [mountless, setMountless] = useState(false);
  const [savePath, setSavePath] = useState("");
  const [busy, setBusy] = useState<
    "discover" | "save" | "launch" | "workspace" | "path" | "load" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedTemplate | null>(null);
  const [launched, setLaunched] = useState(false);
  const [copyNotice, setCopyNotice] = useState("");
  const lock = useRef(false);
  const editingId = templateId;
  const [loaded, setLoaded] = useState(false);
  const manualDiscovery = useRef(false);

  // Step 0 lists the saved provider configuration but cannot edit it. Load it
  // up front so the list and discovery share exactly what is on disk; a load
  // failure is retried from the error banner.
  useEffect(() => {
    let active = true;
    setProvidersLoading(true);
    getProviders()
      .then((result) => {
        if (active) setProviders(result);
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
        setWorkspace(details.template.workspace);
        setMountless(!details.template.workspace);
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

  // Editing saved pins must work offline. A manual refresh takes precedence
  // over this background lookup, even if the lookup finishes last.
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

  const selectedKits = agent ? [agent, ...mixins] : [];
  // Discovery describes the configured releases. A template may pin a different
  // release for each selection, even after an explicit refresh.
  const kits = [...(catalog?.kits ?? [])];
  for (const selected of selectedKits) {
    if (!kits.some((kit) => kit.id === selected.id)) kits.push(selected);
  }
  const compatible = agent ? kits.filter((kit) => isCompatibleMixin(kit, agent)) : [];
  const matchingMixins = compatible.filter(
    (kit) =>
      (!providerFilter || kit.providerId === providerFilter) &&
      `${kit.name} ${kit.description} ${kit.source}`
        .toLowerCase()
        .includes(mixinSearch.trim().toLowerCase()),
  );
  const mixinGroups = [...new Set(matchingMixins.map((kit) => kit.providerId))];
  const agents = kits.filter(
    (kit) =>
      kit.kind !== "mixin" &&
      `${kit.name} ${kit.description} ${kit.source}`
        .toLowerCase()
        .includes(agentSearch.trim().toLowerCase()),
  );
  const providerLabel = (providerId: string) =>
    providers?.find((provider) => provider.id === providerId)?.label ??
    (providerId === "builtin" ? "Built-in agents" : providerId);
  const inputValid = argumentsAreValid(selectedKits, values);
  const request: SaveTemplateRequest | null = agent
    ? {
        name: name.trim(),
        workspace: mountless ? "" : workspace.trim(),
        agent,
        mixins,
        arguments: resolvedArguments(selectedKits, values),
        ...(savePath.trim() ? { savePath: savePath.trim() } : {}),
      }
    : null;
  const updateRequest: UpdateTemplateRequest | null =
    editingId && agent
      ? {
          name: name.trim(),
          workspace: mountless ? "" : workspace.trim(),
          agent,
          mixins,
          arguments: resolvedArguments(selectedKits, values),
        }
      : null;

  const moveTo = (next: number) => {
    setError(null);
    // Later steps render from the discovery snapshot; without one, send the
    // user back to the provider step instead of showing a blank page.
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

  const discover = async (refresh = false) => {
    if (editingId && !loaded) return;
    manualDiscovery.current = true;
    if (lock.current || !providers) return;
    lock.current = true;
    setBusy("discover");
    setError(null);
    try {
      const result = await discoverKits(providers, refresh);
      if (!mounted.current) return;
      setCatalog(result);
      setProviderFilter("");
      setStep(1);
    } catch (failure) {
      if (mounted.current) setError(String(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const browse = async (target: "workspace" | "path") => {
    if (lock.current) return;
    lock.current = true;
    setBusy(target);
    setError(null);
    try {
      const path = await (target === "workspace" ? pickWorkspace() : pickTemplatePath());
      if (path && mounted.current) {
        if (target === "workspace") {
          setWorkspace(path);
        } else {
          setSavePath(path);
        }
      }
    } catch (failure) {
      if (mounted.current) setError(String(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  const launch = async (template: SavedTemplate) => {
    // Always pass the saved configuration's name, not a generated launch label.
    await launchProgress.run((onProgress) =>
      launchTemplate(
        {
          id: template.id,
          name: template.name,
          workspace: template.workspace,
        },
        onProgress,
      ),
    );
    if (!mounted.current) return;
    setLaunched(true);
  };

  const submit = async (shouldLaunch: boolean) => {
    if (lock.current || !request) return;
    if (
      !inputValid ||
      !request.name ||
      (!mountless && !request.workspace) ||
      !mixins.every((kit) => isCompatibleMixin(kit, request.agent))
    ) {
      setError(
        mountless
          ? "Choose a compatible agent and mixins, complete required kit inputs, and enter a project name."
          : "Choose a compatible agent and mixins, complete required kit inputs, and enter a project name and workspace.",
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
        setBusy("launch");
        await launch(result);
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

  const removeMixin = (kit: KitOption) => {
    setMixins((previous) => previous.filter((item) => item.id !== kit.id));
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
    values,
    providers,
    providersLoading,
    reloadProviders,
    catalog,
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
    changeArgument,
    inputValid,
    request,
    updateRequest,
    name,
    setName,
    workspace,
    setWorkspace,
    mountless,
    setMountless,
    savePath,
    setSavePath,
    submit,
    browse,
    saved,
    launched,
    launchPhase: launchProgress.phase,
    launchOutput: launchProgress.output,
    copyNotice,
    retryLaunch,
    copy,
  };
}
