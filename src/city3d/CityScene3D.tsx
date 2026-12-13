import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { TreePine } from 'lucide-react';
import { MarkerProjector, World } from './Scene';
import { RuntimeContext, type FpsCap, type Quality, type QualityMode } from './runtime';
import { MODEL_IDS, modelsReady, preloadModels } from './models';
import { SHOTS, STAGE_SHOT, type ShotId } from './camera';
import { STORIES, trackStory, type StoryTrack } from './story';
import type { CityEngine } from './useCityEngine';
import { StoryCard } from '../components/scene/StoryCard';
import { SceneMarkers } from '../components/scene/SceneMarkers';
import { CameraMenu } from '../components/scene/CameraMenu';
import { SettingsButton } from '../components/scene/SettingsPanel';
import { ProcessBar } from '../components/ProcessBar';

interface Loading {
  done: number;
  error?: string;
}

export function CityScene3D({ engine }: { engine: CityEngine }) {
  const { rt, snap } = engine;
  const [loading, setLoading] = useState<Loading>(() => ({ done: modelsReady() ? MODEL_IDS.length : 0 }));
  const ready = loading.done === MODEL_IDS.length;
  const [xray, setXray] = useState(rt.xray);
  const [quality, setQuality] = useState<Quality>(rt.quality);
  const [qualityMode, setQualityMode] = useState<QualityMode>(rt.qualityMode);
  const [fpsCap, setFpsCap] = useState<FpsCap>(rt.fpsCap);
  const [follow, setFollow] = useState(true);
  const [shot, setShot] = useState<ShotId | null>(null);
  const markerEls = useRef<(HTMLElement | null)[]>([]);
  const track = useRef<StoryTrack | null>(null);

  useEffect(() => {
    if (ready) return;
    preloadModels((done) => setLoading({ done })).catch((e: unknown) =>
      setLoading((l) => ({ ...l, error: e instanceof Error ? e.message : String(e) })),
    );
  }, [ready]);

  useEffect(() => {
    rt.xray = xray;
  }, [rt, xray]);
  useEffect(() => {
    rt.qualityMode = qualityMode;
  }, [rt, qualityMode]);
  useEffect(() => {
    rt.fpsCap = fpsCap;
  }, [rt, fpsCap]);
  useEffect(
    () => () => {
      rt.carsOnPiezo = 0;
      rt.camGoal = null;
    },
    [rt],
  );

  const fly = useCallback(
    (id: ShotId) => {
      rt.camGoal = SHOTS[id];
      setShot(id);
      setXray(SHOTS[id].xray);
    },
    [rt],
  );
  const stage = snap.process.stage;
  useEffect(() => {
    if (follow) fly(STAGE_SHOT[stage]);
  }, [follow, stage, fly]);

  const onUserCamera = useCallback(() => {
    setFollow(false);
    setShot(null);
  }, []);

  track.current = trackStory(track.current, snap);
  const reached = track.current.reached;
  const steps = STORIES[stage].steps;
  const anchors = useMemo(() => steps.map((s) => s.marker?.at ?? ([0, 0, 0] as [number, number, number])), [steps]);

  return (
    <div className="absolute inset-0 overflow-hidden bg-sky-200 text-slate-900 select-none">
      {ready ? (
        <>
          <Canvas
            style={{ position: 'absolute', inset: 0 }}
            frameloop="never"
            shadows={{ type: THREE.PCFShadowMap }}
            camera={{ position: SHOTS.home.position, fov: 45, near: 1, far: 500 }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
          >
            <RuntimeContext.Provider value={rt}>
              <World xray={xray} onQuality={setQuality} onUserCamera={onUserCamera} />
              <MarkerProjector anchors={anchors} els={markerEls} />
            </RuntimeContext.Provider>
          </Canvas>
          <SceneMarkers steps={steps} reached={reached} snap={snap} xray={xray} els={markerEls} />
          <StoryCard snap={snap} reached={reached} />
          <ProcessBar engine={engine}>
            <CameraMenu
              follow={follow}
              shot={shot}
              onFollow={setFollow}
              onShot={(id) => {
                setFollow(false);
                fly(id);
              }}
            />
            <SettingsButton
              controls={snap.controls}
              onControl={engine.setControl}
              xray={xray}
              onXray={setXray}
              qualityMode={qualityMode}
              quality={quality}
              onQualityMode={setQualityMode}
              fpsCap={fpsCap}
              onFpsCap={setFpsCap}
              fps={snap.fps}
            />
          </ProcessBar>
        </>
      ) : (
        <>
          <LoadingScreen loading={loading} />
          <ProcessBar engine={engine} />
        </>
      )}
    </div>
  );
}

function LoadingScreen({ loading }: { loading: Loading }) {
  const pct = Math.round((loading.done / MODEL_IDS.length) * 100);
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-sky-200 to-emerald-100">
      <div className="w-80 rounded-3xl bg-white/92 p-6 text-center shadow-2xl" role="status">
        <TreePine className="mx-auto h-12 w-12 text-emerald-600" />
        <p className="mt-2 text-xl font-extrabold text-slate-900">Đang dựng thành phố 3D…</p>
        {loading.error ? (
          <>
            <p className="mt-2 text-sm font-bold text-red-600">Không tải được mô hình: {loading.error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 rounded-2xl bg-emerald-600 px-4 py-2 font-extrabold text-white hover:bg-emerald-700"
            >
              Tải lại trang
            </button>
          </>
        ) : (
          <>
            <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full bg-emerald-500 transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 font-mono text-sm font-bold text-slate-600">
              {loading.done}/{MODEL_IDS.length} mô hình
            </p>
          </>
        )}
      </div>
    </div>
  );
}
