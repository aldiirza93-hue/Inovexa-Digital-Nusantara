import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
  details?: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'Terjadi kesalahan pada aplikasi.';
    let details: string | undefined;
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.error && parsed.operationType) {
        message = `Akses database ditolak atau gagal (${parsed.operationType.toUpperCase()} pada ${parsed.path || 'koleksi'}).`;
        details = parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message, details };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-red-50 text-red-700 rounded-lg shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold text-slate-900">Terjadi Kendala Sistem</h2>
                <p className="mt-1 text-sm text-slate-600">{this.state.message}</p>
                {this.state.details && (
                  <p className="mt-2 text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-2.5 break-words">
                    {this.state.details}
                  </p>
                )}
                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Muat Ulang Aplikasi
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
