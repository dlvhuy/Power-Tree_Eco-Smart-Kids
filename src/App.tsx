/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useEffect, useState } from 'react';
import { X, Image as ImageIcon } from 'lucide-react';
import { useCityEngine } from './city3d/useCityEngine';
import { STAGES } from './city3d/process';
import { useArduinoLink } from './hooks/useArduinoLink';
import { toDashboardState } from './dashboardState';
import { TopBar, type Tab } from './components/TopBar';
import { ProcessBar } from './components/ProcessBar';
import { PowerTreeModel } from './components/PowerTreeModel';
import { MetricCards } from './components/MetricCards';
import { StemGuideDrawer } from './components/StemGuideDrawer';

const CityScene3D = lazy(() => import('./city3d/CityScene3D').then((m) => ({ default: m.CityScene3D })));

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function isButton(target: EventTarget | null) {
  return target instanceof HTMLElement && target.tagName === 'BUTTON';
}

export default function App() {
  const engine = useCityEngine();
  const { sim } = engine.snap;
  const outputs = { led: sim.lampOn, pump: sim.pumpOn };
  const link = useArduinoLink(outputs);
  const [tab, setTab] = useState<Tab>('3d');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);

  const { selectStage, toggleAuto } = engine;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= STAGES.length) selectStage(STAGES[n - 1]);
      else if (e.code === 'Space' && !isButton(e.target)) {
        e.preventDefault();
        toggleAuto();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectStage, toggleAuto]);

  const state = toDashboardState(engine.snap, link.serial);

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-100 text-slate-800">
      {tab === '3d' ? (
        <Suspense
          fallback={<div className="absolute inset-0 flex items-center justify-center text-lg font-bold text-slate-600">Đang tải mô hình 3D...</div>}
        >
          <CityScene3D engine={engine} />
        </Suspense>
      ) : (
        <main className="absolute inset-0 overflow-y-auto px-3 pb-24 pt-16 sm:px-6">
          <div className="mx-auto max-w-5xl space-y-5">
            <PowerTreeModel state={state} onOpenPhoto={() => setIsPhotoModalOpen(true)} />
            <MetricCards state={state} />
          </div>
        </main>
      )}

      <TopBar
        tab={tab}
        onTab={setTab}
        outputs={outputs}
        battery={sim.battery}
        serial={link.serial}
        hardware={link.hardware}
        onConnect={link.connect}
        onDisconnect={link.disconnect}
        onGuide={() => setIsDrawerOpen(true)}
      />
      {tab === 'diagram' && <ProcessBar engine={engine} />}

      <StemGuideDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        state={state}
        serialLogs={link.logs}
        onConnectSerial={link.connect}
        onDisconnectSerial={link.disconnect}
      />

      {isPhotoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in"
          onClick={() => setIsPhotoModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl relative border border-slate-200 flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between pb-3 border-b border-slate-200 mb-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-sm">Ảnh thật cây POWER TREE đã chế tạo</h3>
              </div>
              <button
                onClick={() => setIsPhotoModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-200 flex justify-center w-full">
              <img
                src="/assets/aistudio/Mo_hinh_cay_2fbe39ee.png"
                alt="Ảnh thật cây POWER TREE"
                referrerPolicy="no-referrer"
                className="max-h-[60vh] object-contain"
              />
            </div>

            <p className="mt-3 text-xs text-slate-600 text-center leading-relaxed">
              Mô hình chế tạo từ bình nhựa trong suốt dáng bầu, cổ xoắn, đế bọc viền lá răng cưa, tán lá răng cưa xòe rộng với 3 tấm pin mặt trời và túi nước đặt bên trong.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
