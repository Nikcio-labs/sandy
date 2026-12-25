import { useEffect, useId } from "react";
import "./BootSplash.css";

const SPLASH_ROOT_CLASS = "splash-window-root";

/** The app stylesheet paints `--paper` on `body`; a root class keeps the splash transparent under `style-src 'self'` CSP. */
export function setSplashWindowRoot(active: boolean) {
  document.documentElement.classList.toggle(SPLASH_ROOT_CLASS, active);
}

/**
 * Seamless animated startup graphic modeled directly on the Sandy app icon.
 *
 * In the dedicated splash window (`transparent`), the living squircle floats framelessly over the desktop with transparent margins so its ambient shadow never clips. In the main window it renders centered over `--paper` before the app reveals.
 */
export default function BootSplash({ transparent = false }: { transparent?: boolean }) {
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${prefix}-${name}`;

  useEffect(() => {
    if (!transparent) return;
    setSplashWindowRoot(true);
    return () => {
      setSplashWindowRoot(false);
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
            viewBox="0 0 256 256"
            width="256"
            height="256"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              {/* Sky palette sampled from the app icon */}
              <linearGradient id={id("sky")} x1="0.48" y1="0" x2="0.16" y2="0.62">
                <stop offset="0%" stopColor="#359df5" />
                <stop offset="36%" stopColor="#52b1f9" />
                <stop offset="76%" stopColor="#80ccfc" />
                <stop offset="100%" stopColor="#a3e0fc" />
              </linearGradient>

              {/* Soft atmospheric glow radiating around the rising sun */}
              <radialGradient id={id("sun-aura")} cx="0.5" cy="0.5" r="0.5">
                <stop offset="0%" stopColor="#fff7d4" stopOpacity="0.56" />
                <stop offset="48%" stopColor="#bce7ff" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#bce7ff" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={id("sun-core")} cx="0.42" cy="0.38" r="0.66">
                <stop offset="0%" stopColor="#fff2c2" />
                <stop offset="68%" stopColor="#feebb4" />
                <stop offset="100%" stopColor="#fde4a3" />
              </radialGradient>

              {/* Hero dune warm sunlit-to-tangerine 3D volume */}
              <linearGradient id={id("hero-sand")} x1="0.18" y1="0.14" x2="0.72" y2="0.88">
                <stop offset="0%" stopColor="#fde082" />
                <stop offset="22%" stopColor="#fdc358" />
                <stop offset="52%" stopColor="#f59b32" />
                <stop offset="80%" stopColor="#e87b1e" />
                <stop offset="100%" stopColor="#d76214" />
              </linearGradient>

              <radialGradient id={id("hero-sunlight")} cx="0.26" cy="0.24" r="0.52">
                <stop offset="0%" stopColor="#ffe89b" stopOpacity="0.64" />
                <stop offset="46%" stopColor="#fdca62" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#fdca62" stopOpacity="0" />
              </radialGradient>

              <linearGradient id={id("hero-rim")} x1="0" y1="0.9" x2="0.95" y2="0.05">
                <stop offset="0%" stopColor="#fff0b5" stopOpacity="0.2" />
                <stop offset="50%" stopColor="#ffefb0" stopOpacity="0.82" />
                <stop offset="86%" stopColor="#ffe596" stopOpacity="0.68" />
                <stop offset="100%" stopColor="#ffe596" stopOpacity="0" />
              </linearGradient>

              <linearGradient id={id("right-shadow")} x1="0.12" y1="0" x2="0.92" y2="1">
                <stop offset="0%" stopColor="#ca6a2e" />
                <stop offset="46%" stopColor="#bf5c28" />
                <stop offset="100%" stopColor="#b35021" />
              </linearGradient>

              {/* Soft warm espresso gradients inside Sandy's glossy eyes */}
              <radialGradient id={id("eye-left")} cx="0.34" cy="0.74" r="0.72">
                <stop offset="0%" stopColor="#522916" />
                <stop offset="54%" stopColor="#35190f" />
                <stop offset="100%" stopColor="#241009" />
              </radialGradient>

              <radialGradient id={id("eye-right")} cx="0.4" cy="0.74" r="0.72">
                <stop offset="0%" stopColor="#462112" />
                <stop offset="54%" stopColor="#2b130b" />
                <stop offset="100%" stopColor="#1e0c06" />
              </radialGradient>

              {/* Foreground interlocking golden dune waves */}
              <linearGradient id={id("front-left")} x1="0.32" y1="0" x2="0.48" y2="0.96">
                <stop offset="0%" stopColor="#fedb86" />
                <stop offset="12%" stopColor="#fab74c" />
                <stop offset="42%" stopColor="#ee8d28" />
                <stop offset="78%" stopColor="#e2761d" />
                <stop offset="100%" stopColor="#d46417" />
              </linearGradient>

              <linearGradient id={id("front-right")} x1="0.42" y1="0.02" x2="0.54" y2="0.98">
                <stop offset="0%" stopColor="#fdd378" />
                <stop offset="18%" stopColor="#f7a338" />
                <stop offset="58%" stopColor="#eb8624" />
                <stop offset="100%" stopColor="#dc701b" />
              </linearGradient>

              {/* Softly feathered sunlit highlight for dune crests */}
              <filter id={id("soft-glow")} x="-8%" y="-20%" width="116%" height="140%">
                <feGaussianBlur stdDeviation="1.5" />
              </filter>

              <linearGradient id={id("crest-shimmer")} x1="0" y1="0.5" x2="1" y2="0.5">
                <stop offset="0%" stopColor="#fff7d4" stopOpacity="0" />
                <stop offset="50%" stopColor="#fff7d4" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#fff7d4" stopOpacity="0" />
              </linearGradient>

              {/* Tactile fine sand grain texture matching the painterly icon material */}
              <filter id={id("sand-grain")} x="0%" y="0%" width="100%" height="100%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.88"
                  numOctaves="3"
                  seed="11"
                  stitchTiles="stitch"
                  result="noise"
                />
                <feColorMatrix type="saturate" values="0" in="noise" result="mono" />
                <feComponentTransfer in="mono">
                  <feFuncR type="linear" slope="1.5" intercept="-0.25" />
                  <feFuncG type="linear" slope="1.5" intercept="-0.25" />
                  <feFuncB type="linear" slope="1.5" intercept="-0.25" />
                  <feFuncA type="linear" slope="0.34" />
                </feComponentTransfer>
              </filter>

              <clipPath id={id("dunes-clip")}>
                <path d="M-8 158 C38 134, 86 84, 118 64 C131 56, 145 55, 159 63 C196 84, 224 110, 264 124 L264 264 L-8 264 Z" />
              </clipPath>
            </defs>

            {/* Clear luminous sky */}
            <rect width="256" height="256" fill={`url(#${id("sky")})`} />

            {/* Soft glowing butter-cream sun rising behind Sandy's right slope */}
            <g className="splash-sun-rise">
              <g transform="translate(205 51)">
                <circle className="splash-sun-aura" r="46" fill={`url(#${id("sun-aura")})`} />
                <circle className="splash-sun-orb" r="19" fill={`url(#${id("sun-core")})`} />
              </g>
            </g>

            {/* Monumental hero dune (Sandy) */}
            <g className="splash-dune-hero">
              <path
                d="M-8 158 C38 134, 86 84, 118 64 C131 56, 145 55, 159 63 C196 84, 224 110, 264 124 L264 264 L-8 264 Z"
                fill={`url(#${id("hero-sand")})`}
              />
              <path
                d="M-8 158 C38 134, 86 84, 118 64 C131 56, 145 55, 159 63 C196 84, 224 110, 264 124 L264 264 L-8 264 Z"
                fill={`url(#${id("hero-sunlight")})`}
              />

              {/* Sculpted right-ridge shadow sitting just inside the sunlit golden upper-right rim */}
              <path
                d="M136 61.5 C144 61, 153 64, 165 72 C188 89, 214 115, 264 136 L264 176 C234 166, 214 150, 198 130 C184 112, 168 96, 152 82 C142 73, 136.5 65.5, 136 61.5 Z"
                fill={`url(#${id("right-shadow")})`}
                opacity="0.9"
              />

              {/* Soft feathered sunlit glow along the left ridge and rounded crest */}
              <path
                d="M-4 156 C40 132, 87 84, 119 65 C130 58, 141 57, 152 60.5"
                fill="none"
                stroke={`url(#${id("hero-rim")})`}
                strokeWidth="4.2"
                strokeLinecap="round"
                filter={`url(#${id("soft-glow")})`}
              />

              {/* Sandy's 3/4-perspective expressive face */}
              <g className="splash-face">
                <g transform="translate(79 125)">
                  <g className="splash-eye">
                    <ellipse
                      rx="10.8"
                      ry="12.6"
                      transform="rotate(24)"
                      fill={`url(#${id("eye-left")})`}
                    />
                    <ellipse
                      cx="3.5"
                      cy="-4.8"
                      rx="3.9"
                      ry="2.6"
                      transform="rotate(-32 3.5 -4.8)"
                      fill="#fffaf0"
                    />
                  </g>
                </g>

                <g transform="translate(150.5 137.5)">
                  <g className="splash-eye">
                    <ellipse
                      rx="13.2"
                      ry="13.5"
                      transform="rotate(10)"
                      fill={`url(#${id("eye-right")})`}
                    />
                    <ellipse
                      cx="-1.8"
                      cy="-5.4"
                      rx="4.2"
                      ry="2.9"
                      transform="rotate(-18 -1.8 -5.4)"
                      fill="#fffaf0"
                    />
                  </g>
                </g>

                {/* Soft warm highlight hugging the lower rim of the smile */}
                <path
                  d="M99 142 C104 151.5, 116 153, 123 146"
                  fill="none"
                  stroke="#fdd277"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  opacity="0.5"
                />
                <path
                  d="M97.5 139.5 C102.5 149.5, 115.5 151.5, 123.5 144.2"
                  fill="none"
                  stroke="#2c150c"
                  strokeWidth="6.2"
                  strokeLinecap="round"
                />
              </g>
            </g>

            {/* Front-left sweeping sunlit dune wave */}
            <g className="splash-dune-front-left">
              <path
                d="M-8 166 C32 158, 76 168, 126 186 C174 203, 218 208, 264 200 L264 264 L-8 264 Z"
                fill={`url(#${id("front-left")})`}
              />
              <path
                d="M-4 167 C34 160, 76 170, 126 188 C174 204, 218 209, 260 202"
                fill="none"
                stroke="#ffe69c"
                strokeWidth="3.8"
                strokeLinecap="round"
                opacity="0.55"
                filter={`url(#${id("soft-glow")})`}
              />
            </g>

            {/* Front-right rising golden dune wave */}
            <g className="splash-dune-front-right">
              <path
                d="M-8 250 C48 252, 108 238, 166 218 C206 204, 234 198, 264 196 L264 264 L-8 264 Z"
                fill={`url(#${id("front-right")})`}
              />
              <path
                d="M-4 249 C50 250, 108 237, 166 218 C206 205, 234 199, 260 197"
                fill="none"
                stroke="#ffe190"
                strokeWidth="3.6"
                strokeLinecap="round"
                opacity="0.52"
                filter={`url(#${id("soft-glow")})`}
              />
              {/* Seamless sunlight shimmer gliding along the foreground crest */}
              <path
                className="splash-crest-shimmer"
                d="M-4 249 C50 250, 108 237, 166 218 C206 205, 234 199, 260 197"
                stroke={`url(#${id("crest-shimmer")})`}
                filter={`url(#${id("soft-glow")})`}
              />
            </g>

            {/* Static tactile sand grain texture across all dunes */}
            <rect
              className="splash-grain"
              width="256"
              height="256"
              clipPath={`url(#${id("dunes-clip")})`}
              filter={`url(#${id("sand-grain")})`}
            />
          </svg>

          <div className="splash-sheen" aria-hidden="true" />

          <span className="splash-status">Getting Sandy ready…</span>
        </div>
      </div>
    </div>
  );
}
