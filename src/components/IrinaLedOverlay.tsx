import { IrinaListenPhase } from '../lib/irinaWakeEngine';

interface IrinaLedOverlayProps {
  phase: IrinaListenPhase;
  ledBoostActive: boolean;
  vadProb: number;
}

export function IrinaLedOverlay({ phase, ledBoostActive, vadProb }: IrinaLedOverlayProps) {
  const isWakeOrCommand = ledBoostActive || phase === 'command' || phase === 'executing';

  if (!isWakeOrCommand) {
    return null;
  }

  const borderOpacity = Math.min(1, 0.85 + vadProb * 0.15);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden transition-opacity duration-300"
      style={{ opacity: borderOpacity }}
    >
      {/* Crisp hollow glowing LED strip around all 4 edges of the screen */}
      <div
        className="absolute inset-0"
        style={{
          padding: isWakeOrCommand ? '5px' : '3px',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      >
        <div
          className={`w-[200vmax] h-[200vmax] -ml-[50vmax] -mt-[50vmax] ${
            isWakeOrCommand ? 'animate-irina-led-spin-fast' : 'animate-irina-led-spin'
          }`}
          style={{
            background: isWakeOrCommand
              ? 'conic-gradient(from 0deg, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #f59e0b, #10b981, #06b6d4)'
              : 'conic-gradient(from 0deg, #0d9488, #0284c7, #6366f1, #0d9488)',
          }}
        />
      </div>

      {/* Soft inner LED bloom halo around screen edges */}
      <div
        className="absolute inset-0 transition-all duration-300"
        style={{
          boxShadow: isWakeOrCommand
            ? 'inset 0 0 28px rgba(6, 182, 212, 0.55), inset 0 0 64px rgba(139, 92, 246, 0.38)'
            : 'inset 0 0 18px rgba(13, 148, 136, 0.22)',
        }}
      />

      {/* Ambient bottom LED wave glow when woken by "হেই ইরিনা / হেই এরিনা" */}
      {isWakeOrCommand && (
        <div
          className="absolute -bottom-6 left-1/2 -translate-x-1/2 w-[92%] max-w-2xl h-20 rounded-full animate-irina-led-pulse"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(6,182,212,0.55) 0%, rgba(168,85,247,0.4) 48%, rgba(236,72,153,0) 78%)',
            filter: 'blur(16px)',
          }}
        />
      )}
    </div>
  );
}
