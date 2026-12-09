import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  FlaskConical,
  Plug,
  PlugZap,
  RotateCcw,
  Settings2,
  Unplug,
  Waves,
} from 'lucide-react';
import { useScale } from '../contexts/ScaleContext';
import { useData } from '../contexts/DataContext';
import { formatJakartaTime, formatKg } from '../lib/formatters';

interface LiveWeightPanelProps {
  compact?: boolean;
  onOpenSettings?: () => void;
  showSimulationControls?: boolean;
}

export function LiveWeightPanel({
  compact = false,
  onOpenSettings,
  showSimulationControls = true,
}: LiveWeightPanelProps) {
  const {
    hardwareStatus,
    hardwareMessage,
    simulationActive,
    reading,
    connectHardware,
    disconnectHardware,
    startSimulation,
    stopSimulation,
    simulateTruckWeight,
    simulateUnstableBurst,
    simulateZeroPlatform,
  } = useScale();
  const { weighingSettings } = useData();
  const [customSimWeight, setCustomSimWeight] = useState('35500');

  const isHardwareConnected = hardwareStatus === 'CONNECTED';
  const hasReading = reading.weightKg !== null && reading.isValid;
  const displayWeight = hasReading ? formatKg(reading.weightKg, false) : '---';

  return (
    <section
      aria-label="Indikator Berat Timbangan"
      className="bg-[#0B1F3A] text-white rounded-xl border border-[#19375F] overflow-hidden"
    >
      {/* Top Instrument Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#08172C] border-b border-[#19375F]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Live Weight Indicator
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-400 font-mono-tabular truncate">
            {weighingSettings.portName} / {weighingSettings.baudRate} bps
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs">
          {/* Authentic Hardware Status — NEVER shows CONNECTED during simulation */}
          <div className="flex items-center gap-1.5 font-semibold">
            {isHardwareConnected ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                <span className="text-emerald-400">CONNECTED</span>
              </>
            ) : (
              <>
                <Unplug className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-slate-400">DISCONNECTED</span>
              </>
            )}
          </div>

          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>

          {/* Stability Status — NEVER shows STABLE unless indicator confirmed */}
          <div className="flex items-center gap-1.5 font-semibold">
            {hasReading && reading.isStable ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">STABLE</span>
              </>
            ) : (
              <>
                <Activity className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-amber-400">UNSTABLE</span>
              </>
            )}
          </div>

          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Pengaturan RS-232
            </button>
          )}
        </div>
      </div>

      {/* Main Digital Readout */}
      <div className={`px-6 ${compact ? 'py-5' : 'py-6'}`}>
        {simulationActive && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <FlaskConical className="w-4 h-4 text-amber-300 shrink-0" />
              <span>MODE SIMULASI AKTIF — Data berat disimulasikan untuk pengujian (Perangkat RS-232 fisik: DISCONNECTED)</span>
            </div>
            <button
              type="button"
              onClick={stopSimulation}
              className="text-amber-200 hover:text-white underline font-semibold whitespace-nowrap"
            >
              Hentikan Simulasi
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div>
            <div className="flex items-baseline gap-3">
              <span
                className={`font-mono-tabular font-bold tracking-tight leading-none ${
                  compact ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-6xl'
                } ${
                  !hasReading
                    ? 'text-slate-500'
                    : reading.isStable
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                {displayWeight}
              </span>
              <span className="text-xl sm:text-2xl font-semibold text-slate-300 tracking-wide">
                KG
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span>
                Sumber:{' '}
                <strong className="text-slate-200 font-medium">
                  {reading.source === 'WEB_SERIAL'
                    ? 'RS-232 Web Serial'
                    : reading.source === 'LOCAL_BRIDGE'
                    ? 'RS-232 Local Serial Bridge'
                    : reading.source === 'SIMULATION'
                    ? 'Simulasi Pengujian'
                    : 'Belum ada pembacaan'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                Raw: <span className="text-slate-200">{reading.rawFrame || '-'}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                Pembacaan: {reading.lastReadAt ? formatJakartaTime(reading.lastReadAt) : '-'}
              </span>
            </div>

            {(reading.errorMessage || (!isHardwareConnected && !simulationActive)) && (
              <p className="mt-2 text-xs text-slate-300">
                {reading.errorMessage || hardwareMessage}
              </p>
            )}
          </div>

          {/* Hardware / Simulation Action Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isHardwareConnected ? (
              <button
                type="button"
                onClick={disconnectHardware}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-red-600/90 hover:bg-red-600 text-white rounded-lg transition-colors whitespace-nowrap"
              >
                <Unplug className="w-4 h-4" />
                Putuskan RS-232
              </button>
            ) : (
              <button
                type="button"
                onClick={() => connectHardware()}
                disabled={hardwareStatus === 'CONNECTING'}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {hardwareStatus === 'CONNECTING' ? (
                  <PlugZap className="w-4 h-4" />
                ) : (
                  <Plug className="w-4 h-4" />
                )}
                {hardwareStatus === 'CONNECTING' ? 'Menghubungkan...' : 'Hubungkan RS-232'}
              </button>
            )}

            {showSimulationControls && !simulationActive && !isHardwareConnected && (
              <button
                type="button"
                onClick={() => startSimulation(15500)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#163A63] hover:bg-[#1E4B7E] text-slate-100 border border-[#2A5A8F] rounded-lg transition-colors whitespace-nowrap"
              >
                <FlaskConical className="w-4 h-4 text-amber-300" />
                Aktifkan Mode Simulasi
              </button>
            )}
          </div>
        </div>

        {/* Dedicated Simulation Bench Controls (only visible when Simulation Mode is active) */}
        {showSimulationControls && simulationActive && (
          <div className="mt-4 pt-4 border-t border-[#19375F] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400 mr-1">Simulasi Beban Truk:</span>
              {[
                { label: 'Kosong 15.500 KG', val: 15500 },
                { label: 'Isi 35.500 KG', val: 35500 },
                { label: 'Tronton 28.400 KG', val: 28400 },
                { label: 'Trailer 44.200 KG', val: 44200 },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => {
                    setCustomSimWeight(String(preset.val));
                    simulateTruckWeight(preset.val);
                  }}
                  className="px-2.5 py-1.5 text-xs font-mono-tabular font-medium bg-[#132E52] hover:bg-[#1B3E6B] text-slate-200 border border-[#254E80] rounded-md transition-colors whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={simulateUnstableBurst}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#132E52] hover:bg-[#1B3E6B] text-amber-300 border border-[#254E80] rounded-md transition-colors whitespace-nowrap"
              >
                <Waves className="w-3.5 h-3.5" />
                Goyang (Unstable)
              </button>
              <button
                type="button"
                onClick={simulateZeroPlatform}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#132E52] hover:bg-[#1B3E6B] text-slate-300 border border-[#254E80] rounded-md transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Nol (0 KG)
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseInt(customSimWeight, 10);
                if (!Number.isNaN(parsed) && parsed >= 0) {
                  simulateTruckWeight(parsed);
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="number"
                min={0}
                max={120000}
                step={10}
                value={customSimWeight}
                onChange={(e) => setCustomSimWeight(e.target.value)}
                aria-label="Berat simulasi kustom (KG)"
                className="w-28 px-2.5 py-1.5 text-xs font-mono-tabular bg-[#08172C] border border-[#254E80] rounded-md text-white focus:outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-md transition-colors whitespace-nowrap"
              >
                Set KG
              </button>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
