import React, { useRef, useState } from 'react';
import { ChevronsRight, Loader2, ShieldAlert } from 'lucide-react';
import { hapticMedium, hapticSuccess, hapticWarning } from '../services/haptics';

interface SlideToConfirmProps {
  label: string;
  confirmingLabel?: string;
  danger?: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<void> | void;
}

export const SlideToConfirm: React.FC<SlideToConfirmProps> = ({
  label,
  confirmingLabel = '正在执行...',
  danger = true,
  disabled = false,
  onConfirm,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const startXRef = useRef(0);
  const maxTravelRef = useRef(1);

  const handleStart = (clientX: number) => {
    if (disabled || busy) return;
    const track = trackRef.current;
    if (!track) return;
    const thumbWidth = 44;
    maxTravelRef.current = Math.max(1, track.clientWidth - thumbWidth - 8);
    startXRef.current = clientX;
    setDragging(true);
    hapticMedium();
  };

  const handleMove = (clientX: number) => {
    if (!dragging || busy) return;
    const delta = Math.max(0, Math.min(maxTravelRef.current, clientX - startXRef.current));
    setProgress(delta / maxTravelRef.current);
  };

  const handleEnd = async () => {
    if (!dragging || busy) return;
    setDragging(false);
    if (progress >= 0.86) {
      setProgress(1);
      setBusy(true);
      await hapticWarning();
      try {
        await onConfirm();
        await hapticSuccess();
      } finally {
        setBusy(false);
        setProgress(0);
      }
    } else {
      setProgress(0);
    }
  };

  const trackWidth = trackRef.current?.clientWidth ?? 260;
  const thumbX = progress * Math.max(0, trackWidth - 52);

  return (
    <div
      ref={trackRef}
      className={`relative h-12 rounded-xl overflow-hidden select-none touch-none border craft-transition ${
        danger
          ? 'bg-[#FF4D6A]/10 border-[#FF4D6A]/35'
          : 'bg-[#F59E0B]/10 border-[#F59E0B]/35'
      } ${disabled ? 'opacity-40 pointer-events-none' : ''}`}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        handleStart(e.clientX);
      }}
      onPointerMove={(e) => handleMove(e.clientX)}
      onPointerUp={() => handleEnd()}
      onPointerCancel={() => {
        setDragging(false);
        setProgress(0);
      }}
    >
      {/* Active fill trail */}
      <div
        className={`absolute inset-y-0 left-0 ${
          danger ? 'bg-[#FF4D6A]/25' : 'bg-[#F59E0B]/25'
        }`}
        style={{
          width: `${Math.min(100, progress * 100 + 16)}%`,
          transition: dragging ? 'none' : 'width 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* Centered text */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-12">
        <span
          className={`text-xs font-semibold tracking-wide flex items-center gap-1.5 ${
            danger ? 'text-[#FF4D6A]' : 'text-[#F59E0B]'
          }`}
          style={{ opacity: busy ? 1 : Math.max(0.25, 1 - progress * 0.9) }}
        >
          {busy ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {confirmingLabel}
            </>
          ) : (
            <>
              <ShieldAlert className="w-3.5 h-3.5" />
              {label}
            </>
          )}
        </span>
      </div>

      {/* Draggable thumb */}
      <div
        className={`absolute top-1 left-1 w-10 h-10 rounded-lg flex items-center justify-center shadow-lg ${
          danger
            ? 'bg-[#FF4D6A] text-[#090C10]'
            : 'bg-[#F59E0B] text-[#090C10]'
        }`}
        style={{
          transform: `translateX(${thumbX}px)`,
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronsRight className="w-5 h-5" />}
      </div>
    </div>
  );
};
