import { useId } from "react";

const anchoredMenuPlacement =
  "The popup portals to the nearest dialog or document.body, prefers below, flips above when space is tight, clamps 8px from viewport edges, and repositions on capture-phase scroll and resize.";

export const storyRules = {
  avatars: [
    "A name hashes deterministically with (hash * 31 + charCode) % 997, so the same name maps to the same tile across surfaces such as lists and the inspector.",
    "The hash selects from 25 glyphs and 8 tints (default brand plus blue, sand, green, red, violet, teal, and rose).",
    "hash % 25 selects the glyph while floor(hash / 25) % 8 selects the tint, so the two are not tied to the same digits.",
    "Nothing is stored: renaming a sandbox immediately changes its tile everywhere.",
  ],
  statePills: [
    "The label strips a leading • or ○ and surrounding whitespace, then capitalizes the first character; an empty result becomes Unknown.",
    "State matching is case-insensitive: running gets the green running tint, stopped stays neutral, and every other value uses inactive styling.",
    "A text label is always present; the status dot is decorative (aria-hidden) and color only reinforces the label.",
  ],
  statusStrip: [
    "StatusStrip always renders a fixed 36px slot, even when empty, so a strip appearing or clearing never shifts content below it.",
    "The sentence is the stable message in a role=status region; optional detail is clamped to one line with the full text in its title tooltip.",
    "The action button only renders when both actionLabel and onAction are supplied and can be disabled while retrying.",
  ],
  sandboxSunrise: [
    "Dunes is a decorative illustration (aria-hidden=true); awake=true keeps the sun above the ridge and awake=false lowers it 36px.",
    "The inspector pairs Dunes with a StatePill and labeled Start/Open, Stop, Restart, and Remove actions; this story mirrors that pattern with a Stop/Start toggle, so state never relies on the illustration.",
    "The sun transition is 600ms and the shared reduced-motion rule removes it when prefers-reduced-motion: reduce.",
  ],
  fields: [
    "Field labels wire via htmlFor/id (or an explicit aria-label), and controls that expose help or validation connect that text through aria-describedby; SwitchField has no help or validation props, while checkbox and radio accept only a static validation object.",
    "Secret fields are write-only: values are masked with a reveal toggle, and stored credentials are never displayed.",
    "Auto-growing textareas grow with content up to maxRows and then scroll; mono switches to monospace and disables spellcheck by default.",
    "PathField pairs the text input with a caller-supplied Browse action, and SearchField requires an explicit label because its magnifier is decorative.",
    "Checkbox and radio are labeled native inputs (radios share a name to group); SwitchField is a button with role=switch and aria-checked.",
  ],
  validationStates: [
    "Live validation covers text, textarea, select, combobox, path, and secret fields; checkbox, radio, and switch controls do not take the validate/showValidation lifecycle.",
    "Validators run after the first edit or blur; prefilled fields stay neutral until then unless showValidation is set (for example after a submit attempt).",
    "A caller-provided validation object displays immediately regardless of touched state.",
    "Invalid fields get a red border, aria-invalid, and a role=alert message; valid fields get a green border and only render role=status feedback when the validation supplies a message.",
    "Shared checks: CLI names start with a letter or number and allow dots, underscores, and hyphens; ports are 1–65535; URLs are complete http/https URLs without credentials; kit values must match the provider's whole-value pattern; required values cannot be blank while optional blanks can stay neutral. Settings JSON values must parse to an object or array.",
  ],
  openSelect: [
    "The trigger is a button with role=combobox and listbox semantics, opening an app-styled listbox in a portal to the nearest dialog or document.body.",
    "The visible trigger carries the label and combobox semantics; the hidden native select remains in the form for submission and change propagation but is aria-hidden, tabIndex=-1, and pointer-events none.",
    anchoredMenuPlacement,
    "An outside pointerdown closes the menu; ArrowUp/ArrowDown open it when closed and move the highlight when open; Enter/Space open or choose; Escape closes an open menu and stops propagation; Tab closes.",
    "Disabled options cannot be chosen, the highlighted option scrolls within the popup only, and validation uses the shared field styling and feedback.",
  ],
  comboboxClosed: [
    "The input is caller-owned: typing accepts custom text, and the caller validates the final value.",
    "Options are deduplicated before display; opening a prefilled field shows all options because filtering starts only after the user types while the popup is open.",
    "Filtering uses a case-insensitive substring match on the trimmed typed value; no matches shows the optional empty hint.",
    "The input is role=combobox with aria-autocomplete=list linked to the option listbox, and it uses the shared field validation feedback.",
  ],
  comboboxOpen: [
    "ArrowUp/ArrowDown open the popup when closed and move the highlight when open; pointer hover also moves the highlight.",
    "Enter chooses the highlighted match, or falls through to the surrounding form or dialog when no match exists.",
    "Escape closes the popup first and stops propagation so a second Escape reaches the dialog; an outside pointerdown closes the popup.",
    anchoredMenuPlacement,
    "Option pointerdown calls preventDefault so a mouse pick keeps the input focused; the active option scrolls inside the popup only.",
  ],
  choiceCards: [
    "Each card is a label wrapping a real native radio or checkbox input; the input is visually hidden but keeps keyboard, form, and screen-reader semantics.",
    "The whole card is clickable, and focus-within draws the focus ring on the card.",
    "Radio cards in the same group share a name so choosing one deselects the rest; checkbox cards toggle independently.",
    "Checked cards add .selected (with the brand border and check mark), and disabled inputs block changes.",
  ],
  infoTip: [
    "The trigger is a focusable span with role=img, tabIndex=0, and the explanation as its aria-label—not a button—so it can sit inside clickable cards without nested controls.",
    "It opens on pointer enter or focus and closes on pointer leave, blur, or Escape.",
    "The bubble is portaled to document.body so cards and scroll containers cannot clip or cover it, and marked aria-hidden=true so the trigger's aria-label is the single announced explanation.",
    "Placement prefers below the trigger, flips above when space is tight, keeps 8px from viewport edges, and repositions on capture-phase scroll and resize.",
  ],
  launchConsole: [
    "The output block is a focusable role=log with an accessible label; the phase line is role=status, hidden for output or null phases, and shows a spinner in every rendered non-ready phase.",
    "Each line strips ANSI CSI and OSC escapes, keeps the final non-empty frame of carriage-return progress, removes control and bidi characters, and middle-truncates lines longer than 4096 characters with an ellipsis.",
    "Streamed output is batched (30ms) into a bounded buffer that keeps the newest 1000 lines.",
    'The console auto-follows the tail with scrollIntoView({ block: "nearest" }) to keep output in view without intentionally scrolling the page.',
    "Retries keep earlier output above a blank separator, and stale callbacks from an older attempt are ignored.",
  ],
  markdownView: [
    "Renders GFM headings with anchors, aligned tables, footnotes with back-links, collapsible <details>/<summary> sections, syntax-highlighted code and diff fences, Mermaid diagrams rendered to SVG data URIs, resolved local images, and https:// external images with referrerpolicy=\"no-referrer\" and loading=\"lazy\".",
    "Sanitizes rendered HTML fragments with DOMPurify and recursion bounds, stripping forms, inline styles, event handlers, scripts, iframes, and insecure http:// images.",
    "When onToggleTask is supplied, task checkboxes become interactive (role=checkbox, tabIndex=0, clickable and Space/Enter toggleable) to update drafts live; otherwise they render read-only.",
    "Intercepts link clicks: #anchor links scroll to matching footnotes or headings, relative/absolute paths invoke onOpenFile, external http:// and https:// links open in the system browser, and unsafe schemes stay inert.",
    "Documents above 250,000 characters show a truncation note while keeping the source intact; empty documents render an empty-state note.",
  ],
  htmlView: [
    "Renders HTML files inside an isolated <iframe sandbox=\"allow-scripts\" referrerpolicy=\"no-referrer\" allow=\"\"> with an opaque origin so scripts and HTTPS resources work while access to Sandy's DOM, IPC bridge, cookies, popups, downloads, forms, and top-level navigation remain blocked.",
    "In the desktop app, Sandy serves the preview from an ephemeral loopback HTTP server bound to 127.0.0.1 with strict Host validation, dotfile/symlink/traversal blocking, an explicit web-asset allowlist, tokenized asset CORS for sandboxed module scripts and fonts while the main HTML document has no CORS headers, and its own CSP allowing https: requests and local sandbox assets while blocking connect-src to host/loopback services; the CSP cannot prevent a script from navigating its own frame to another loopback URL, though the sandboxed opaque origin keeps that response unreadable.",
    "Before registering server previews, HtmlView slices to the 500,000 UTF-16 code unit limit without splitting surrogate pairs, strips <base>, meta-refresh, and untrusted CSP meta tags while keeping scripts, styles, and HTTPS assets, and rewrites root-relative local src/href/srcset and CSS url(...) paths relative to the HTML file's directory; the server applies the same root-relative rewrite to url(...) and @import in local .css assets, hidden previews release their handle and re-register when shown, excess connections over the 16-connection cap receive a 503 Service Unavailable response, and stale or superseded handles are closed.",
    "In browser testing mode and Storybook, falls back to srcDoc with an injected host-protection CSP (connect-src https:, object-src 'none', base-uri 'none', form-action 'none') after the same document cleanup; local assets are confined to the file directory and encoded separators, dotfiles, and traversal escapes are rejected.",
    "Resolves local relative images in <img>, <source srcset>, CSS url(...), and inline style attributes with a real srcset candidate parser and CSS token scanner that preserve data URLs, commas, strings, comments, escapes, and quoted parentheses without cancelling sibling fetches.",
    "In the packaged app, a missing or rejected preview handle shows Preview unavailable with a Retry preview action instead of a srcDoc frame blocked by the host CSP.",
    "Documents above 500,000 UTF-16 code units show a truncation note while Text mode retains the loaded content; empty documents render an empty-state note and stale image reads are ignored after context changes.",
  ],
  notifications: [
    "Success toasts use role=status and error toasts use role=alert.",
    "ToastHost is a polite aria-live and aria-atomic region fixed to the bottom-right in the app.",
    "Notices stay visible until the user dismisses them or a newer notice replaces them.",
    "Dismissal adds .leaving and requests dismissal after the 120ms exit transition; every close button is labeled Dismiss notification.",
  ],
  detailPane: [
    "Pane is a full-window section named by its label that replaces the host list; the header stays pinned above the scrollable body, and a hairline appears once the body scrolls.",
    "The back button is labeled Back to <backLabel>; optional leading, context, subtitle, and actions fill the header.",
    "The heading has tabIndex=-1 and receives focus once when the pane becomes active; setting active=false resets focus-on-open for the next activation.",
  ],
  splash: [
    "The splash root is role=status with aria-live=polite; the SVG artwork and sheen are aria-hidden so only the status text is announced.",
    "With transparent, it adds splash-window-root to documentElement for CSP-safe root transparency and removes the class on unmount; the window entry applies it before the first render so the splash never flashes the paper background.",
    "The main-window view centers over --paper; the transparent splash-window view uses a frameless layout.",
    "Animations only run under prefers-reduced-motion: no-preference; reduced motion renders the completed static graphic.",
  ],
} as const;

export function BehaviorRules({ rules }: { rules: readonly string[] }) {
  const titleId = useId();
  return (
    <section className="behavior-rules" aria-labelledby={titleId}>
      <h3 id={titleId} className="behavior-rules-title">
        How it works in the app
      </h3>
      <ul className="behavior-rules-list">
        {rules.map((rule, index) => (
          <li key={`${index}-${rule}`}>{rule}</li>
        ))}
      </ul>
    </section>
  );
}
