import { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from 'react';
import { AnimalMorphModal } from './components/AnimalMorphModal';
import { GameHud } from './components/GameHud';
import { ForestEngine } from './game/ForestEngine';
import type { AnimalForm, GameSnapshot, TimePreset } from './game/types';

class SceneErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn('Viewport recovered from error:', error, info);
  }
  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen bg-[#0d1914] flex flex-col items-center justify-center gap-4 text-[#f5ecd6]">
          <div className="pixel-panel p-6 text-center max-w-sm">
            <div className="font-pixel text-sm text-[#ffd66b] mb-2">SCENE PAUSED</div>
            <p className="text-xs text-[#cfe0d0] mb-4">
              Graphics context needed a quick reset.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="pixel-btn px-4 py-2 font-pixel text-xs text-[#ffe8ad] cursor-pointer"
            >
              RESUME
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const INITIAL_SNAPSHOT: GameSnapshot = {
  animal: 'butterfly',
  speed: 4.8,
  energy: 0.92,
  wingHealth: 1.0,
  flutterReady: true,
  dashCooldown: 0,
  nectar: 0,
  totalNectar: 50,
  snakeScore: 0,
  frogScore: 0,
  waterBreath: 1,
  inWater: false,
  isClimbingTree: false,
  focusedTargetName: null,
  clearingsFound: 0,
  totalClearings: 6,
  currentObjective: 'Explore Pond Clearing (0/6)',
  mode: 'fly',
  canPerch: false,
  headingRad: 0.12,
  timePreset: 'morning',
  frogAlert: false,
  marker: {
    visible: false,
    x: 0,
    y: 0,
    label: 'Pond Clearing',
    distanceMeters: 24,
  },
  toastMessage: null,
  allClearingsDone: false,
  pointerLocked: false,
  mouseAimActive: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ForestEngine | null>(null);

  const [snap, setSnap] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [hudVisible, setHudVisible] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [muted, setMuted] = useState(false);
  const [morphOpen, setMorphOpen] = useState(false);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const openMorphFromEngine = () => {
      setMorphOpen(true);
    };

    const engine = new ForestEngine(
      mount,
      (nextSnap) => {
        setSnap(nextSnap);
      },
      openMorphFromEngine
    );
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      if (!e.repeat && e.code === 'KeyH') {
        setHudVisible((prev) => !prev);
      }
      if (!e.repeat && e.code === 'Escape') {
        setMorphOpen(false);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      engine.releasePointerForMenu();
      setMorphOpen(true);
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('contextmenu', onContextMenu);

    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('contextmenu', onContextMenu);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleTimePreset = (preset: TimePreset) => {
    engineRef.current?.setTimePreset(preset);
  };

  const handleToggleMute = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !muted;
    engine.setMuted(next);
    setMuted(next);
  };

  const handleOpenMorph = () => {
    engineRef.current?.releasePointerForMenu();
    setMorphOpen(true);
  };

  const handleSelectAnimal = (animal: AnimalForm) => {
    engineRef.current?.setAnimalForm(animal);
    setMorphOpen(false);
  };

  return (
    <SceneErrorBoundary>
      <main
        className="relative w-screen h-screen overflow-hidden bg-[#0d1914]"
        onContextMenu={(e) => {
          e.preventDefault();
          handleOpenMorph();
        }}
      >
        <div
          ref={canvasMountRef}
          className="absolute inset-0 w-full h-full cursor-crosshair"
          aria-label="3D Pixel Forest Viewport"
        />
        <GameHud
          snap={snap}
          hudVisible={hudVisible}
          dockOpen={dockOpen}
          muted={muted}
          onToggleHud={() => setHudVisible((v) => !v)}
          onToggleDock={() => setDockOpen((v) => !v)}
          onTimePreset={handleTimePreset}
          onToggleMute={handleToggleMute}
          onReset={() => engineRef.current?.resetPlayerState()}
          onFlutter={() => engineRef.current?.triggerFlutterBoost()}
          onDash={() => engineRef.current?.triggerDash()}
          onPerch={() => engineRef.current?.togglePerch()}
          onToggleMouseAim={() => engineRef.current?.toggleMouseAim()}
          onOpenMorph={handleOpenMorph}
        />
        {morphOpen && (
          <AnimalMorphModal
            currentAnimal={snap.animal}
            onSelect={handleSelectAnimal}
            onClose={() => setMorphOpen(false)}
          />
        )}
      </main>
    </SceneErrorBoundary>
  );
}
