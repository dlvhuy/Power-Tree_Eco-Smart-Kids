import type { ReactNode } from 'react';
import { Car, Eye, Home, Layers, Map, TreePine, Video, VideoOff } from 'lucide-react';
import { SHOT_ORDER, SHOTS, type ShotId } from '../../city3d/camera';
import { DockButton, DockDivider } from '../ProcessBar';

const SHOT_ICON: Record<ShotId, ReactNode> = {
  overview: <Map className="h-5 w-5" />,
  tree: <TreePine className="h-5 w-5" />,
  piezo: <Car className="h-5 w-5" />,
  underground: <Layers className="h-5 w-5" />,
  eye: <Eye className="h-5 w-5" />,
  home: <Home className="h-5 w-5" />,
};

interface CameraMenuProps {
  follow: boolean;
  shot: ShotId | null;
  onFollow: (follow: boolean) => void;
  onShot: (id: ShotId) => void;
}

export function CameraMenu({ follow, shot, onFollow, onShot }: CameraMenuProps) {
  return (
    <>
      <DockDivider />
      <DockButton
        label={follow ? 'Máy quay đang theo bước · bấm để giữ góc' : 'Máy quay tự do · bấm để theo bước'}
        onClick={() => onFollow(!follow)}
        active={follow}
      >
        {follow ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
      </DockButton>
      <div className="flex items-center gap-1" role="group" aria-label="Góc máy quay">
        {SHOT_ORDER.map((id) => (
          <DockButton key={id} label={SHOTS[id].label} onClick={() => onShot(id)} active={shot === id} activeClass="bg-sky-100 text-sky-800 ring-2 ring-sky-500">
            {SHOT_ICON[id]}
          </DockButton>
        ))}
      </div>
    </>
  );
}
