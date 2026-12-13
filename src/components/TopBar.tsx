import { useEffect, useState, type ReactNode } from 'react';
import { BatteryCharging, BookOpen, Box, Fan, Lightbulb, Maximize, Minimize, Network, TreePine, Usb, X } from 'lucide-react';
import type { Outputs } from '../serial/protocol';
import type { SerialState } from '../types';

export type Tab = '3d' | 'diagram';

interface TopBarProps {
  tab: Tab;
  onTab: (t: Tab) => void;
  outputs: Outputs;
  battery: number;
  serial: SerialState;
  hardware: Outputs | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onGuide: () => void;
}

export function TopBar({ tab, onTab, outputs, battery, serial, hardware, onConnect, onDisconnect, onGuide }: TopBarProps) {
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFullscreen = () =>
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();

  const matches = hardware && hardware.led === outputs.led && hardware.pump === outputs.pump;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2">
      <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-white/90 p-1 shadow-lg backdrop-blur">
        <div className="flex items-center gap-1.5 px-1.5 text-sm font-extrabold text-emerald-800">
          <TreePine className="h-5 w-5 text-emerald-600" />
          <span className="hidden lg:inline">POWER TREE</span>
        </div>
        <TabButton active={tab === '3d'} onClick={() => onTab('3d')} icon={<Box className="h-4 w-4" />} label="Mô hình 3D" />
        <TabButton active={tab === 'diagram'} onClick={() => onTab('diagram')} icon={<Network className="h-4 w-4" />} label="Sơ đồ nguyên lý" />
      </div>

      <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 rounded-xl bg-white/90 p-1 shadow-lg backdrop-blur">
        <span className="flex items-center gap-2 rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-bold text-slate-700" aria-label="Trạng thái">
          <Status on={outputs.pump} icon={<Fan className={`h-4 w-4 ${outputs.pump ? 'animate-spin' : ''}`} />} label={outputs.pump ? 'Bơm chạy' : 'Bơm nghỉ'} />
          <span className="hidden text-slate-400 xl:inline">·</span>
          <Status on={outputs.led} icon={<Lightbulb className="h-4 w-4" />} label={outputs.led ? 'Đèn bật' : 'Đèn tắt'} />
          <span className="hidden text-slate-400 xl:inline">·</span>
          <Status on={battery > 20} icon={<BatteryCharging className="h-4 w-4" />} label={`Pin ${Math.round(battery)}%`} />
        </span>

        {serial.connected ? (
          <button
            type="button"
            onClick={onDisconnect}
            title={serial.portName}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold ${
              matches ? 'bg-emerald-600 text-white' : 'bg-amber-400 text-amber-950'
            }`}
          >
            <Usb className="h-4 w-4" />
            <span>{hardware ? (matches ? 'Mạch đã làm theo' : 'Mạch chưa khớp') : 'Chờ mạch trả lời'}</span>
            <X className="h-4 w-4" aria-label="Ngắt kết nối" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onConnect}
            className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-sm font-extrabold text-white hover:bg-slate-900"
          >
            <Usb className="h-4 w-4" />
            <span>Kết nối Arduino</span>
          </button>
        )}

        <IconButton onClick={onGuide} label="Hướng dẫn STEM & Arduino" icon={<BookOpen className="h-4 w-4" />} />
        <IconButton
          onClick={toggleFullscreen}
          label={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          icon={fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        />
      </div>

      {serial.error && (
        <div className="pointer-events-auto absolute right-3 top-full max-w-sm rounded-xl bg-red-600 px-3 py-2 text-sm font-bold text-white shadow-xl">
          {serial.error}
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={label}
      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold ${
        active ? 'bg-emerald-600 text-white' : 'text-slate-700 hover:bg-slate-100'
      }`}
    >
      {icon}
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

function Status({ on, icon, label }: { on: boolean; icon: ReactNode; label: string }) {
  return (
    <span title={label} className={`flex items-center gap-1 ${on ? 'text-amber-600' : 'text-slate-500'}`}>
      {icon}
      <span className="hidden text-slate-700 xl:inline">{label}</span>
    </span>
  );
}

function IconButton({ onClick, label, icon }: { onClick: () => void; label: string; icon: ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100">
      {icon}
    </button>
  );
}
