import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Droplets, Zap } from 'lucide-react';
import { goalProgress, STAGE_RULES, STAGES } from '../../city3d/process';
import { FLOOD_MAX_DEPTH } from '../../city3d/layout';
import { STORIES } from '../../city3d/story';
import type { CitySnapshot } from '../../city3d/useCityEngine';

export function StoryCard({ snap, reached }: { snap: CitySnapshot; reached: boolean[] }) {
  const [open, setOpen] = useState(() => window.innerWidth >= 900 && window.innerHeight >= 600);
  const { process, sim } = snap;
  const story = STORIES[process.stage];
  const progress = Math.round(goalProgress(process, sim) * 100);
  const current = reached.findIndex((r) => !r);

  return (
    <section
      aria-label="Câu chuyện của bước đang chạy"
      className="absolute left-2 top-14 z-10 w-64 max-w-[calc(100%-1rem)] rounded-2xl bg-white/90 p-3 shadow-lg backdrop-blur"
    >
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-extrabold tracking-widest text-sky-700">
          BƯỚC {STAGES.indexOf(process.stage) + 1} / {STAGES.length}
        </span>
        <span className={`rounded-full px-1.5 py-px text-[10px] font-bold ${process.auto ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
          {process.auto ? 'Tự chạy' : 'Bấm tay'}
        </span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? 'Thu gọn thẻ' : 'Mở thẻ'}
          className="ml-auto rounded-full p-1 text-slate-500 hover:bg-slate-100"
        >
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>
      <h1 className="text-lg font-extrabold leading-tight text-slate-900">{STAGE_RULES[process.stage].label}</h1>

      {open && (
        <>
          <p className="mt-0.5 text-xs leading-snug text-slate-600">{story.text}</p>
          <ol className="mt-2 space-y-1">
            {story.steps.map((step, i) => {
              const done = reached[i];
              const now = i === current;
              return (
                <li
                  key={step.label}
                  aria-current={now ? 'step' : undefined}
                  className={`flex items-center gap-2 rounded-xl px-1.5 py-1 text-xs font-bold ${
                    now ? 'bg-sky-50 text-sky-900 ring-2 ring-sky-500' : done ? 'text-slate-700' : 'text-slate-500'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                      done ? 'bg-emerald-600 text-white' : now ? 'bg-sky-600 text-white' : 'border-2 border-slate-300 text-slate-500'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" aria-label="Xong" /> : i + 1}
                  </span>
                  {step.label}
                </li>
              );
            })}
          </ol>
          <div className="mt-2 flex items-center gap-2">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className={`h-full ${progress >= 100 ? 'bg-emerald-500' : 'bg-sky-500'}`} style={{ width: `${progress}%` }} />
            </div>
            <span className="w-9 text-right font-mono text-xs font-bold text-slate-700">{progress}%</span>
          </div>
          <dl className="mt-2 space-y-0.5 border-t border-slate-200 pt-1.5 text-[10px] font-semibold text-slate-700">
            <div className="flex items-center gap-2">
              <dt>
                <Zap className="h-3 w-3 text-amber-500" aria-label="Dòng điện" />
              </dt>
              <dd className="font-mono">
                Nắng {sim.solarW.toFixed(1)} W + Xe {sim.piezoW.toFixed(1)} W → Pin {Math.round(sim.battery)}%
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt>
                <Droplets className="h-3 w-3 text-sky-500" aria-label="Dòng nước" />
              </dt>
              <dd className="font-mono">
                Đường {Math.round(sim.flood * FLOOD_MAX_DEPTH * 100)} cm → Bể {Math.round(sim.tank * 100)}% → Túi {Math.round(sim.bag * 100)}%
              </dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}
