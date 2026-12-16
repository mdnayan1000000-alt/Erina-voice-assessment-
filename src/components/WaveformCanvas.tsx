import { useEffect, useRef } from 'react';

interface WaveformCanvasProps {
  waveform: Float32Array | null;
  isListening: boolean;
  vadActive: boolean;
}

export function WaveformCanvas({ waveform, isListening, vadActive }: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    }

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle baseline grid
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    if (!waveform || waveform.length === 0 || !isListening) {
      return;
    }

    ctx.strokeStyle = vadActive ? '#0D9488' : '#64748B';
    ctx.lineWidth = 2 * dpr;
    ctx.lineJoin = 'round';
    ctx.beginPath();

    const step = Math.max(1, Math.floor(waveform.length / 160));
    const totalPoints = Math.floor(waveform.length / step);
    for (let i = 0; i < totalPoints; i++) {
      const sample = waveform[i * step] ?? 0;
      const clamped = Math.max(-1, Math.min(1, sample * 2.5));
      const x = (i / Math.max(1, totalPoints - 1)) * w;
      const y = h / 2 + clamped * (h * 0.42);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [waveform, isListening, vadActive]);

  return (
    <div className="relative w-full h-28 bg-slate-50 border border-slate-200 rounded-lg overflow-hidden">
      <canvas ref={canvasRef} className="w-full h-full block" />
      {!isListening && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
          মাইক্রোফোন চালু করলে লাইভ অডিও ওয়েভফর্ম এখানে দেখা যাবে
        </div>
      )}
    </div>
  );
}
