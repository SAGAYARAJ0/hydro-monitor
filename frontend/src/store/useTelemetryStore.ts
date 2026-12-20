import { create } from 'zustand';

export interface TelemetryData {
  device: string;
  timestamp: string | number;
  [key: string]: any;
}

interface TelemetryStore {
  latestData: TelemetryData;
  history: TelemetryData[];
  updateSensor: (payload: { deviceId: string; sensor: string; value: number; timestamp: string }) => void;
  hydrateSnapshot: (
    deviceId: string,
    latest: Record<string, number>,
    points?: Array<{ timestamp: string; sensor: string; value: number }>
  ) => void;
  reset: () => void;
}

export const useTelemetryStore = create<TelemetryStore>((set) => ({
  latestData: { device: '', timestamp: Date.now() },
  history: [],
  updateSensor: (payload) => set((state) => {
    const updatedData: TelemetryData = {
      ...state.latestData,
      device: payload.deviceId,
      timestamp: payload.timestamp,
      [payload.sensor]: payload.value,
    };

    const newHistory = [...state.history, updatedData].slice(-120);

    return {
      latestData: updatedData,
      history: newHistory,
    };
  }),
  hydrateSnapshot: (deviceId, latest, points = []) => set(() => {
    const byTs: Record<string, TelemetryData> = {};
    for (const pt of points) {
      if (!byTs[pt.timestamp]) {
        byTs[pt.timestamp] = { device: deviceId, timestamp: pt.timestamp };
      }
      byTs[pt.timestamp][pt.sensor] = pt.value;
    }
    const sortedHistory = Object.values(byTs)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      .slice(-120);

    return {
      latestData: {
        device: deviceId,
        timestamp: Date.now(),
        ...latest,
      },
      history: sortedHistory,
    };
  }),
  reset: () => set({ latestData: { device: '', timestamp: Date.now() }, history: [] }),
}));
