import React from 'react';
import { Volume2, VolumeX, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import type { GameSnapshot, TimePreset } from '../game/types';

interface GameHudProps {
  snap: GameSnapshot;
  hudVisible: boolean;
  dockOpen: boolean;
  muted: boolean;
  onToggleHud: () => void;
  onToggleDock: () => void;
  onTimePreset: (preset: TimePreset) => void;
  onToggleMute: () => void;
  onReset: () => void;
  onFlutter: () => void;
  onDash: () => void;
  onPerch: () => void;
  onToggleMouseAim: () => void;
  onOpenMorph: () => void;
}

const PixelButterflyEmblem: React.FC = () => (
  <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="w-9 h-9 shrink-0" aria-hidden="true">
    <rect x="2" y="2" width="4" height="5" fill="#ff4d8a" />
    <rect x="10" y="2" width="4" height="5" fill="#ff4d8a" />
    <rect x="1" y="3" width="2" height="3" fill="#ff7a5c" />
    <rect x="13" y="3" width="2" height="3" fill="#ff7a5c" />
    <rect x="3" y="4" width="2" height="2" fill="#ffd95e" />
    <rect x="11" y="4" width="2" height="2" fill="#ffd95e" />
    <rect x="2" y="8" width="4" height="4" fill="#d92b6b" />
    <rect x="10" y="8" width="4" height="4" fill="#d92b6b" />
    <rect x="3" y="9" width="2" height="2" fill="#ffc23d" />
    <rect x="11" y="9" width="2" height="2" fill="#ffc23d" />
    <rect x="7" y="3" width="2" height="10" fill="#2c1226" />
    <rect x="6" y="1" width="1" height="2" fill="#ffc23d" />
    <rect x="9" y="1" width="1" height="2" fill="#ffc23d" />
  </svg>
);

const PixelSnakeEmblem: React.FC = () => (
  <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="w-9 h-9 shrink-0" aria-hidden="true">
    <rect x="3" y="11" width="10" height="3" fill="#184f30" />
    <rect x="4" y="10" width="8" height="2" fill="#2d8a4e" />
    <rect x="6" y="11" width="4" height="1" fill="#e6d378" />
    <rect x="3" y="7" width="8" height="3" fill="#2d8a4e" />
    <rect x="5" y="8" width="2" height="1" fill="#e6d378" />
    <rect x="9" y="8" width="2" height="1" fill="#e6d378" />
    <rect x="7" y="3" width="6" height="4" fill="#35a35c" />
    <rect x="8" y="3" width="4" height="1" fill="#184f30" />
    <rect x="11" y="4" width="2" height="2" fill="#ffc83b" />
    <rect x="12" y="4" width="1" height="2" fill="#101812" />
    <rect x="13" y="5" width="2" height="1" fill="#ff4d73" />
    <rect x="15" y="4" width="1" height="1" fill="#ff4d73" />
    <rect x="15" y="6" width="1" height="1" fill="#ff4d73" />
  </svg>
);

const PixelFrogEmblem: React.FC = () => (
  <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="w-9 h-9 shrink-0" aria-hidden="true">
    <rect x="3" y="2" width="3" height="3" fill="#2b6830" />
    <rect x="10" y="2" width="3" height="3" fill="#2b6830" />
    <rect x="4" y="2" width="2" height="2" fill="#ffe45c" />
    <rect x="10" y="2" width="2" height="2" fill="#ffe45c" />
    <rect x="4" y="3" width="1" height="1" fill="#111a14" />
    <rect x="11" y="3" width="1" height="1" fill="#111a14" />
    <rect x="3" y="4" width="10" height="4" fill="#52a346" />
    <rect x="7" y="4" width="2" height="2" fill="#ffd35c" />
    <rect x="4" y="8" width="8" height="4" fill="#52a346" />
    <rect x="5" y="7" width="6" height="2" fill="#c2d878" />
    <rect x="1" y="9" width="3" height="4" fill="#2b6830" />
    <rect x="12" y="9" width="3" height="4" fill="#2b6830" />
    <rect x="1" y="13" width="4" height="1" fill="#52a346" />
    <rect x="11" y="13" width="4" height="1" fill="#52a346" />
  </svg>
);

const FloralCompass: React.FC<{ headingRad: number }> = ({ headingRad }) => {
  const deg = (headingRad * 180) / Math.PI;
  return (
    <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="#13251f" stroke="#8ca892" strokeWidth="2.5" />
        <circle cx="32" cy="32" r="16" fill="#1b352d" stroke="#476653" strokeWidth="1.5" />
        {/* Tiny pixel blossom accents on compass rim */}
        <circle cx="32" cy="10" r="2.6" fill="#ff7fa8" />
        <circle cx="54" cy="32" r="2.6" fill="#ffd56b" />
        <circle cx="32" cy="54" r="2.6" fill="#7ac7ff" />
        <circle cx="10" cy="32" r="2.6" fill="#ff9d6c" />
        <g transform={`rotate(${deg.toFixed(1)} 32 32)`}>
          <polygon points="32,14 36,32 28,32" fill="#ff6f9c" />
          <polygon points="32,50 36,32 28,32" fill="#8ca892" />
          <circle cx="32" cy="32" r="3.5" fill="#ffe07a" />
        </g>
      </svg>
      <span className="font-pixel text-[9px] text-[#ffe8b3] absolute -top-1 left-1/2 -translate-x-1/2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
        N
      </span>
      <span className="font-pixel text-[9px] text-[#cfe0d0] absolute -bottom-1 left-1/2 -translate-x-1/2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
        S
      </span>
      <span className="font-pixel text-[9px] text-[#cfe0d0] absolute top-1/2 -right-1.5 -translate-y-1/2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
        E
      </span>
      <span className="font-pixel text-[9px] text-[#cfe0d0] absolute top-1/2 -left-1.5 -translate-y-1/2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
        W
      </span>
    </div>
  );
};

export const GameHud: React.FC<GameHudProps> = ({
  snap,
  hudVisible,
  dockOpen,
  muted,
  onToggleHud,
  onToggleDock,
  onTimePreset,
  onToggleMute,
  onReset,
  onFlutter,
  onDash,
  onPerch,
  onToggleMouseAim,
  onOpenMorph,
}) => {
  const energyPct = Math.round(snap.energy * 100);
  const wingPct = Math.round(snap.wingHealth * 100);
  const breathPct = Math.round(snap.waterBreath * 100);
  const animalLabel =
    snap.animal === 'snake' ? 'EMERALD SNAKE' : snap.animal === 'frog' ? 'POND FROG' : 'BUTTERFLY';
  const abilityLabel =
    snap.animal === 'snake'
      ? snap.isClimbingTree
        ? 'JUMP OFF'
        : 'LUNGE'
      : snap.animal === 'frog'
        ? snap.focusedTargetName
          ? 'PAD LEAP'
          : 'LEAP'
        : 'FLUTTER';
  const vitalityLabel = snap.animal === 'butterfly' ? 'WING' : 'VITAL';
  const blurRun =
    (fn: () => void) =>
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.blur();
      fn();
    };

  const hasReticleLock = snap.animal === 'frog' && snap.focusedTargetName !== null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4">
      {/* Subtle Pixel Reticle in Center (no text obstructing view) */}
      {hudVisible && snap.mode !== 'down' && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <svg
            viewBox="0 0 24 24"
            className={`w-6 h-6 transition-transform duration-100 ${
              hasReticleLock ? 'scale-125 opacity-95' : 'opacity-65'
            }`}
            aria-hidden="true"
          >
            <path
              d="M4 8V4H8M16 4H20V8M4 16V20H8M16 20H20V16"
              stroke={hasReticleLock ? '#7effd4' : '#f5ecd6'}
              strokeWidth="1.5"
              fill="none"
            />
            <path
              d="M12 9V15M9 12H15"
              stroke={hasReticleLock ? '#ffd95e' : '#ffe184'}
              strokeWidth="1.5"
            />
          </svg>
        </div>
      )}

      {/* Top Row: Speed & Objective */}
      <div className="flex items-start justify-between gap-4">
        {hudVisible ? (
          <div className="drop-shadow-[0_2px_2px_rgba(7,15,12,0.95)]">
            <div className="font-pixel text-sm sm:text-base text-[#f6ecd2] tracking-wide">
              PLAYER: <span className="text-[#ffd66b]">{animalLabel}</span>
            </div>
            <div className="font-pixel text-xs sm:text-sm text-[#e4edd9] font-mono-num mt-0.5">
              SPEED: {snap.speed.toFixed(1)} m/s
            </div>
            <div className="font-pixel text-[10px] text-[#cfe0d0] mt-1">
              {snap.pointerLocked || snap.mouseAimActive
                ? 'MOUSE AIM: ON [M / ESC] · [Q]: NEXT FORM · R-CLICK: MENU'
                : 'CLICK SKY: AIM · [Q]: NEXT FORM · R-CLICK: MENU'}
            </div>
          </div>
        ) : (
          <div />
        )}

        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-start gap-2">
            {hudVisible && (
              <div className="pixel-panel px-3.5 py-2.5 max-w-[260px]">
                <div className="font-pixel text-xs text-[#ffd66b] mb-1">OBJECTIVE:</div>
                <div className="text-xs sm:text-[13px] font-semibold text-[#f3ebd5] leading-snug">
                  • {snap.currentObjective}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={blurRun(onToggleHud)}
              className="pixel-btn px-2.5 py-2 font-pixel text-[10px] text-[#e8dfc8] whitespace-nowrap shrink-0 cursor-pointer"
              title="Toggle HUD (H)"
            >
              {hudVisible ? 'HUD ON' : 'HUD OFF'}
            </button>
          </div>
          {hudVisible && snap.toastMessage && snap.mode !== 'down' && (
            <div className="pixel-panel px-3 py-1 pointer-events-none">
              <span className="font-pixel text-[10px] text-[#ffe9ad]">{snap.toastMessage}</span>
            </div>
          )}
        </div>
      </div>

      {/* Center Game Over Modal Only */}
      <div className="flex flex-col items-center justify-center gap-3 my-auto">
        {snap.mode === 'down' && (
          <div className="pixel-panel p-5 text-center pointer-events-auto max-w-xs">
            <div className="font-pixel text-base text-[#ffe4a0] mb-2">
              {snap.animal === 'butterfly' ? 'WINGS EXHAUSTED' : 'VITALITY EXHAUSTED'}
            </div>
            <p className="text-xs text-[#d6e0cd] mb-4">
              {snap.animal === 'frog'
                ? 'Watch your breath in deep pond water and beware of wild snakes on shore.'
                : snap.animal === 'snake'
                  ? 'Rest with E or hunt land frogs to replenish your strength.'
                  : 'The forest rests quietly. Collect nectar rings and watch out for the pond frogs.'}
            </p>
            <button
              type="button"
              onClick={blurRun(onReset)}
              className="pixel-btn px-5 py-2 font-pixel text-xs text-[#ffe8ad] cursor-pointer"
            >
              {snap.animal === 'butterfly' ? 'FLY AGAIN' : 'TRY AGAIN'}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Row: Status Bars, Compass + Dock, Action Prompts */}
      {hudVisible && (
        <div className="flex flex-col gap-2">
          <div className="flex items-end justify-between gap-3">
            {/* Bottom-Left: Creature Emblem + Energy / Ability / Vitality / Frog Breath */}
            <div className="pixel-panel px-3 py-2.5 flex items-center gap-3 pointer-events-auto">
              <div className="p-1.5 bg-[#193028] border border-[#5f7d67]">
                {snap.animal === 'snake' ? (
                  <PixelSnakeEmblem />
                ) : snap.animal === 'frog' ? (
                  <PixelFrogEmblem />
                ) : (
                  <PixelButterflyEmblem />
                )}
              </div>
              <div className="flex flex-col gap-1 min-w-[168px] sm:min-w-[205px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-pixel text-[10px] text-[#e7dfca] font-mono-num">
                    ENERGY: {energyPct}%
                  </span>
                  <div className="w-20 sm:w-24 h-2.5 bg-[#0e1b17] border border-[#617d68] p-0.5">
                    <div
                      className="h-full bg-[#4dc3e8] transition-all duration-100"
                      style={{ width: `${energyPct}%` }}
                    />
                  </div>
                </div>

                <div className="font-pixel text-[10px] text-[#f2e8cf] whitespace-nowrap">
                  {abilityLabel}:{' '}
                  <span className={snap.flutterReady ? 'text-[#ffd966]' : 'text-[#9cb09e]'}>
                    {snap.flutterReady ? 'READY [SPACE]' : 'RECHARGING'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-pixel text-[10px] text-[#e7dfca] font-mono-num">
                    {vitalityLabel}: {wingPct}%
                  </span>
                  <div className="w-20 sm:w-24 h-2.5 bg-[#0e1b17] border border-[#617d68] p-0.5">
                    <div
                      className={`h-full transition-all duration-100 ${
                        wingPct > 40 ? 'bg-[#63cc58]' : 'bg-[#e86a58]'
                      }`}
                      style={{ width: `${wingPct}%` }}
                    />
                  </div>
                </div>

                {snap.animal === 'frog' && (snap.inWater || snap.waterBreath < 0.99) && (
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-pixel text-[10px] font-mono-num ${
                        breathPct > 35 ? 'text-[#8cf2ff]' : 'text-[#ff8773]'
                      }`}
                    >
                      BREATH: {breathPct}%
                    </span>
                    <div className="w-20 sm:w-24 h-2.5 bg-[#0e1b17] border border-[#617d68] p-0.5">
                      <div
                        className={`h-full transition-all duration-100 ${
                          breathPct > 35 ? 'bg-[#5ee6ff]' : 'bg-[#ff5f56]'
                        }`}
                        style={{ width: `${breathPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom-Center: Compass + Collapsible Dock */}
            <div className="hidden md:flex flex-col items-center gap-1.5 pointer-events-auto">
              <FloralCompass headingRad={snap.headingRad} />
              <button
                type="button"
                onClick={blurRun(onToggleDock)}
                className="pixel-btn px-2.5 py-0.5 flex items-center gap-1 font-pixel text-[9px] text-[#d6e0cd] cursor-pointer"
              >
                {dockOpen ? (
                  <>
                    <ChevronDown className="w-3 h-3" /> HIDE BAR
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-3 h-3" /> FOREST CONTROLS
                  </>
                )}
              </button>
              {dockOpen && (
                <div className="pixel-panel px-2.5 py-1.5 flex items-center gap-2">
                  {(['morning', 'golden', 'twilight'] as TimePreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={blurRun(() => onTimePreset(preset))}
                      className={`px-2 py-1 font-pixel text-[10px] uppercase cursor-pointer border ${
                        snap.timePreset === preset
                          ? 'bg-[#36624a] border-[#ffe07d] text-[#ffe9ad]'
                          : 'bg-[#172b24] border-[#5f7d67] text-[#cfe0d0] hover:border-[#9eb8a3]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <div className="w-px h-4 bg-[#4d6956]" />
                  <button
                    type="button"
                    onClick={blurRun(onToggleMouseAim)}
                    className={`px-2 py-1 font-pixel text-[10px] cursor-pointer border ${
                      snap.mouseAimActive || snap.pointerLocked
                        ? 'bg-[#36624a] border-[#ffe07d] text-[#ffe9ad]'
                        : 'bg-[#172b24] border-[#5f7d67] text-[#cfe0d0] hover:border-[#9eb8a3]'
                    }`}
                    title="Toggle Mouse Aim (M)"
                  >
                    AIM
                  </button>
                  <button
                    type="button"
                    onClick={blurRun(onOpenMorph)}
                    className="px-2 py-1 font-pixel text-[10px] cursor-pointer border bg-[#264b3a] border-[#ffd66b] text-[#ffe9ad] hover:bg-[#33634d]"
                    title="Shapeshift Animal (Q or Right-Click)"
                  >
                    MORPH [Q]
                  </button>
                  <button
                    type="button"
                    onClick={blurRun(onToggleMute)}
                    className="pixel-btn p-1.5 text-[#e6dec8] cursor-pointer"
                    title={muted ? 'Unmute audio' : 'Mute audio'}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={blurRun(onReset)}
                    className="pixel-btn p-1.5 text-[#e6dec8] cursor-pointer"
                    title="Reset flight"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Bottom-Right: Form Actions & Creature Score / Nectar Counter */}
            <div className="text-right drop-shadow-[0_2px_2px_rgba(7,15,12,0.95)] flex flex-col items-end gap-1 pointer-events-auto">
              <div className="flex flex-col items-end gap-0.5 font-pixel text-[11px] sm:text-xs text-[#f6ecd2]">
                <button
                  type="button"
                  onClick={blurRun(onFlutter)}
                  className="hover:text-[#ffd966] cursor-pointer whitespace-nowrap"
                >
                  {snap.animal === 'butterfly'
                    ? 'FAST FLY'
                    : snap.animal === 'snake'
                      ? 'FAST SLITHER'
                      : 'SPRINT HOP'}{' '}
                  <span className="text-[#ffe07d]">[SHIFT]</span>
                </button>
                <button
                  type="button"
                  onClick={blurRun(onDash)}
                  className="hover:text-[#ffd966] cursor-pointer whitespace-nowrap"
                >
                  {snap.animal === 'snake'
                    ? 'BITE LUNGE'
                    : snap.animal === 'frog'
                      ? 'TONGUE CATCH'
                      : 'DASH'}{' '}
                  <span className={snap.dashCooldown <= 0 ? 'text-[#ffe07d]' : 'text-[#90a493]'}>
                    {snap.animal === 'butterfly' ? '[C]' : '[L-CLICK / C]'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={blurRun(onPerch)}
                  className={`cursor-pointer whitespace-nowrap ${
                    snap.mode === 'perch'
                      ? 'text-[#89eb82]'
                      : snap.canPerch
                        ? 'text-[#ffd966]'
                        : 'text-[#d9e3d0]'
                  }`}
                >
                  {snap.animal === 'snake'
                    ? 'COIL REST [E]'
                    : snap.animal === 'frog'
                      ? 'CROAK REST [E]'
                      : snap.mode === 'perch'
                        ? 'TAKE OFF [E]'
                        : 'PERCH [E]'}
                </button>
              </div>
              {snap.animal === 'snake' && (
                <div className="font-pixel text-xs sm:text-sm text-[#7dff9e] font-mono-num mt-0.5">
                  FROGS HUNTED: {snap.snakeScore}
                </div>
              )}
              {snap.animal === 'frog' && (
                <div className="font-pixel text-xs sm:text-sm text-[#ff9ec2] font-mono-num mt-0.5">
                  BUTTERFLIES: {snap.frogScore}
                </div>
              )}
              <div className="font-pixel text-xs sm:text-sm text-[#ffe8ad] font-mono-num">
                NECTAR: {snap.nectar}/{snap.totalNectar}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
