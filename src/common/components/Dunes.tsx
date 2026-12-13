import "./Dunes.css";

export function Dunes({ awake = true }: { awake?: boolean }) {
  return (
    <div className="dunes" data-awake={awake} aria-hidden="true">
      <span className="dunes-sun" />
      <svg viewBox="0 0 360 92" preserveAspectRatio="none">
        <path className="ridge" d="M0 56Q50 22 104 44T203 52Q249 32 281 40T360 31V92H0Z" />
        <path className="slope" d="M0 36C64 27 93 83 213 72S324 44 360 42V92H0Z" />
        <path className="shade" d="M0 86C92 83 126 36 173 35C216 35 271 93 360 64V92H0Z" />
        <path className="crest" d="M0 83C85 82 130 34 174 35C130 42 195 72 267 92H0Z" />
        <path className="slope" d="M0 68C93 58 128 115 289 66Q331 53 360 59V92H0Z" />
      </svg>
    </div>
  );
}
