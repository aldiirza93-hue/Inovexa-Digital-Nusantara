import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { parseSerialFrame } from '../lib/serialParser';
import { LiveScaleReading, WeighingSettings, WeightSource } from '../types/weighbridge';
import { useData } from './DataContext';

// Minimal Web Serial API typing so TypeScript builds cleanly across browsers
interface WebSerialPort {
  open(options: {
    baudRate: number;
    dataBits?: 7 | 8;
    stopBits?: 1 | 2;
    parity?: 'none' | 'even' | 'odd';
    flowControl?: 'none' | 'hardware';
  }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<BufferSource> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(): Promise<WebSerialPort>;
  };
}

export type HardwareConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR';

interface ScaleContextValue {
  hardwareStatus: HardwareConnectionStatus;
  hardwareMessage: string;
  simulationActive: boolean;
  reading: LiveScaleReading;
  webSerialSupported: boolean;
  bridgePorts: { path: string; friendlyName: string }[];
  connectHardware: (overrideSettings?: WeighingSettings) => Promise<void>;
  disconnectHardware: () => Promise<void>;
  testHardwareConnection: (overrideSettings?: WeighingSettings) => Promise<{ ok: boolean; message: string }>;
  requestBridgePortList: (bridgeUrl?: string) => Promise<void>;
  startSimulation: (initialTargetKg?: number) => void;
  stopSimulation: () => void;
  simulateTruckWeight: (targetKg: number) => void;
  simulateUnstableBurst: () => void;
  simulateZeroPlatform: () => void;
}

const EMPTY_READING: LiveScaleReading = {
  weightKg: null,
  isStable: false,
  isValid: false,
  rawFrame: '',
  lastReadAt: null,
  source: null,
  errorMessage: null,
};

const ScaleContext = createContext<ScaleContextValue | null>(null);

export function ScaleProvider({ children }: { children: React.ReactNode }) {
  const { weighingSettings } = useData();
  const settingsRef = useRef<WeighingSettings>(weighingSettings);
  useEffect(() => {
    settingsRef.current = weighingSettings;
  }, [weighingSettings]);

  const webSerialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;

  const [hardwareStatus, setHardwareStatus] = useState<HardwareConnectionStatus>('DISCONNECTED');
  const [hardwareMessage, setHardwareMessage] = useState<string>('Indikator timbangan RS-232 belum terhubung.');
  const [simulationActive, setSimulationActive] = useState<boolean>(false);
  const [reading, setReading] = useState<LiveScaleReading>(EMPTY_READING);
  const [bridgePorts, setBridgePorts] = useState<{ path: string; friendlyName: string }[]>([]);

  // Hardware handles
  const serialPortRef = useRef<WebSerialPort | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<string> | null>(null);
  const serialReadingLoopRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Simulation timer & state (strictly isolated from real hardware)
  const simTimerRef = useRef<number | null>(null);
  const simCurrentKgRef = useRef<number>(0);
  const simTargetKgRef = useRef<number>(0);
  const simTicksStableRef = useRef<number>(0);
  const lastValidWeightRef = useRef<number | null>(null);

  const handleIncomingFrame = useCallback((rawFrame: string, source: WeightSource) => {
    const parsed = parseSerialFrame(rawFrame, settingsRef.current);
    const now = new Date();

    if (!parsed.valid || parsed.weightKg === null) {
      // Reject invalid frame without overwriting weight to 0 arbitrarily
      setReading((prev) => ({
        ...prev,
        isStable: false,
        isValid: false,
        rawFrame,
        lastReadAt: now,
        source,
        errorMessage: parsed.error || 'Data serial tidak valid.',
      }));
      return;
    }

    // Anti-glitch guard: ignore single-frame spurious drop to 0 if previous weight was > 500kg and unstable
    if (
      parsed.weightKg === 0 &&
      !parsed.isStable &&
      lastValidWeightRef.current !== null &&
      lastValidWeightRef.current > 500
    ) {
      setReading((prev) => ({
        ...prev,
        isStable: false,
        rawFrame,
        lastReadAt: now,
        source,
        errorMessage: 'Menahan pembacaan nol sesaat (fluktuasi sinyal).',
      }));
      return;
    }

    lastValidWeightRef.current = parsed.weightKg;
    setReading({
      weightKg: parsed.weightKg,
      isStable: parsed.isStable,
      isValid: true,
      rawFrame: parsed.rawFrame,
      lastReadAt: now,
      source,
      errorMessage: null,
    });
  }, []);

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimulationActive(false);
    setReading((prev) => (prev.source === 'SIMULATION' ? EMPTY_READING : prev));
  }, []);

  const disconnectHardware = useCallback(async () => {
    serialReadingLoopRef.current = false;

    if (serialReaderRef.current) {
      try {
        await serialReaderRef.current.cancel();
      } catch {
        // Ignore close errors
      }
      serialReaderRef.current = null;
    }

    if (serialPortRef.current) {
      try {
        await serialPortRef.current.close();
      } catch {
        // Ignore close errors
      }
      serialPortRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'disconnect' }));
        }
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    setHardwareStatus('DISCONNECTED');
    setHardwareMessage('Koneksi indikator RS-232 diputuskan.');
    setReading((prev) => (prev.source !== 'SIMULATION' ? EMPTY_READING : prev));
  }, []);

  const connectHardware = useCallback(
    async (overrideSettings?: WeighingSettings) => {
      const cfg = overrideSettings || settingsRef.current;
      stopSimulation();
      await disconnectHardware();

      if (cfg.connectionMode === 'SIMULATION') {
        setHardwareStatus('DISCONNECTED');
        setHardwareMessage('Mode Simulasi dipilih. Perangkat RS-232 fisik tidak terhubung.');
        return;
      }

      if (cfg.connectionMode === 'WEB_SERIAL') {
        const nav = navigator as NavigatorWithSerial;
        if (!nav.serial) {
          setHardwareStatus('ERROR');
          setHardwareMessage(
            'Browser ini tidak mendukung Web Serial API. Gunakan Chrome/Edge Desktop atau beralih ke Local Serial Bridge.'
          );
          return;
        }

        setHardwareStatus('CONNECTING');
        setHardwareMessage(`Meminta izin port serial (${cfg.portName})...`);

        try {
          const port = await nav.serial.requestPort();
          await port.open({
            baudRate: cfg.baudRate,
            dataBits: cfg.dataBits,
            stopBits: cfg.stopBits,
            parity: cfg.parity,
            flowControl: cfg.flowControl === 'hardware' ? 'hardware' : 'none',
          });

          serialPortRef.current = port;
          setHardwareStatus('CONNECTED');
          setHardwareMessage(`Terhubung melalui Web Serial API (${cfg.baudRate} bps, ${cfg.dataBits}-${cfg.parity[0].toUpperCase()}-${cfg.stopBits}).`);

          if (port.readable) {
            const textDecoder = new TextDecoderStream();
            port.readable.pipeTo(textDecoder.writable).catch(() => {});
            const reader = textDecoder.readable.getReader();
            serialReaderRef.current = reader;
            serialReadingLoopRef.current = true;

            let buffer = '';
            (async () => {
              try {
                while (serialReadingLoopRef.current) {
                  const { value, done } = await reader.read();
                  if (done) break;
                  if (value) {
                    buffer += value;
                    const lines = buffer.split(/\r?\n/);
                    buffer = lines.pop() || '';
                    for (const line of lines) {
                      if (line.trim()) {
                        handleIncomingFrame(line, 'WEB_SERIAL');
                      }
                    }
                  }
                }
              } catch (readErr) {
                if (serialReadingLoopRef.current) {
                  setHardwareStatus('ERROR');
                  setHardwareMessage(
                    `Pembacaan serial terputus: ${readErr instanceof Error ? readErr.message : 'Error tidak diketahui'}`
                  );
                }
              }
            })();
          }
        } catch (err) {
          setHardwareStatus('ERROR');
          setHardwareMessage(
            err instanceof Error
              ? `Gagal membuka port Web Serial: ${err.message}`
              : 'Gagal membuka port Web Serial.'
          );
        }
        return;
      }

      // LOCAL_BRIDGE mode via WebSocket to Node.js SerialPort bridge on Windows PC
      if (cfg.connectionMode === 'LOCAL_BRIDGE') {
        const url = (cfg.bridgeUrl || 'ws://127.0.0.1:8765').trim();
        setHardwareStatus('CONNECTING');
        setHardwareMessage(`Menghubungkan ke Local Serial Bridge (${url})...`);

        try {
          const ws = new WebSocket(url);
          wsRef.current = ws;

          ws.onopen = () => {
            ws.send(
              JSON.stringify({
                type: 'connect',
                config: {
                  portName: cfg.portName,
                  baudRate: cfg.baudRate,
                  dataBits: cfg.dataBits,
                  parity: cfg.parity,
                  stopBits: cfg.stopBits,
                  flowControl: cfg.flowControl,
                },
              })
            );
          };

          ws.onmessage = (event) => {
            try {
              const msg = JSON.parse(String(event.data));
              if (msg.type === 'status') {
                if (msg.connected) {
                  setHardwareStatus('CONNECTED');
                  setHardwareMessage(msg.message || `Terhubung ke ${cfg.portName} melalui Local Serial Bridge.`);
                } else {
                  setHardwareStatus('DISCONNECTED');
                  setHardwareMessage(msg.message || 'Port serial pada Local Bridge ditutup.');
                }
              } else if (msg.type === 'reading' && typeof msg.raw === 'string') {
                handleIncomingFrame(msg.raw, 'LOCAL_BRIDGE');
              } else if (msg.type === 'ports' && Array.isArray(msg.ports)) {
                setBridgePorts(msg.ports);
              } else if (msg.type === 'error') {
                setHardwareStatus('ERROR');
                setHardwareMessage(msg.message || 'Error dari Local Serial Bridge.');
              }
            } catch {
              // Ignore malformed messages
            }
          };

          ws.onerror = () => {
            setHardwareStatus('ERROR');
            setHardwareMessage(
              `Tidak dapat terhubung ke Local Serial Bridge di ${url}. Pastikan aplikasi bridge Node.js sedang berjalan di PC timbangan.`
            );
          };

          ws.onclose = () => {
            setHardwareStatus((prev) => (prev === 'CONNECTED' ? 'DISCONNECTED' : prev));
          };
        } catch (err) {
          setHardwareStatus('ERROR');
          setHardwareMessage(err instanceof Error ? err.message : 'Gagal membuat koneksi WebSocket bridge.');
        }
      }
    },
    [disconnectHardware, handleIncomingFrame, stopSimulation]
  );

  const requestBridgePortList = useCallback(async (bridgeUrl?: string) => {
    const url = (bridgeUrl || settingsRef.current.bridgeUrl || 'ws://127.0.0.1:8765').trim();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'list_ports' }));
      return;
    }
    return new Promise<void>((resolve) => {
      try {
        const tempWs = new WebSocket(url);
        const timer = window.setTimeout(() => {
          tempWs.close();
          resolve();
        }, 2500);
        tempWs.onopen = () => {
          tempWs.send(JSON.stringify({ type: 'list_ports' }));
        };
        tempWs.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            if (msg.type === 'ports' && Array.isArray(msg.ports)) {
              setBridgePorts(msg.ports);
              window.clearTimeout(timer);
              tempWs.close();
              resolve();
            }
          } catch {
            // ignore
          }
        };
        tempWs.onerror = () => {
          window.clearTimeout(timer);
          resolve();
        };
      } catch {
        resolve();
      }
    });
  }, []);

  const testHardwareConnection = useCallback(
    async (overrideSettings?: WeighingSettings): Promise<{ ok: boolean; message: string }> => {
      const cfg = overrideSettings || settingsRef.current;
      if (cfg.connectionMode === 'WEB_SERIAL') {
        if (!webSerialSupported) {
          return {
            ok: false,
            message: 'Browser tidak mendukung Web Serial API. Gunakan Chrome/Edge desktop atau Local Serial Bridge.',
          };
        }
        return {
          ok: hardwareStatus === 'CONNECTED',
          message:
            hardwareStatus === 'CONNECTED'
              ? `Port Web Serial aktif dan siap membaca (${cfg.baudRate} bps).`
              : 'Web Serial API tersedia di browser ini. Klik CONNECT untuk memilih COM port fisik.',
        };
      }

      if (cfg.connectionMode === 'LOCAL_BRIDGE') {
        const url = (cfg.bridgeUrl || 'ws://127.0.0.1:8765').trim();
        return new Promise((resolve) => {
          try {
            const ws = new WebSocket(url);
            const timeout = window.setTimeout(() => {
              ws.close();
              resolve({
                ok: false,
                message: `Timeout menghubungi Local Serial Bridge di ${url}. Jalankan "npm start" di folder local-serial-bridge pada PC Windows.`,
              });
            }, 2500);

            ws.onopen = () => {
              ws.send(JSON.stringify({ type: 'ping' }));
            };
            ws.onmessage = (ev) => {
              try {
                const msg = JSON.parse(String(ev.data));
                if (msg.type === 'pong' || msg.type === 'hello') {
                  window.clearTimeout(timeout);
                  ws.close();
                  resolve({
                    ok: true,
                    message: `Local Serial Bridge merespons normal di ${url}. Siap membuka ${cfg.portName}.`,
                  });
                }
              } catch {
                // ignore
              }
            };
            ws.onerror = () => {
              window.clearTimeout(timeout);
              resolve({
                ok: false,
                message: `Bridge tidak terjangkau di ${url}. Pastikan local-serial-bridge aktif di PC timbangan.`,
              });
            };
          } catch {
            resolve({ ok: false, message: 'URL Local Serial Bridge tidak valid.' });
          }
        });
      }

      return {
        ok: true,
        message: 'Mode Simulasi siap digunakan untuk pengujian operasional (bukan perangkat RS-232 fisik).',
      };
    },
    [hardwareStatus, webSerialSupported]
  );

  // Cleanly separated Simulation Mode (NEVER sets hardwareStatus = CONNECTED)
  const startSimulation = useCallback(
    (initialTargetKg = 15500) => {
      disconnectHardware();
      if (simTimerRef.current !== null) {
        window.clearInterval(simTimerRef.current);
      }
      setSimulationActive(true);
      simCurrentKgRef.current = Math.max(0, initialTargetKg - 2800);
      simTargetKgRef.current = initialTargetKg;
      simTicksStableRef.current = 0;

      simTimerRef.current = window.setInterval(() => {
        const target = simTargetKgRef.current;
        const curr = simCurrentKgRef.current;
        const diff = target - curr;

        let nextKg = curr;
        let isStable = false;

        if (Math.abs(diff) > 35) {
          // Truck rolling onto / off scale -> ramping + slight vibration -> UNSTABLE
          const step = Math.round(diff * 0.45 + (Math.random() - 0.5) * 80);
          nextKg = Math.max(0, curr + step);
          simTicksStableRef.current = 0;
          isStable = false;
        } else {
          nextKg = target;
          simTicksStableRef.current += 1;
          // Require 4 consecutive settled readings (~1.2s) before indicator emits ST (STABLE)
          isStable = simTicksStableRef.current >= 4;
        }

        simCurrentKgRef.current = nextKg;
        const prefix = isStable ? 'ST' : 'US';
        const padded = String(Math.round(nextKg)).padStart(7, '0');
        const simulatedFrame = `${prefix},GS,+${padded} kg`;

        setReading({
          weightKg: Math.round(nextKg),
          isStable,
          isValid: true,
          rawFrame: simulatedFrame,
          lastReadAt: new Date(),
          source: 'SIMULATION',
          errorMessage: null,
        });
      }, 300);
    },
    [disconnectHardware]
  );

  const simulateTruckWeight = useCallback(
    (targetKg: number) => {
      if (!simulationActive) {
        startSimulation(targetKg);
        return;
      }
      simTargetKgRef.current = Math.max(0, Math.round(targetKg));
      simTicksStableRef.current = 0;
    },
    [simulationActive, startSimulation]
  );

  const simulateUnstableBurst = useCallback(() => {
    if (!simulationActive) return;
    simCurrentKgRef.current = Math.max(0, simTargetKgRef.current + (Math.random() > 0.5 ? 420 : -420));
    simTicksStableRef.current = 0;
  }, [simulationActive]);

  const simulateZeroPlatform = useCallback(() => {
    if (!simulationActive) return;
    simTargetKgRef.current = 0;
    simTicksStableRef.current = 0;
  }, [simulationActive]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (simTimerRef.current !== null) window.clearInterval(simTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  return (
    <ScaleContext.Provider
      value={{
        hardwareStatus,
        hardwareMessage,
        simulationActive,
        reading,
        webSerialSupported,
        bridgePorts,
        connectHardware,
        disconnectHardware,
        testHardwareConnection,
        requestBridgePortList,
        startSimulation,
        stopSimulation,
        simulateTruckWeight,
        simulateUnstableBurst,
        simulateZeroPlatform,
      }}
    >
      {children}
    </ScaleContext.Provider>
  );
}

export function useScale() {
  const ctx = useContext(ScaleContext);
  if (!ctx) throw new Error('useScale must be used inside ScaleProvider');
  return ctx;
}
