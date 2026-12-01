import './styles/main.css';
import { Game } from './core/Game.ts';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const loadingScreen = document.getElementById('loading-screen');
  const loadingFill = document.getElementById('loading-bar-fill');
  const loadingStatus = document.getElementById('loading-status');
  const errorScreen = document.getElementById('error-screen');
  const errorMessage = document.getElementById('error-message');

  if (!canvas) {
    throw new Error('Missing #game-canvas element');
  }

  const updateLoading = (pct: number, label: string): void => {
    if (loadingFill) loadingFill.style.width = `${pct}%`;
    if (loadingStatus) loadingStatus.textContent = label;
  };

  try {
    await Game.launch(canvas, updateLoading);
    loadingScreen?.classList.add('hidden');
  } catch (err) {
    console.error('Failed to launch game:', err);
    loadingScreen?.classList.add('hidden');
    if (errorMessage) {
      errorMessage.textContent =
        err instanceof Error ? err.message : 'Unexpected WebGL or physics initialization failure.';
    }
    errorScreen?.classList.remove('hidden');
  }
}

void bootstrap();
