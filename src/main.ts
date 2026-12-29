import './style.css';
import { GameEngine } from './engine/game';
import { loadPersistentData } from './systems/storage';
import { GameUI } from './ui/ui';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
const uiRoot = document.querySelector<HTMLElement>('#ui-root');

if (!canvas || !uiRoot) {
  throw new Error('Missing #game-canvas or #ui-root');
}

const data = loadPersistentData();

let ui: GameUI;
const engine = new GameEngine(canvas, data, (snap) => {
  ui?.update(snap);
});

ui = new GameUI(uiRoot, engine, data);
engine.pushHud();
engine.start();
