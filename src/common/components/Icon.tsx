import type { ReactNode } from "react";

const paths = {
  box: (
    <>
      <path d="m3 7 9-4 9 4v10l-9 4-9-4z" />
      <path d="M3 7l9 5 9-5M12 12v9" />
    </>
  ),
  create: (
    <>
      <path d="m12 3 8 4.5v8L12 20l-8-4.5v-8Z" />
      <path d="m4 7.5 8 4.5 8-4.5M12 12v8M20 16v6M17 19h6" />
    </>
  ),
  template: (
    <>
      <path d="M6 3h8l5 5v13H6Z" />
      <path d="M14 3v6h5M9 13h7M9 17h7" />
    </>
  ),
  settings: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="8" cy="6" r="2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="12" r="2" fill="currentColor" stroke="none" />
      <circle cx="10" cy="18" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.8 10.2a2.2 2.2 0 0 1 4.4 0c0 1.8-2.2 1.8-2.2 3" />
      <circle cx="12" cy="16.2" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  "chevron-right": <path d="m9 5 7 7-7 7" />,
  back: <path d="m15 5-7 7 7 7" />,
  dune: (
    <>
      <path d="M2 19c3-7 7-12 10-12s7 5 10 12z" />
      <path d="M8 19c2-4 5-7 8-7" />
    </>
  ),
  plus: <path d="M12 4v16M4 12h16" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />,
  kit: (
    <>
      <path d="m3 7 9-4 9 4-9 4z" />
      <path d="m3 12 9 4 9-4M3 17l9 4 9-4" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M10 4h4M6 7l1 13h10l1-13" />
      <path d="M10 11v6m4-6v6" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  play: <path d="M7 4 20 12 7 20Z" />,
  stop: <rect x="5" y="5" width="14" height="14" rx="2" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11.7v4.3" />
      <circle cx="12" cy="8.2" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  refresh: (
    <>
      <path d="M21 11a9 9 0 1 0-2 7" />
      <path d="M21 3v8h-8" />
    </>
  ),
  code: <path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18" />,
  // Official Model Context Protocol mark from modelcontextprotocol.io, scaled onto the 24px grid. Its tight loops need the mark's lighter stroke weight to stay legible beside the other rail icons.
  mcp: (
    <g strokeWidth={1.5}>
      <path d="M3.42 11.36L11.56 3.22c1.12-1.13 2.94-1.13 4.07 0 1.12 1.12 1.12 2.94 0 4.07l-6.15 6.14" />
      <path d="m9.56 13.35 6.07-6.06c1.12-1.13 2.94-1.13 4.07 0l.04.04c1.12 1.12 1.12 2.94 0 4.07l-7.36 7.36c-.38.37-.38.98 0 1.35l1.51 1.52" />
      <path d="m13.59 5.25-6.02 6.02c-1.12 1.12-1.12 2.95 0 4.07 1.13 1.12 2.95 1.12 4.07 0l6.02-6.02" />
    </g>
  ),
  bulb: <path d="M8 16a7 7 0 1 1 8 0v3H8Zm1 6h6M12 1V0M3 5 1 3m20 2 2-2" />,
  check: <path d="m5 12 4 4L19 6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="m7 9 3 3-3 3m6 0h4" />
    </>
  ),
  shield: (
    <>
      <path d="m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6Z" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  clipboard: (
    <>
      <rect x="5" y="5" width="14" height="17" rx="2" />
      <rect x="9" y="2" width="6" height="5" rx="1" />
      <path d="m9 15 2 2 4-4" />
    </>
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />,
  "folder-plus": (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M12 11v6m-3-3h6" />
    </>
  ),
  "file-plus": (
    <>
      <path d="M6 3h8l5 5v13H6Z" />
      <path d="M14 3v6h5M12 12v6m-3-3h6" />
    </>
  ),
  more: (
    <>
      <circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  maximize: (
    <>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4l11-11-4-4L4 16v4Z" />
      <path d="m13 7 4 4" />
    </>
  ),
  key: (
    <>
      <path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" />
      <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "eye-off": (
    <>
      <path d="M10.7 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a18.2 18.2 0 0 1-3.4 4.4" />
      <path d="M6.6 6.6A18 18 0 0 0 2 12s3.6 7 10 7a10.4 10.4 0 0 0 5.4-1.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m3 3 18 18" />
    </>
  ),
  update: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16V8m-3.5 3.5L12 8l3.5 3.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.6-4-9s1.3-6.4 4-9Z" />
    </>
  ),
  // Decorative motifs for the name-derived sandbox tile; kept here so avatars share the app's stroke weight and sizing instead of shipping a second set.
  cactus: (
    <>
      <path d="M10 21V8a2 2 0 0 1 4 0v13" />
      <path d="M10 14H8a2 2 0 0 1-2-2V9" />
      <path d="M14 16h2a2 2 0 0 0 2-2v-3" />
      <path d="M9 21h6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </>
  ),
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />,
  palm: (
    <>
      <path d="M11 21c0-5 1-9 4-12" />
      <path d="M15 9c-3-3-6-3-9-1m9 1c1-4 4-5 7-4m-7 4c3 1 5 3 6 6m-6-6c-4 1-6 3-7 6" />
      <path d="M8 21h6" />
    </>
  ),
  tent: (
    <>
      <path d="M3 20 12 4l9 16Z" />
      <path d="m9.5 20 2.5-6 2.5 6" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5Z" />
    </>
  ),
  wave: (
    <>
      <path d="M3 8c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0" />
      <path d="M3 15c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0" />
    </>
  ),
  shell: (
    <>
      <path d="M12 21 4 12a8 8 0 0 1 16 0Z" />
      <path d="M12 21V4M12 21 6.3 6.3M12 21l5.7-14.7" />
    </>
  ),
  campfire: (
    <>
      <path d="M12 3c3 4 4 6 4 9a4 4 0 0 1-8 0c0-3 1-5 4-9Z" />
      <path d="m3 17 18 4M21 17 3 21" />
    </>
  ),
  mountain: (
    <>
      <path d="m2 19 7-12 4 7 2-3 7 8Z" />
      <path d="m7.5 9 1.5-2 1.5 2" />
    </>
  ),
  map: (
    <>
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z" />
      <path d="M9 3v15m6-12v15" />
    </>
  ),
  flag: <path d="M5 21V3m0 0h13l-2 4 2 4H5" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7Z" />,
  leaf: (
    <>
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </>
  ),
  cloud: <path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z" />,
  anchor: (
    <>
      <circle cx="12" cy="5" r="2.5" />
      <path d="M12 7.5V21M5 13H2a10 10 0 0 0 20 0h-3" />
    </>
  ),
  sailboat: (
    <>
      <path d="M12 2v15" />
      <path d="M11 4 4 16h7Z" />
      <path d="M13 7l5 9h-5Z" />
      <path d="M3 18c6 2 12 2 18 0l-3 4H6Z" />
    </>
  ),
  telescope: (
    <>
      <path d="M13 4 21 2l1.5 5-8 2Z" />
      <path d="M14 6.5 6 10l1 2.5 8-3.5" />
      <path d="M10 13 7 21m3-8 4 8M10 13v-3" />
    </>
  ),
  hourglass: (
    <>
      <path d="M7 3h10v4l-4 5 4 5v4H7v-4l4-5-4-5Z" />
      <path d="M9 6h6m-6 12h6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;
export const iconNames = Object.keys(paths) as IconName[];

/* Info and help also appear at 15–19px in info tips and notices, where the shared 1.8 stroke lands under a pixel and the ring and stem blur into gray. Thicken the stroke as these shrink so the marks stay readable, and keep the canonical 1.8 at the 22px the rest of the set is drawn for. */
const OPTICAL_STROKE = new Set<IconName>(["info", "help"]);

function strokeWidth(name: IconName, size: number) {
  if (!OPTICAL_STROKE.has(name)) return 1.8;
  return Math.min(2.8, Math.max(1.8, (1.8 * 22) / size));
}

export default function Icon({
  name,
  size = 22,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth(name, size)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className ? `icon ${className}` : "icon"}
    >
      {paths[name]}
    </svg>
  );
}
