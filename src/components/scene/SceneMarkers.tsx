import type { RefObject } from 'react';
import { Check } from 'lucide-react';
import type { StorySnap, StoryStep } from '../../city3d/story';

interface SceneMarkersProps {
  steps: StoryStep[];
  reached: boolean[];
  snap: StorySnap;
  xray: boolean;
  els: RefObject<(HTMLElement | null)[]>;
}

export function SceneMarkers({ steps, reached, snap, xray, els }: SceneMarkersProps) {
  const current = reached.findIndex((r) => !r);
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden>
      {steps.map((step, i) => {
        const m = step.marker;
        if (!m || (m.at[1] < 0 && !xray)) return null;
        const done = reached[i];
        const now = i === current;
        return (
          <div
            key={step.label}
            ref={(el) => {
              els.current[i] = el;
            }}
            className="absolute left-0 top-0"
            style={{ visibility: 'hidden' }}
          >
            <div className="flex -translate-x-[11px] -translate-y-1/2 items-center gap-1">
              <span className="relative flex h-[22px] w-[22px] items-center justify-center">
                {now && <span className="absolute inset-0 animate-ping rounded-full bg-sky-400/60" />}
                <span
                  className={`relative flex h-[22px] w-[22px] items-center justify-center rounded-full text-[11px] font-extrabold shadow ring-2 ring-white ${
                    done ? 'bg-emerald-600 text-white' : now ? 'bg-sky-600 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {done ? <Check className="h-3 w-3" /> : i + 1}
                </span>
              </span>
              <span
                className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide shadow ${
                  now ? 'bg-sky-600 text-white' : 'bg-white/92 text-slate-700'
                }`}
              >
                {m.title}
                {m.value && <span className="ml-1 font-mono text-[11px] normal-case">{m.value(snap)}</span>}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
