import { useEffect, useId, useRef, useState } from "react";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import { useDialogBackdropClose } from "../../common/hooks/useDialogBackdropClose";
import Icon from "../../common/components/Icon";
import { create, remove, rename } from "../../domain/desktop";

export interface ExplorerEntry {
  name: string;
  path: string;
  isFolder: boolean;
}

export type ExplorerDialogState =
  | { kind: "create-file"; parentPath: string }
  | { kind: "create-folder"; parentPath: string }
  | { kind: "rename"; entry: ExplorerEntry }
  | { kind: "delete"; entry: ExplorerEntry; hasUnsavedEdits: boolean };

const utf8 = new TextEncoder();

function hasUnpairedSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function validateName(value: string): string | null {
  if (!value) return "Enter a name.";
  if (value === "." || value === "..") return "Name cannot be . or ..";
  if (value.includes("/")) return "Name cannot contain /.";
  if (hasUnpairedSurrogate(value)) return "Name must be valid Unicode.";
  if (utf8.encode(value).length > 255) return "Name must be 255 bytes or fewer.";
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || (code >= 127 && code <= 159)) {
      return "Name cannot contain control characters.";
    }
  }
  return null;
}

export function ExplorerDialog({
  sandbox,
  state,
  onComplete,
  onClose,
}: {
  sandbox: string;
  state: ExplorerDialogState;
  onComplete: (result:
    | { kind: "create-file"; name: string; path: string }
    | { kind: "create-folder"; name: string; path: string }
    | { kind: "rename"; entry: ExplorerEntry; newName: string; newPath: string }
    | { kind: "delete"; entry: ExplorerEntry },
  ) => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const actionLock = useRef(false);
  const initialName = state.kind === "rename" ? state.entry.name : "";
  const [value, setValue] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node?.open) node?.showModal();
    if (state.kind === "delete") {
      node?.querySelector<HTMLButtonElement>("button")?.focus();
      return;
    }
    const field = input.current;
    if (!field) return;
    field.focus();
    if (state.kind === "rename") {
      const dot = state.entry.isFolder ? -1 : state.entry.name.lastIndexOf(".");
      field.setSelectionRange(0, dot > 0 ? dot : state.entry.name.length);
    }
  }, [state]);

  const close = () => {
    if (actionLock.current) return;
    dialog.current?.close();
  };
  const backdrop = useDialogBackdropClose(close);

  const title =
    state.kind === "create-file"
      ? "New file"
      : state.kind === "create-folder"
        ? "New folder"
        : state.kind === "rename"
          ? `Rename ${state.entry.name}`
          : `Delete ${state.entry.name}?`;

  const description =
    state.kind === "create-file"
      ? `Create an empty file in ${state.parentPath}.`
      : state.kind === "create-folder"
        ? `Create a folder in ${state.parentPath}.`
        : state.kind === "rename"
          ? `Enter a new name for ${state.entry.path}.`
          : state.entry.isFolder
            ? `This permanently deletes the folder ${state.entry.path} and everything inside it. If this folder is shared with your computer, the files are deleted there too.`
            : `This permanently deletes the file ${state.entry.path}. If this folder is shared with your computer, the file is deleted there too.`;

  const unchanged = state.kind === "rename" && value === state.entry.name;
  const nameError =
    state.kind !== "delete" && value.length > 0 ? validateName(value) : null;

  const submit = async () => {
    if (actionLock.current) return;
    if (state.kind !== "delete") {
      const invalid = validateName(value);
      if (invalid) {
        setError(invalid);
        return;
      }
      if (unchanged) return;
    }
    actionLock.current = true;
    setBusy(true);
    setError(null);
    try {
      if (state.kind === "create-file" || state.kind === "create-folder") {
        const path = await create(
          sandbox,
          state.parentPath,
          value,
          state.kind === "create-folder",
        );
        onComplete({ kind: state.kind, name: value, path });
      } else if (state.kind === "rename") {
        const newPath = await rename(sandbox, state.entry.path, value);
        onComplete({ kind: "rename", entry: state.entry, newName: value, newPath });
      } else {
        await remove(sandbox, state.entry.path);
        onComplete({ kind: "delete", entry: state.entry });
      }
      dialog.current?.close();
    } catch (failure) {
      setError(String(failure));
      actionLock.current = false;
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => {
        if (actionLock.current) event.preventDefault();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      {...backdrop}
    >
      <div aria-busy={busy}>
        <div className="sectionhead">
          <h2 id={`${id}-title`}>{title}</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close dialog"
            aria-disabled={busy || undefined}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-description`}>
          {description}
        </p>
        {state.kind === "delete" && state.hasUnsavedEdits && (
          <p className="banner" role="alert">
            Unsaved edits in the open preview will also be discarded.
          </p>
        )}
        {state.kind === "delete" ? (
          <>
            {error && (
              <ErrorBanner title="Couldn’t delete item.">
                <p>{error}</p>
              </ErrorBanner>
            )}
            <div className="actionbar end">
              <button
                type="button"
                className="btn"
                aria-disabled={busy || undefined}
                onClick={close}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn danger"
                aria-disabled={busy || undefined}
                onClick={() => void submit()}
              >
                {busy ? (
                  <>
                    <span className="spinner" /> Deleting…
                  </>
                ) : error ? (
                  "Retry delete"
                ) : (
                  <>
                    <Icon name="trash" size={16} />{" "}
                    {state.entry.isFolder ? "Delete folder" : "Delete file"}
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="field" htmlFor={`${id}-name`}>
              {state.kind === "create-folder" ? "Folder name" : "File name"}
              <input
                ref={input}
                id={`${id}-name`}
                className="fieldcontrol"
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  state.kind === "create-file"
                    ? "notes.md"
                    : state.kind === "create-folder"
                      ? "scripts"
                      : undefined
                }
                value={value}
                readOnly={busy}
                aria-disabled={busy || undefined}
                onChange={(event) => {
                  if (busy) return;
                  setValue(event.target.value);
                  setError(null);
                }}
              />
            </label>
            {(nameError || error) && (
              <ErrorBanner
                title={
                  state.kind === "rename"
                    ? "Couldn’t rename item."
                    : state.kind === "create-folder"
                      ? "Couldn’t create folder."
                      : "Couldn’t create file."
                }
              >
                <p>{nameError ?? error}</p>
              </ErrorBanner>
            )}
            <div className="actionbar end">
              <button
                type="button"
                className="btn"
                aria-disabled={busy || undefined}
                onClick={close}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={!value || !!nameError || unchanged}
                aria-disabled={busy || undefined}
                onClick={(event) => {
                  if (busy) event.preventDefault();
                }}
              >
                {busy
                  ? state.kind === "rename"
                    ? "Renaming…"
                    : "Creating…"
                  : state.kind === "create-file"
                    ? "Create file"
                    : state.kind === "create-folder"
                      ? "Create folder"
                      : "Rename"}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
