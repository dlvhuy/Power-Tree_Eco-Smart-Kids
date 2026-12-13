import { useState, type ReactNode } from 'react';
import { DockButton, DockDivider } from '../ProcessBar';
import { Clock, CloudRain, ScanEye, SlidersHorizontal, ThermometerSun, X } from 'lucide-react';
import type { FpsCap, Quality, QualityMode } from '../../city3d/runtime';
import type { SimControls } from '../../city3d/simulation';

const QUALITY_LABEL: Record<Quality, string> = { 0: 'Thấp', 1: 'Vừa', 2: 'Cao' };

function formatHour(h: number) {
  const hh = Math.floor(h) % 24;
  const mm = Math.round((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

interface SettingsProps {
  controls: SimControls;
  onControl: (key: keyof SimControls, value: number) => void;
  xray: boolean;
  onXray: (on: boolean) => void;
  qualityMode: QualityMode;
  quality: Quality;
  onQualityMode: (m: QualityMode) => void;
  fpsCap: FpsCap;
  onFpsCap: (c: FpsCap) => void;
  fps: number;
}

export function SettingsButton(props: SettingsProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && <SettingsPanel {...props} onClose={() => setOpen(false)} />}
      <DockDivider />
      <DockButton label="Điều chỉnh" onClick={() => setOpen((o) => !o)} active={open} activeClass="bg-emerald-600 text-white">
        <SlidersHorizontal className="h-5 w-5" />
      </DockButton>
    </>
  );
}

function SettingsPanel(props: SettingsProps & { onClose: () => void }) {
  const { controls, onControl } = props;
  return (
    <aside
      aria-label="Điều chỉnh mô phỏng"
      className="absolute bottom-full right-0 mb-2 flex max-h-[60vh] w-64 max-w-[calc(100vw-1rem)] flex-col gap-2 overflow-y-auto rounded-2xl bg-white/95 p-3 shadow-2xl backdrop-blur"
    >
      <div className="flex items-center gap-2 text-sm font-extrabold">
        <SlidersHorizontal className="h-4 w-4 text-emerald-600" />
        Điều chỉnh
        <button type="button" onClick={props.onClose} aria-label="Đóng" className="ml-auto rounded-full p-1 text-slate-500 hover:bg-slate-100">
          <X className="h-4 w-4" />
        </button>
      </div>
      <Slider
        icon={<Clock className="h-4 w-4 text-amber-500" />}
        label="Giờ trong ngày"
        value={controls.hour}
        min={0}
        max={24}
        step={0.25}
        display={formatHour(controls.hour)}
        onChange={(v) => onControl('hour', v)}
        accent="accent-amber-500"
      />
      <Slider
        icon={<CloudRain className="h-4 w-4 text-sky-600" />}
        label="Mưa"
        value={controls.rain}
        min={0}
        max={1}
        step={0.01}
        display={`${Math.round(controls.rain * 100)}%`}
        onChange={(v) => onControl('rain', v)}
        accent="accent-sky-600"
      />
      <Slider
        icon={<ThermometerSun className="h-4 w-4 text-orange-500" />}
        label="Hạn hán"
        value={controls.drought}
        min={0}
        max={1}
        step={0.01}
        display={`${Math.round(controls.drought * 100)}%`}
        onChange={(v) => onControl('drought', v)}
        accent="accent-orange-500"
      />
      <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
        <input type="checkbox" checked={props.xray} onChange={(e) => props.onXray(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
        <ScanEye className="h-4 w-4 text-emerald-600" />
        Nhìn xuyên đất
      </label>

      <div className="border-t border-slate-200 pt-2">
        <p className="mb-1 text-xs font-bold text-slate-600">Chất lượng hình</p>
        <Segmented<QualityMode>
          value={props.qualityMode}
          onChange={props.onQualityMode}
          options={[
            ['auto', props.qualityMode === 'auto' ? `Tự động (${QUALITY_LABEL[props.quality].toLowerCase()})` : 'Tự động'],
            [0, QUALITY_LABEL[0]],
            [1, QUALITY_LABEL[1]],
            [2, QUALITY_LABEL[2]],
          ]}
        />
      </div>
      <div>
        <p className="mb-1 text-xs font-bold text-slate-600">Khung hình mỗi giây</p>
        <Segmented<FpsCap>
          value={props.fpsCap}
          onChange={props.onFpsCap}
          options={[
            [30, '30 (êm, mát máy)'],
            [60, '60 (mượt hơn)'],
          ]}
        />
      </div>
      <p className="text-xs font-semibold text-slate-500">
        Đang chạy {Math.round(props.fps)} khung/giây · Kéo để xoay, lăn chuột hoặc chụm 2 ngón để phóng to
      </p>
    </aside>
  );
}

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-0.5">
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`flex-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-extrabold ${
            value === v ? 'bg-white text-emerald-800 shadow' : 'text-slate-600 hover:bg-white/60'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Slider(props: {
  icon: ReactNode;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  accent: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-center gap-2 text-sm font-bold">
        {props.icon}
        {props.label}
        <span className="ml-auto rounded-md bg-slate-100 px-1.5 font-mono text-sm">{props.display}</span>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className={`mt-0.5 h-2 w-full cursor-pointer ${props.accent}`}
      />
    </label>
  );
}
