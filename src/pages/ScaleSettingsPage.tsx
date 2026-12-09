import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Plug,
  RefreshCw,
  Save,
  Terminal,
  Unplug,
  Wrench,
} from 'lucide-react';
import { LiveWeightPanel } from '../components/LiveWeightPanel';
import { useData } from '../contexts/DataContext';
import { useScale } from '../contexts/ScaleContext';
import { formatJakartaTime, formatKg } from '../lib/formatters';
import { PARSER_PRESET_INFO, parseSerialFrame } from '../lib/serialParser';
import { PaperSize, ParserPreset, WeighingSettings, WeightSource } from '../types/weighbridge';

const COM_PORTS = Array.from({ length: 12 }, (_, i) => `COM${i + 1}`);
const BAUD_RATES: (2400 | 4800 | 9600 | 19200)[] = [2400, 4800, 9600, 19200];

export function ScaleSettingsPage() {
  const { weighingSettings, saveWeighingSettings } = useData();
  const {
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
  } = useScale();

  const [form, setForm] = useState<WeighingSettings>(weighingSettings);
  const [saving, setSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [testRawSample, setTestRawSample] = useState(
    PARSER_PRESET_INFO[weighingSettings.parserPreset]?.sample || 'ST,GS,+0035500 kg'
  );

  useEffect(() => {
    setForm(weighingSettings);
  }, [weighingSettings]);

  const parsedTest = parseSerialFrame(testRawSample, form);

  const handlePresetChange = (preset: ParserPreset) => {
    const info = PARSER_PRESET_INFO[preset];
    setForm((prev) => ({
      ...prev,
      parserPreset: preset,
      parserRegex: info.regex,
      stableToken: info.stableToken,
      unstableToken: info.unstableToken,
    }));
    setTestRawSample(info.sample);
  };

  const handleTest = async () => {
    setStatusNotice(null);
    const res = await testHardwareConnection(form);
    setStatusNotice({ ok: res.ok, text: res.message });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusNotice(null);
    try {
      await saveWeighingSettings(form);
      setStatusNotice({ ok: true, text: 'Pengaturan timbangan RS-232 dan printer berhasil disimpan ke database.' });
    } catch (err) {
      setStatusNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan timbangan.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Pengaturan Timbangan (Serial RS-232)
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Konfigurasi port COM, parameter komunikasi serial, parser merek indikator, serta Local Serial
          Bridge untuk komputer Windows
        </p>
      </div>

      {/* Live Weight Telemetry */}
      <LiveWeightPanel compact />

      {statusNotice && (
        <div
          className={`p-3.5 rounded-lg border text-xs font-medium ${
            statusNotice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {statusNotice.text}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Serial Port & Parser Configuration Form */}
        <form onSubmit={handleSave} className="xl:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900 border-b border-slate-200 pb-3">
              Parameter Port Serial RS-232
            </h2>

            {/* Connection Mode */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Metode Komunikasi Perangkat Timbangan
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'WEB_SERIAL',
                      title: 'Web Serial API',
                      desc: webSerialSupported ? 'Didukung browser ini' : 'Tidak didukung browser ini',
                    },
                    {
                      id: 'LOCAL_BRIDGE',
                      title: 'Local Serial Bridge',
                      desc: 'Node.js COM Port Windows',
                    },
                    {
                      id: 'SIMULATION',
                      title: 'Mode Simulasi',
                      desc: 'Pengujian tanpa hardware',
                    },
                  ] as { id: WeightSource; title: string; desc: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, connectionMode: m.id }))}
                    className={`p-3 text-left rounded-lg border transition-colors ${
                      form.connectionMode === m.id
                        ? 'bg-[#0F2A4A] text-white border-[#0F2A4A]'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold">{m.title}</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        form.connectionMode === m.id ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {m.desc}
                    </div>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                Catatan teknis: Browser hanya dapat mengakses COM port langsung via{' '}
                <strong>Web Serial API</strong> (Chrome/Edge Desktop dengan izin eksplisit). Jika tidak
                tersedia, gunakan <strong>Local Serial Bridge</strong> berbasis Node.js SerialPort pada
                PC Windows yang terhubung ke indikator RS-232.
              </p>
            </div>

            {form.connectionMode === 'LOCAL_BRIDGE' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alamat WebSocket Local Serial Bridge
                  </label>
                  <input
                    type="text"
                    value={form.bridgeUrl}
                    onChange={(e) => setForm((p) => ({ ...p, bridgeUrl: e.target.value }))}
                    placeholder="ws://127.0.0.1:8765"
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => requestBridgePortList(form.bridgeUrl)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Deteksi COM Port
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Port Name</label>
                <select
                  value={form.portName}
                  onChange={(e) => setForm((p) => ({ ...p, portName: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white"
                >
                  {bridgePorts.map((bp) => (
                    <option key={bp.path} value={bp.path}>
                      {bp.path} ({bp.friendlyName})
                    </option>
                  ))}
                  {COM_PORTS.map((port) => (
                    <option key={port} value={port}>
                      {port}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Baud Rate</label>
                <select
                  value={form.baudRate}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, baudRate: Number(e.target.value) as WeighingSettings['baudRate'] }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white"
                >
                  {BAUD_RATES.map((br) => (
                    <option key={br} value={br}>
                      {br} bps
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Data Bits</label>
                <select
                  value={form.dataBits}
                  onChange={(e) => setForm((p) => ({ ...p, dataBits: Number(e.target.value) as 7 | 8 }))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white"
                >
                  <option value={8}>8</option>
                  <option value={7}>7</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Parity</label>
                <select
                  value={form.parity}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, parity: e.target.value as 'none' | 'even' | 'odd' }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="none">None</option>
                  <option value="even">Even</option>
                  <option value="odd">Odd</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Stop Bits</label>
                <select
                  value={form.stopBits}
                  onChange={(e) => setForm((p) => ({ ...p, stopBits: Number(e.target.value) as 1 | 2 }))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white"
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Flow Control</label>
                <select
                  value={form.flowControl}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      flowControl: e.target.value as 'none' | 'hardware' | 'xonxoff',
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="none">None</option>
                  <option value="hardware">RTS/CTS</option>
                  <option value="xonxoff">XON/XOFF</option>
                </select>
              </div>
            </div>

            {/* Action Buttons: CONNECT, DISCONNECT, TEST CONNECTION, SIMPAN */}
            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-200">
              {form.connectionMode === 'SIMULATION' ? (
                simulationActive ? (
                  <button
                    type="button"
                    onClick={stopSimulation}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
                  >
                    <FlaskConical className="w-4 h-4" />
                    HENTIKAN SIMULASI
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startSimulation(15500)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
                  >
                    <FlaskConical className="w-4 h-4" />
                    MULAI MODE SIMULASI
                  </button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => connectHardware(form)}
                    disabled={hardwareStatus === 'CONNECTED' || hardwareStatus === 'CONNECTING'}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-45"
                  >
                    <Plug className="w-4 h-4" />
                    CONNECT
                  </button>
                  <button
                    type="button"
                    onClick={disconnectHardware}
                    disabled={hardwareStatus !== 'CONNECTED'}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-45"
                  >
                    <Unplug className="w-4 h-4" />
                    DISCONNECT
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleTest}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0F2A4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <Wrench className="w-4 h-4" />
                TEST CONNECTION
              </button>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg ml-auto disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'SIMPAN PENGATURAN'}
              </button>
            </div>
          </div>

          {/* Configurable Serial Parser & Printer Paper Default */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900 border-b border-slate-200 pb-3">
              Parser Data Indikator &amp; Pengaturan Printer
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Preset Merek Indikator
                </label>
                <select
                  value={form.parserPreset}
                  onChange={(e) => handlePresetChange(e.target.value as ParserPreset)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(PARSER_PRESET_INFO) as ParserPreset[]).map((key) => (
                    <option key={key} value={key}>
                      {PARSER_PRESET_INFO[key].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ukuran Kertas Default Tiket
                </label>
                <select
                  value={form.defaultPaperSize}
                  onChange={(e) => setForm((p) => ({ ...p, defaultPaperSize: e.target.value as PaperSize }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="A4">A4 Standar</option>
                  <option value="A5">A5 Landscape</option>
                  <option value="THERMAL_80">Thermal 80 mm</option>
                  <option value="THERMAL_58">Thermal 58 mm</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Regex Ekstraksi Berat (Grup Numerik)
                </label>
                <input
                  type="text"
                  value={form.parserRegex}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, parserPreset: 'CUSTOM', parserRegex: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Token Stabil (STABLE)
                </label>
                <input
                  type="text"
                  value={form.stableToken}
                  onChange={(e) => setForm((p) => ({ ...p, stableToken: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Token Tidak Stabil (UNSTABLE)
                </label>
                <input
                  type="text"
                  value={form.unstableToken}
                  onChange={(e) => setForm((p) => ({ ...p, unstableToken: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Batas Minimum Berat Valid (KG)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  value={form.minValidWeightKg}
                  onChange={(e) => setForm((p) => ({ ...p, minValidWeightKg: Number(e.target.value) || 100 }))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kapasitas Maksimal Jembatan Timbang (KG)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={200000}
                  value={form.maxValidWeightKg}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, maxValidWeightKg: Number(e.target.value) || 120000 }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        </form>

        {/* Right: Live Serial Diagnostics & Local Bridge Guide */}
        <div className="xl:col-span-5 space-y-6">
          {/* Live Port Diagnostics */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 border-b border-slate-200 pb-3">
              Monitor Pembacaan Serial
            </h2>
            <div className="space-y-2.5 text-xs">
              <DiagRow label="Status Port Fisik" value={hardwareStatus} highlight={hardwareStatus === 'CONNECTED'} />
              <DiagRow label="Nama Port" value={form.portName} mono />
              <DiagRow label="Baud Rate" value={`${form.baudRate} bps`} mono />
              <DiagRow label="Data Mentah (Raw)" value={reading.rawFrame || '-'} mono />
              <DiagRow
                label="Berat Hasil Parsing"
                value={reading.weightKg !== null ? formatKg(reading.weightKg) : '-'}
                mono
              />
              <DiagRow
                label="Status Stabil"
                value={reading.isValid && reading.isStable ? 'STABLE' : 'UNSTABLE'}
                highlight={reading.isValid && reading.isStable}
              />
              <DiagRow
                label="Waktu Pembacaan Terakhir"
                value={reading.lastReadAt ? formatJakartaTime(reading.lastReadAt) : '-'}
                mono
              />
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              {hardwareMessage}
            </div>
          </div>

          {/* Interactive Parser Tester */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Uji Coba Parser Frame RS-232</h2>
            <input
              type="text"
              value={testRawSample}
              onChange={(e) => setTestRawSample(e.target.value)}
              placeholder="Tempel contoh output serial indikator..."
              className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
            />
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Validitas</span>
                <span className={parsedTest.valid ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                  {parsedTest.valid ? 'VALID' : 'DITOLAK'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Berat Parsed</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {parsedTest.weightKg !== null ? formatKg(parsedTest.weightKg) : '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status Stabilitas</span>
                <span className={parsedTest.isStable ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                  {parsedTest.isStable ? 'STABLE (Boleh Simpan)' : 'UNSTABLE (Diblokir)'}
                </span>
              </div>
              {parsedTest.error && <div className="text-red-700 pt-1">{parsedTest.error}</div>}
            </div>
          </div>

          {/* Windows Local Serial Bridge Instructions */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Terminal className="w-4 h-4 text-[#0F2A4A]" />
              Panduan Local Serial Bridge (PC Windows)
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Folder <code className="font-mono-tabular bg-slate-100 px-1.5 py-0.5 rounded">local-serial-bridge</code>{' '}
              telah disiapkan dalam proyek ini untuk membaca port COM fisik Windows secara lokal melalui
              Node.js SerialPort:
            </p>
            <pre className="p-3 rounded-lg bg-[#0B1F3A] text-emerald-300 font-mono-tabular text-[11px] overflow-x-auto leading-relaxed">
{`cd local-serial-bridge
npm install
npm start
# Aktif di ws://127.0.0.1:8765`}
            </pre>
            <div className="flex items-start gap-2 text-[11px] text-slate-500">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Cukup jalankan Local Serial Bridge di 1 komputer utama yang terhubung kabel RS-232 ke
                indikator timbangan. Komputer kantor/supervisor lain langsung tersinkronisasi melalui
                database pusat real-time.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DiagRow({
  label,
  value,
  mono = false,
  highlight = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100">
      <span className="text-slate-500">{label}</span>
      <span
        className={`text-right font-semibold ${
          highlight ? 'text-emerald-700' : 'text-slate-900'
        } ${mono ? 'font-mono-tabular' : ''}`}
      >
        {value}
      </span>
    </div>
  );
}
