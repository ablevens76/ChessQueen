import { useEffect } from 'react';

export function useChessKeyboard({
  onPrev,
  onNext,
  onStart,
  onEnd,
  onTogglePlay,
  onFlip,
  onToggleThreats,
  enabled = true,
}) {
  useEffect(() => {
    if (!enabled) return;
    const handler = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          onPrev?.();
          break;
        case 'ArrowRight':
          e.preventDefault();
          onNext?.();
          break;
        case 'Home':
          e.preventDefault();
          onStart?.();
          break;
        case 'End':
          e.preventDefault();
          onEnd?.();
          break;
        case ' ':
          if (onTogglePlay) {
            e.preventDefault();
            onTogglePlay();
          }
          break;
        case 'f':
        case 'F':
          onFlip?.();
          break;
        case 't':
        case 'T':
          onToggleThreats?.();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, onPrev, onNext, onStart, onEnd, onTogglePlay, onFlip, onToggleThreats]);
}
