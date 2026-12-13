import { useEffect, useId } from "react";
import "./BootSplash.css";

/**
 * Seamless animated startup graphic shown while the first setup check runs.
 *
 * In the dedicated splash window (`transparent`), it floats framelessly over
 * the desktop with transparent margins so its ambient shadow never clips. In
 * the main window it renders centered over `--paper` before the app reveals.
 */
export default function BootSplash({ transparent = false }: { transparent?: boolean }) {
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${prefix}-${name}`;

  useEffect(() => {
    if (!transparent) return;
    // The app stylesheet paints `--paper` on `body`; toggling a class keeps
    // root transparency under `style-src 'self'` CSP and restores it on unmount.
    document.documentElement.classList.add("splash-window-root");
    return () => {
      document.documentElement.classList.remove("splash-window-root");
    };
  }, [transparent]);

  return (
    <div
      className={transparent ? "loading loading-splash" : "loading"}
      role="status"
      aria-live="polite"
    >
      <div className="splash-stage">
        <div className="splash-graphic">
          <svg
            className="splash-art"
            viewBox="0 0 320 200"
            width="320"
            height="200"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <linearGradient id={id("sky")} x1="0.04" y1="0" x2="0.86" y2="0.92">
                <stop offset="0%" stopColor="#155ca8" />
                <stop offset="32%" stopColor="#2889dc" />
                <stop offset="66%" stopColor="#72c7ff" />
                <stop offset="90%" stopColor="#d4eeff" />
                <stop offset="100%" stopColor="#ffe7bb" />
              </linearGradient>

              <radialGradient id={id("dawn")} cx="0.78" cy="0.3" r="0.7">
                <stop offset="0%" stopColor="#fff4be" stopOpacity="0.64" />
                <stop offset="42%" stopColor="#ffd173" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#ffd173" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={id("sun-glow")} cx="0.5" cy="0.5" r="0.5">
                <stop offset="0%" stopColor="#fff8d1" stopOpacity="0.76" />
                <stop offset="44%" stopColor="#ffdc80" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#ffdc80" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={id("sun-core")} cx="0.38" cy="0.34" r="0.68">
                <stop offset="0%" stopColor="#fffde8" />
                <stop offset="56%" stopColor="#ffeb9f" />
                <stop offset="100%" stopColor="#ffd062" />
              </radialGradient>

              <linearGradient id={id("ray")} x1="0.5" y1="0" x2="0.5" y2="1">
                <stop offset="0%" stopColor="#fff8d4" stopOpacity="0.3" />
                <stop offset="65%" stopColor="#fff4c2" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#fff4c2" stopOpacity="0" />
              </linearGradient>

              <linearGradient id={id("dune-far")} x1="0.28" y1="0" x2="0.72" y2="1">
                <stop offset="0%" stopColor="#ffe296" />
                <stop offset="100%" stopColor="#f2b04d" />
              </linearGradient>

              <linearGradient id={id("dune-mid")} x1="0.2" y1="0" x2="0.85" y2="1">
                <stop offset="0%" stopColor="#f9b54e" />
                <stop offset="100%" stopColor="#de7d26" />
              </linearGradient>

              <linearGradient id={id("dune-hero")} x1="0.2" y1="0.06" x2="0.72" y2="0.96">
                <stop offset="0%" stopColor="#ffdc7a" />
                <stop offset="46%" stopColor="#f9a93c" />
                <stop offset="100%" stopColor="#e27c22" />
              </linearGradient>

              <linearGradient id={id("dune-shade")} x1="0.12" y1="0" x2="0.9" y2="1">
                <stop offset="0%" stopColor="#db7428" />
                <stop offset="100%" stopColor="#b64f15" />
              </linearGradient>

              <linearGradient id={id("crest-glow")} x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#fff5cc" stopOpacity="0" />
                <stop offset="28%" stopColor="#fff5cc" stopOpacity="0.62" />
                <stop offset="78%" stopColor="#fff8db" stopOpacity="0.82" />
                <stop offset="100%" stopColor="#fff8db" stopOpacity="0" />
              </linearGradient>

              <linearGradient id={id("dune-front-a")} x1="0.12" y1="0" x2="0.88" y2="1">
                <stop offset="0%" stopColor="#f8b244" />
                <stop offset="56%" stopColor="#e38427" />
                <stop offset="100%" stopColor="#c56218" />
              </linearGradient>

              <linearGradient id={id("dune-front-b")} x1="0.44" y1="0" x2="0.56" y2="1">
                <stop offset="0%" stopColor="#c65314" />
                <stop offset="38%" stopColor="#933608" />
                <stop offset="100%" stopColor="#752704" />
              </linearGradient>

              <linearGradient id={id("front-rim")} x1="0" y1="0.5" x2="1" y2="0.5">
                <stop offset="0%" stopColor="#ffc578" stopOpacity="0.25" />
                <stop offset="48%" stopColor="#ffdb9c" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#ffc578" stopOpacity="0.25" />
              </linearGradient>

              <radialGradient id={id("cheek")} cx="0.5" cy="0.5" r="0.5">
                <stop offset="0%" stopColor="#e26022" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#e26022" stopOpacity="0" />
              </radialGradient>

              <linearGradient id={id("wind")} x1="0" y1="0.5" x2="1" y2="0.5">
                <stop offset="0%" stopColor="#fff8d6" stopOpacity="0" />
                <stop offset="50%" stopColor="#fff8d6" stopOpacity="0.86" />
                <stop offset="100%" stopColor="#fff8d6" stopOpacity="0" />
              </linearGradient>

              <linearGradient id={id("horizon-wave")} x1="0" y1="0.5" x2="1" y2="0.5">
                <stop offset="0%" stopColor="#fff3c4" stopOpacity="0" />
                <stop offset="50%" stopColor="#fff3c4" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#fff3c4" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Sky and sunlit atmosphere */}
            <rect width="320" height="200" fill={`url(#${id("sky")})`} />
            <rect className="splash-dawn" width="320" height="200" fill={`url(#${id("dawn")})`} />

            {/* Rising sun, rotating beams, and expanding solar halos */}
            <g className="splash-sun-rise">
              <g transform="translate(248 51)">
                <g className="splash-sunbeams">
                  {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle, index) => {
                    const length = index % 2 === 0 ? 74 : 56;
                    const halfWidth = index % 2 === 0 ? 7.5 : 5.5;
                    return (
                      <polygon
                        key={angle}
                        points={`${-halfWidth},0 ${halfWidth},0 1.6,${length} -1.6,${length}`}
                        fill={`url(#${id("ray")})`}
                        transform={`rotate(${angle})`}
                      />
                    );
                  })}
                </g>
                <circle className="splash-halo splash-halo-a" r="23" />
                <circle className="splash-halo splash-halo-b" r="23" />
                <circle r="48" fill={`url(#${id("sun-glow")})`} />
                <circle className="splash-sun-orb" r="20.5" fill={`url(#${id("sun-core")})`} />
              </g>
            </g>

            {/* Far and mid parallax dunes */}
            <g className="splash-dune-far">
              <path
                d="M-8 122 C44 96, 86 92, 134 110 C190 130, 250 96, 328 106 L328 208 L-8 208 Z"
                fill={`url(#${id("dune-far")})`}
              />
            </g>

            <g className="splash-dune-mid">
              <path
                d="M-8 134 C66 122, 122 128, 184 114 C236 102, 278 106, 328 118 L328 208 L-8 208 Z"
                fill={`url(#${id("dune-mid")})`}
              />
            </g>

            {/* Hero dune (Sandy) */}
            <g className="splash-dune-hero">
              <path
                d="M-8 136 C44 122, 96 90, 144 55 C155 47, 168 46, 180 54 C222 80, 268 106, 328 116 L328 208 L-8 208 Z"
                fill={`url(#${id("dune-hero")})`}
              />
              <path
                d="M169 49 C176 50, 184 55, 195 64 C226 88, 270 108, 328 116 L328 148 C270 138, 224 116, 196 92 C181 78, 174 63, 169 49 Z"
                fill={`url(#${id("dune-shade")})`}
                opacity="0.9"
              />
              <path
                d="M6 131 C54 116, 100 87, 144 55 C153 49, 162 47, 171 49"
                fill="none"
                stroke={`url(#${id("crest-glow")})`}
                strokeWidth="2.6"
                strokeLinecap="round"
              />

              {/* Sandy's expressive face */}
              <g className="splash-face">
                <ellipse cx="120" cy="110" rx="11" ry="5.8" fill={`url(#${id("cheek")})`} />
                <ellipse cx="198" cy="119" rx="11" ry="5.8" fill={`url(#${id("cheek")})`} />

                <g transform="translate(137 98)">
                  <g className="splash-eye">
                    <ellipse rx="9.2" ry="10" transform="rotate(-11)" fill="#2a190f" />
                    <circle cx="-2.6" cy="-3.4" r="3.1" fill="#fffdf7" />
                    <circle cx="2.9" cy="3.1" r="1.2" fill="#fffdf7" opacity="0.72" />
                  </g>
                </g>

                <g transform="translate(182 105)">
                  <g className="splash-eye">
                    <ellipse rx="9.2" ry="10" transform="rotate(-9)" fill="#2a190f" />
                    <circle cx="-2.6" cy="-3.4" r="3.1" fill="#fffdf7" />
                    <circle cx="2.9" cy="3.1" r="1.2" fill="#fffdf7" opacity="0.72" />
                  </g>
                </g>

                <path
                  d="M147.5 110.5 Q157 121.5 169.5 113.5"
                  fill="none"
                  stroke="#2a190f"
                  strokeWidth="3.8"
                  strokeLinecap="round"
                />
              </g>
            </g>

            {/* Foreground sweeping dunes */}
            <g className="splash-dune-front-a">
              <path
                d="M-8 134 C58 128, 122 152, 200 160 C252 165, 290 156, 328 144 L328 208 L-8 208 Z"
                fill={`url(#${id("dune-front-a")})`}
              />
              <path
                d="M-4 134 C60 128, 122 152, 200 160 C252 165, 290 156, 324 145"
                fill="none"
                stroke="#ffeba8"
                strokeWidth="1.6"
                opacity="0.58"
              />
            </g>

            <g className="splash-dune-front-b">
              <path
                d="M-8 164 C74 176, 152 152, 232 154 C272 155, 300 160, 328 166 L328 208 L-8 208 Z"
                fill={`url(#${id("dune-front-b")})`}
              />
              <path
                d="M-4 164 C74 176, 152 152, 232 154 C272 155, 300 160, 324 165"
                fill="none"
                stroke={`url(#${id("front-rim")})`}
                strokeWidth="1.5"
              />
              {/* Seamless luminous shimmer gliding along the foreground dune ridge */}
              <path
                className="splash-horizon-wave"
                d="M-4 164 C74 176, 152 152, 232 154 C272 155, 300 160, 324 165"
                stroke={`url(#${id("horizon-wave")})`}
              />
            </g>

            {/* Wind-swept sunlit sand shimmer ribbons */}
            <g className="splash-winds">
              <path
                className="splash-wind splash-wind-1"
                d="M16 125 C64 110, 108 82, 150 51"
                stroke={`url(#${id("wind")})`}
              />
              <path
                className="splash-wind splash-wind-2"
                d="M10 135 C72 132, 134 156, 214 162"
                stroke={`url(#${id("wind")})`}
              />
              <path
                className="splash-wind splash-wind-3"
                d="M196 156 C244 156, 282 152, 316 144"
                stroke={`url(#${id("wind")})`}
              />
            </g>

            {/* Drifting sunlit sand motes and glints */}
            <g className="splash-motes">
              <circle className="splash-mote splash-mote-1" cx="76" cy="84" r="1.9" />
              <circle className="splash-mote splash-mote-2" cx="118" cy="62" r="1.5" />
              <circle className="splash-mote splash-mote-3" cx="206" cy="76" r="1.7" />
              <circle className="splash-mote splash-mote-4" cx="282" cy="92" r="1.6" />
              <circle className="splash-mote splash-mote-5" cx="44" cy="110" r="1.4" />
              <path
                className="splash-sparkle splash-sparkle-1"
                d="M214 43 L215.4 47.2 L219.6 48.6 L215.4 50 L214 54.2 L212.6 50 L208.4 48.6 L212.6 47.2 Z"
              />
              <path
                className="splash-sparkle splash-sparkle-2"
                d="M104 42 L105.1 45.3 L108.4 46.4 L105.1 47.5 L104 50.8 L102.9 47.5 L99.6 46.4 L102.9 45.3 Z"
              />
            </g>
          </svg>

          <div className="splash-sheen" aria-hidden="true" />

          <div className="splash-overlay">
            <span className="splash-wordmark">Sandy</span>
            <span className="splash-status">Getting ready…</span>
          </div>
        </div>
      </div>
    </div>
  );
}
