import React from 'react';
import { X } from 'lucide-react';
import type { AnimalForm } from '../game/types';

interface AnimalMorphModalProps {
  currentAnimal: AnimalForm;
  onSelect: (animal: AnimalForm) => void;
  onClose: () => void;
}

const PixelButterflyIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="w-12 h-12" aria-hidden="true">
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

const PixelSnakeIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="w-12 h-12" aria-hidden="true">
    {/* Coiled emerald body */}
    <rect x="3" y="11" width="10" height="3" fill="#184f30" />
    <rect x="4" y="10" width="8" height="2" fill="#2d8a4e" />
    <rect x="6" y="11" width="4" height="1" fill="#e6d378" />
    <rect x="3" y="7" width="8" height="3" fill="#2d8a4e" />
    <rect x="5" y="8" width="2" height="1" fill="#e6d378" />
    <rect x="9" y="8" width="2" height="1" fill="#e6d378" />
    {/* Head & brow */}
    <rect x="7" y="3" width="6" height="4" fill="#35a35c" />
    <rect x="8" y="3" width="4" height="1" fill="#184f30" />
    <rect x="11" y="4" width="2" height="2" fill="#ffc83b" />
    <rect x="12" y="4" width="1" height="2" fill="#101812" />
    {/* Forked pink tongue */}
    <rect x="13" y="5" width="2" height="1" fill="#ff4d73" />
    <rect x="15" y="4" width="1" height="1" fill="#ff4d73" />
    <rect x="15" y="6" width="1" height="1" fill="#ff4d73" />
  </svg>
);

const PixelFrogIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="w-12 h-12" aria-hidden="true">
    {/* Eyes */}
    <rect x="3" y="2" width="3" height="3" fill="#2b6830" />
    <rect x="10" y="2" width="3" height="3" fill="#2b6830" />
    <rect x="4" y="2" width="2" height="2" fill="#ffe45c" />
    <rect x="10" y="2" width="2" height="2" fill="#ffe45c" />
    <rect x="4" y="3" width="1" height="1" fill="#111a14" />
    <rect x="11" y="3" width="1" height="1" fill="#111a14" />
    {/* Head & Crest */}
    <rect x="3" y="4" width="10" height="4" fill="#52a346" />
    <rect x="7" y="4" width="2" height="2" fill="#ffd35c" />
    {/* Throat & Torso */}
    <rect x="4" y="8" width="8" height="4" fill="#52a346" />
    <rect x="5" y="7" width="6" height="2" fill="#c2d878" />
    {/* Hind & front legs */}
    <rect x="1" y="9" width="3" height="4" fill="#2b6830" />
    <rect x="12" y="9" width="3" height="4" fill="#2b6830" />
    <rect x="1" y="13" width="4" height="1" fill="#52a346" />
    <rect x="11" y="13" width="4" height="1" fill="#52a346" />
  </svg>
);

interface MorphOption {
  id: AnimalForm;
  name: string;
  tag: string;
  description: string;
  controls: string;
  accentClass: string;
  icon: React.ReactNode;
}

const ANIMAL_OPTIONS: MorphOption[] = [
  {
    id: 'butterfly',
    name: 'FOREST BUTTERFLY',
    tag: '3D FLIGHT',
    description: 'Soar freely through sunbeams, glide over trees, and perch on wildflowers.',
    controls: 'SPACE: Flutter · SHIFT: Glide · E: Perch',
    accentClass: 'text-[#ff7fa8]',
    icon: <PixelButterflyIcon />,
  },
  {
    id: 'snake',
    name: 'EMERALD SNAKE',
    tag: 'CLIMB & HUNT',
    description:
      'Slither trails, climb tree trunks, and hunt frogs on land. Stays out of pond water!',
    controls: 'W/S: Climb Tree · L-CLICK / C: Bite Frog',
    accentClass: 'text-[#52d67a]',
    icon: <PixelSnakeIcon />,
  },
  {
    id: 'frog',
    name: 'POND FROG',
    tag: 'PAD LEAPER',
    description:
      'Focus crosshair on stones or lily pads for exact leaps, swim briefly, and catch butterflies. Beware wild snakes!',
    controls: 'Aim Pad + SPACE: Leap · L-CLICK / C: Tongue',
    accentClass: 'text-[#ffd35c]',
    icon: <PixelFrogIcon />,
  },
];

export const AnimalMorphModal: React.FC<AnimalMorphModalProps> = ({
  currentAnimal,
  onSelect,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070f0c]/70 p-4"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Choose Forest Form"
    >
      <div
        className="pixel-panel w-full max-w-2xl p-4 sm:p-5 text-[#f5ecd6]"
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#466350] pb-3 mb-4">
          <div>
            <div className="font-pixel text-sm sm:text-base text-[#ffd66b] tracking-wide">
              FOREST SHAPESHIFT
            </div>
            <div className="text-xs text-[#c7d6c3] mt-0.5">
              Choose a creature to explore the voxel forest in a new way.
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="pixel-btn p-1.5 text-[#e6dec8] cursor-pointer"
            aria-label="Close morph menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {ANIMAL_OPTIONS.map((opt) => {
            const active = currentAnimal === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelect(opt.id);
                  onClose();
                }}
                className={`text-left p-3 border-2 transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  active
                    ? 'bg-[#214233] border-[#ffd66b]'
                    : 'bg-[#142720] border-[#4e6d57] hover:border-[#a3bfa9] hover:bg-[#1a332a]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="p-2 bg-[#0d1a15] border border-[#4a6853]">
                      {opt.icon}
                    </div>
                    <span
                      className={`font-pixel text-[9px] px-1.5 py-0.5 border ${
                        active
                          ? 'bg-[#3c6b50] border-[#ffd66b] text-[#ffe9ad]'
                          : 'bg-[#101f19] border-[#4e6d57] text-[#b9cbb8]'
                      }`}
                    >
                      {active ? 'ACTIVE' : opt.tag}
                    </span>
                  </div>
                  <div className={`font-pixel text-xs ${active ? 'text-[#ffd66b]' : 'text-[#f8efda]'}`}>
                    {opt.name}
                  </div>
                  <p className="text-[11px] text-[#cfdcca] leading-snug mt-1.5">
                    {opt.description}
                  </p>
                </div>

                <div className={`pt-2 border-t border-[#324d3d] font-pixel text-[9px] leading-relaxed ${opt.accentClass}`}>
                  {opt.controls}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 pt-2.5 border-t border-[#354f3f] flex items-center justify-between text-[10px] font-pixel text-[#a9bda8]">
          <span>[Q]: QUICK SWITCH · RIGHT-CLICK: MORPH MENU</span>
          <span>ESC TO CLOSE</span>
        </div>
      </div>
    </div>
  );
};
