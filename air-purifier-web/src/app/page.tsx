'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Activity, Clock, RefreshCw } from 'lucide-react';
import Navbar from '@/components/Navbar';
import SensorCards from '@/components/SensorCards';
import ControlPanel from '@/components/ControlPanel';
import HistoryChart from '@/components/HistoryChart';
import { fetchHistoryData, fetchStatus, sendCommand } from '@/services/api';
import {
  CommandPayload,
  EventLogItem,
  Role,
  StatusResponse,
  TelemetryHistoryPoint,
} from '@/types/purifier';

export default function DashboardPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [role, setRole] = useState<Role>('viewer');
  const [username, setUsername] = useState<string>('');
  const [data, setData] = useState<StatusResponse | null>(null);
  const [telemetriHistory, setTelemetriHistory] = useState<TelemetryHistoryPoint[]>([]);
  const [kejadianLog, setKejadianLog] = useState<EventLogItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRealtimeStatus = useCallback(async (authToken: string) => {
    try {
      const statusData = await fetchStatus(authToken);
      setData(statusData);
    } catch (err) {
      console.error(err);
      // Jika token tidak sah (401), arahkan kembali ke halaman login
      if (err instanceof Error && err.message.includes('401')) {
        localStorage.removeItem('purifier_token');
        router.push('/login');
      }
    }
  }, [router]);

  const loadHistory = useCallback(async (authToken: string) => {
    setLoadingHistory(true);
    try {
      const hist = await fetchHistoryData(authToken);
      setTelemetriHistory(hist.telemetri);
      setKejadianLog(hist.kejadian);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    const savedToken = localStorage.getItem('purifier_token');
    const savedRole = (localStorage.getItem('purifier_role') as Role) || 'viewer';
    const savedUser = localStorage.getItem('purifier_user') || 'Pengguna';

    if (!savedToken) {
      router.push('/login');
      return;
    }

    setToken(savedToken);
    setRole(savedRole);
    setUsername(savedUser);

    loadRealtimeStatus(savedToken);
    loadHistory(savedToken);

    // Polling status langsung setiap 5 detik sesuai rancangan final
    const interval = setInterval(() => {
      loadRealtimeStatus(savedToken);
    }, 5000);

    return () => clearInterval(interval);
  }, [router, loadRealtimeStatus, loadHistory]);

  const handleSendCommand = async (payload: CommandPayload) => {
    if (!token) return;
    try {
      await sendCommand(token, payload, username);
      setToast({
        type: 'ok',
        text: `Perintah diterima (202): ${payload.target} → ${payload.nilai}`,
      });
      await Promise.all([loadRealtimeStatus(token), loadHistory(token)]);
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Perintah gagal dikirim',
      });
    } finally {
      setTimeout(() => setToast(null), 4000);
    }
  };

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center text-main-color font-medium">
        Memuat data perangkat...
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-10">
      <Navbar online={data.online} role={role} username={username} />

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Notifikasi Status Perintah */}
        {toast && (
          <div
            className={`p-3.5 rounded-xl text-sm font-medium border ${
              toast.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-danger-color'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* 1. Kartu Sensor Real-time & Prediksi ML */}
        <SensorCards data={data} />

        {/* 2. Panel Kontrol Perangkat */}
        <ControlPanel data={data} role={role} onSendCommand={handleSendCommand} />

        {/* 3. Bagian Riwayat (Grafik Tren & Log Kejadian) */}
        <div className="pt-2 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-main-color">
                Riwayat Sensor & Log Kejadian
              </h2>
              <p className="text-xs text-slate-500">
                Data historis dari InfluxDB (bucket: purifier, unit: ap01)
              </p>
            </div>
            <button
              onClick={() => token && loadHistory(token)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-accent-blue hover:bg-accent-blue-hover text-white text-xs font-bold rounded-lg transition cursor-pointer shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
              <span>Muat Ulang Riwayat</span>
            </button>
          </div>

          {/* Grafik Garis Telemetri */}
          <section className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Activity className="w-5 h-5 text-accent-blue" />
              <h3 className="font-bold text-base text-main-color">
                Grafik Tren Telemetri Sensor
              </h3>
            </div>
            {loadingHistory && telemetriHistory.length === 0 ? (
              <div className="h-72 flex items-center justify-center text-sm text-slate-400">
                Memuat grafik riwayat...
              </div>
            ) : (
              <HistoryChart points={telemetriHistory} />
            )}
          </section>

          {/* Tabel Log Kejadian */}
          <section className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Clock className="w-5 h-5 text-accent-blue" />
              <h3 className="font-bold text-base text-main-color">
                Log Kejadian & Perintah Pengguna
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 bg-[#f8fafd]">
                    <th className="py-3 px-4 font-semibold">Waktu</th>
                    <th className="py-3 px-4 font-semibold">Jenis</th>
                    <th className="py-3 px-4 font-semibold">Detail Kejadian</th>
                    <th className="py-3 px-4 font-semibold">Pengguna</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kejadianLog.slice(0, 10).map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {item.waktu}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-main-color-light text-main-color">
                          {item.jenis}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-main-color font-medium">
                        {item.detail}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {item.pengguna}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}