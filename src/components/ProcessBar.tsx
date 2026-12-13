import type { ReactNode } from 'react';
import { CloudRain, Moon, Pause, Play, SkipForward, Sun, ThermometerSun } from 'lucide-react';
import { goalProgress, STAGE_RULES, STAGES } from '../city3d/process';
import type { CityEngine } from '../city3d/useCityEngine';
import type { Scenario } from '../types';

const LOOK: Record<Scenario, { icon: ReactNode; active: string }> = {
  DAY: { icon: <Sun className="h-5 w-5" />, active: 'bg-amber-400 text-amber-950' },
  NIGHT: { icon: <Moon className="h-5 w-5" />, active: 'bg-indigo-600 text-white' },
  FLOOD: { icon: <CloudRain className="h-5 w-5" />, active: 'bg-sky-600 text-white' },
  DROUGHT: { icon: <ThermometerSun className="h-5 w-5" />, active: 'bg-orange-500 text-white' },
};

export function DockButton({
  label,
  onClick,
  active,
  activeClass = 'bg-sky-600 text-white',
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  activeClass?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
        active ? `${activeClass} shadow` : 'text-slate-700 hover:bg-slate-100'
      }`}
    >
      {children}
    </button>
  );
}

export function DockDivider() {
  return <span className="mx-0.5 h-6 w-px shrink-0 bg-slate-300" aria-hidden />;
}

export function ProcessBar({ engine, children }: { engine: CityEngine; children?: ReactNode }) {
  const { process, sim } = engine.snap;
  const progress = Math.round(goalProgress(process, sim) * 100);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-2 pb-2">
      <div className="pointer-events-auto relative flex max-w-full items-center gap-1 rounded-full bg-white/92 p-1.5 shadow-xl backdrop-blur">
        <DockButton
          label={`${process.auto ? 'Tạm dừng' : 'Chạy quy trình'} (phím cách)`}
          onClick={engine.toggleAuto}
          active
          activeClass={process.auto ? 'bg-rose-600 text-white hover:bg-rose-700' : 'bg-emerald-600 text-white hover:bg-emerald-700'}
        >
          {process.auto ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-px" />}
        </DockButton>
        <DockDivider />
        <ol className="flex items-center gap-1" aria-label={`Quy trình · ${STAGE_RULES[process.stage].label} ${progress}%`}>
          {STAGES.map((s, i) => (
            <li key={s} className="relative">
              <DockButton
                label={`${STAGE_RULES[s].label}${process.stage === s ? ` · ${progress}%` : ''} (phím ${i + 1})`}
                onClick={() => engine.selectStage(s)}
                active={process.stage === s}
                activeClass={LOOK[s].active}
              >
                {LOOK[s].icon}
              </DockButton>
              {process.stage === s && (
                <span className="pointer-events-none absolute -bottom-0.5 left-1.5 right-1.5 h-1 overflow-hidden rounded-full bg-white/70" aria-hidden>
                  <span className="block h-full bg-emerald-500" style={{ width: `${progress}%` }} />
                </span>
              )}
            </li>
          ))}
        </ol>
        <DockButton label="Sang bước sau" onClick={engine.skip}>
          <SkipForward className="h-5 w-5" />
        </DockButton>
        {children}
      </div>
    </div>
  );
}
