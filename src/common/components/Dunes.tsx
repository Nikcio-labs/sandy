import { cn } from "../lib/cn";

export function Dunes({ awake = true, className }: { awake?: boolean; className?: string }) {
  return (
    <div
      data-slot="dunes"
      data-awake={awake}
      aria-hidden="true"
      className={cn(
        "dunes group/dunes relative h-[92px] overflow-hidden bg-[linear-gradient(var(--brand-faint),var(--sky)_55%)]",
        className,
      )}
    >
      <span
        className={cn(
          "dunes-sun absolute left-[62%] top-[14px] size-[42px] rounded-full bg-sun transition-transform duration-sunrise ease-enter",
          !awake && "translate-y-[36px]",
          awake && "starting:translate-y-[36px]",
        )}
      />
      <svg className="relative size-full" viewBox="0 0 360 92" preserveAspectRatio="none">
        <path className="ridge fill-ridge" d="M0 56Q50 22 104 44T203 52Q249 32 281 40T360 31V92H0Z" />
        <path className="slope fill-dune" d="M0 36C64 27 93 83 213 72S324 44 360 42V92H0Z" />
        <path className="shade fill-dune-shade" d="M0 86C92 83 126 36 173 35C216 35 271 93 360 64V92H0Z" />
        <path className="crest fill-sun" d="M0 83C85 82 130 34 174 35C130 42 195 72 267 92H0Z" />
        <path className="slope fill-dune" d="M0 68C93 58 128 115 289 66Q331 53 360 59V92H0Z" />
      </svg>
    </div>
  );
}
