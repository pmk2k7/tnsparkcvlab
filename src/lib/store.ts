import { create } from 'zustand';
import type * as Blockly from 'blockly';
import type { LogKind } from './executor';

export type LogEntry = {
  id: number;
  text: string;
  kind: LogKind;
  at: number;
};

type LabState = {
  workspace: Blockly.WorkspaceSvg | null;
  setWorkspace: (workspace: Blockly.WorkspaceSvg | null) => void;

  title: string;
  setTitle: (title: string) => void;

  running: boolean;
  setRunning: (running: boolean) => void;

  log: LogEntry[];
  addLog: (text: string, kind?: LogKind) => void;
  clearLog: () => void;

  flash: number;
  triggerFlash: () => void;

  toast: { id: number; text: string } | null;
  notify: (text: string, duration?: number) => void;
  dismissToast: () => void;

  showTrainer: boolean;
  setShowTrainer: (show: boolean) => void;

  showHelp: boolean;
  setShowHelp: (show: boolean) => void;
};

let logId = 0;
let toastTimer: number | undefined;

export const useLab = create<LabState>((set) => ({
  workspace: null,
  setWorkspace: (workspace) => set({ workspace }),

  title: 'My vision pipeline',
  setTitle: (title) => set({ title }),

  running: false,
  setRunning: (running) => set({ running }),

  log: [],
  addLog: (text, kind = 'info') =>
    set((state) => {
      logId += 1;
      const next = [...state.log, { id: logId, text, kind, at: Date.now() }];
      return { log: next.slice(-80) };
    }),
  clearLog: () => set({ log: [] }),

  flash: 0,
  triggerFlash: () => set((state) => ({ flash: state.flash + 1 })),

  toast: null,
  notify: (text, duration = 2800) => {
    const id = Date.now();
    set({ toast: { id, text } });
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => set({ toast: null }), duration);
  },
  dismissToast: () => set({ toast: null }),

  showTrainer: false,
  setShowTrainer: (showTrainer) => set({ showTrainer }),

  showHelp: false,
  setShowHelp: (showHelp) => set({ showHelp }),
}));
