import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Check, Crop, Maximize2, Move, RotateCcw, X, ZoomIn } from 'lucide-react';
import {
  clampCoverOffsets,
  drawSquareAdComposition,
  renderSquareAdImage,
  type AdImageFitMode,
} from '../ads/adStore';

interface AdImageCropModalProps {
  open: boolean;
  img: HTMLImageElement | null;
  initialMode?: AdImageFitMode;
  onCancel: () => void;
  onConfirm: (dataUrl: string, mode: AdImageFitMode) => void;
}

const PREVIEW_SIZE = 320;
const EXPORT_SIZE = 480;

export function AdImageCropModal({
  open,
  img,
  initialMode = 'cover',
  onCancel,
  onConfirm,
}: AdImageCropModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseOffsetX: number;
    baseOffsetY: number;
    rectSize: number;
  } | null>(null);

  const [mode, setMode] = useState<AdImageFitMode>(initialMode);
  const [zoom, setZoom] = useState<number>(1);
  // Normalized offsets relative to the square side (-0.5..+0.5 range clamped by image bounds)
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open || !img) return;
    setMode(initialMode);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setDragging(false);
  }, [open, img, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  useEffect(() => {
    if (!open || !img || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const backing = Math.round(PREVIEW_SIZE * dpr);
    if (canvas.width !== backing || canvas.height !== backing) {
      canvas.width = backing;
      canvas.height = backing;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawSquareAdComposition(ctx, {
      img,
      mode,
      zoom,
      offsetX: offset.x,
      offsetY: offset.y,
      size: backing,
    });
  }, [open, img, mode, zoom, offset]);

  if (!open || !img || typeof document === 'undefined') return null;

  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  const applyZoom = (nextZoom: number) => {
    const safeZoom = Math.max(1, Math.min(3, nextZoom));
    const clamped = clampCoverOffsets({
      imageWidth: iw,
      imageHeight: ih,
      zoom: safeZoom,
      offsetX: offset.x * EXPORT_SIZE,
      offsetY: offset.y * EXPORT_SIZE,
      size: EXPORT_SIZE,
    });
    setZoom(safeZoom);
    setOffset({ x: clamped.offsetX / EXPORT_SIZE, y: clamped.offsetY / EXPORT_SIZE });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'cover') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffsetX: offset.x,
      baseOffsetY: offset.y,
      rectSize: rect.width,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || mode !== 'cover') return;
    const dxNorm = (e.clientX - drag.startX) / drag.rectSize;
    const dyNorm = (e.clientY - drag.startY) / drag.rectSize;
    const clamped = clampCoverOffsets({
      imageWidth: iw,
      imageHeight: ih,
      zoom,
      offsetX: (drag.baseOffsetX + dxNorm) * EXPORT_SIZE,
      offsetY: (drag.baseOffsetY + dyNorm) * EXPORT_SIZE,
      size: EXPORT_SIZE,
    });
    setOffset({ x: clamped.offsetX / EXPORT_SIZE, y: clamped.offsetY / EXPORT_SIZE });
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirm = () => {
    const outputSize = Math.min(EXPORT_SIZE, Math.max(320, Math.min(iw, ih)));
    const dataUrl = renderSquareAdImage({
      img,
      mode,
      zoom,
      offsetX: offset.x,
      offsetY: offset.y,
      size: mode === 'contain' ? EXPORT_SIZE : outputSize,
    });
    onConfirm(dataUrl, mode);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#040914]/88 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ad-crop-modal-title"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-white/14 bg-[#091326] text-[#F4F1EA] shadow-2xl shadow-black/75 overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <h2
              id="ad-crop-modal-title"
              className="font-editorial text-lg font-bold text-[#FAF8F4] leading-tight"
            >
              Cadrer l’image
            </h2>
            <p className="text-[11px] text-[#9BB0BE]">
              {iw} × {ih} px → format carré optimisé
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Annuler"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#F4F1EA] hover:bg-white/18 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4">
          {/* Mode toggle */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#050C18] p-1 border border-white/10">
            <button
              type="button"
              onClick={() => setMode('cover')}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                mode === 'cover'
                  ? 'bg-[#38BDF8] text-[#041322]'
                  : 'text-[#9BB0BE] hover:text-[#FAF8F4]'
              }`}
            >
              <Crop className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Remplir</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('contain')}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                mode === 'contain'
                  ? 'bg-[#38BDF8] text-[#041322]'
                  : 'text-[#9BB0BE] hover:text-[#FAF8F4]'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Adapter</span>
            </button>
          </div>

          {/* Interactive square preview */}
          <div className="relative mx-auto w-full max-w-[290px] aspect-square rounded-xl overflow-hidden border border-white/18 bg-[#060E1E] shadow-inner">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`block h-full w-full touch-none select-none ${
                mode === 'cover' ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
              }`}
            />

            {/* Subtle rule-of-thirds overlay while dragging in cover mode */}
            {mode === 'cover' && dragging && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
              </div>
            )}
          </div>

          {/* Mode-specific controls */}
          {mode === 'cover' ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#9BB0BE]">
                <span className="inline-flex items-center gap-1">
                  <Move className="w-3.5 h-3.5" aria-hidden="true" />
                  Glissez pour recadrer
                </span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-[#7DD3FC] hover:text-[#BAE6FD] font-medium"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Réinitialiser
                </button>
              </div>
              <div className="flex items-center gap-3">
                <ZoomIn className="w-4 h-4 text-[#9BB0BE] shrink-0" aria-hidden="true" />
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.02}
                  value={zoom}
                  onChange={(e) => applyZoom(parseFloat(e.target.value))}
                  aria-label="Zoom"
                  className="flex-1 accent-[#38BDF8] h-2 cursor-pointer"
                />
                <span className="w-10 text-right font-mono-tabular text-[11px] text-[#CBD6DE]">
                  {zoom.toFixed(1)}×
                </span>
              </div>
            </div>
          ) : (
            <p className="text-center text-xs leading-relaxed text-[#9BB0BE]">
              L’image entière reste visible au centre sur un fond flouté assorti : idéal pour les affiches, logos et textes.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-t border-white/10 bg-[#071020] shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[42px] px-4 rounded-xl border border-white/14 bg-white/8 text-xs sm:text-sm font-semibold text-[#E2E8F0] hover:bg-white/14 transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#F2B84B] text-[#0A1826] text-xs sm:text-sm font-bold hover:bg-[#F7C766] transition-colors"
          >
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Valider</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
