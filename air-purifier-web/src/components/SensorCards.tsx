'use client';

import {
  Activity,
  CloudFog,
  Droplets,
  Flame,
  Lock,
  LockOpen,
  ShieldAlert,
  Thermometer,
} from 'lucide-react';
import { StatusResponse } from '@/types/purifier';

interface SensorCardsProps {
  data: StatusResponse;
}

export default function SensorCards({ data }: SensorCardsProps) {
  const { telemetri, status, prediksi, diperbarui } = data;
  const coPpm = telemetri.mq7_ppm ?? telemetri.co_ppm_est ?? null;
  const gasPpm = telemetri.mq135_ppm ?? telemetri.gas_ppm_est ?? null;

  const badgeStyles: Record<string, string> = {
    Aman: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Normal: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Waspada: 'bg-amber-50 text-amber-700 border-amber-200',
    Sedang: 'bg-amber-50 text-amber-700 border-amber-200',
    Bahaya: 'bg-red-50 text-danger-color border-red-200',
    Buruk: 'bg-red-50 text-danger-color border-red-200',
  };

  const currentBadgeClass =
    badgeStyles[prediksi.kelas] || 'bg-emerald-50 text-emerald-700 border-emerald-200';

  return (
    <div className="space-y-4">
      {/* Banner Error Perangkat jika bukan OK */}
      {status.error !== 'OK' && (
        <div className="bg-red-50 border-l-4 border-danger-color p-4 rounded-r-lg flex items-center gap-3 text-danger-color">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <div className="text-sm">
            <span className="font-bold">Peringatan Sensor / Hardware:</span> Kode error{' '}
            <code className="font-mono font-semibold bg-red-100 px-1.5 py-0.5 rounded">
              {status.error}
            </code>
          </div>
        </div>
      )}

      {/* Baris Utama: Klasifikasi ML & Status Penutup UV */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Klasifikasi Kualitas Udara (K-Means ML)
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <span
                className={`px-3.5 py-1 rounded-full text-sm font-bold border ${currentBadgeClass}`}
              >
                {prediksi.kelas}
              </span>
              {prediksi.kondisi && (
                <span className="text-xs font-semibold text-main-color">
                  {prediksi.kondisi}
                  {typeof prediksi.kluster === 'number' ? ` (Kluster ${prediksi.kluster})` : ''}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Update: {new Date(diperbarui).toLocaleTimeString('id-ID')}
            </p>
          </div>
          <div className="p-3 bg-main-color-light rounded-full text-main-color">
            <Activity className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Keamanan Ruang UV-C (Reed Switch)
            </p>
            <p className="mt-2 text-base font-bold text-slate-900">
              {status.penutup_tertutup
                ? 'Penutup Tertutup Rapat (Aman)'
                : 'Penutup Terbuka — UV Terkunci Mati'}
            </p>
          </div>
          <div
            className={`p-3 rounded-full ${
              status.penutup_tertutup
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-red-50 text-danger-color'
            }`}
          >
            {status.penutup_tertutup ? (
              <Lock className="w-6 h-6" />
            ) : (
              <LockOpen className="w-6 h-6" />
            )}
          </div>
        </div>
      </div>

      {/* Grid Kartu Sensor */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Kadar Debu */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-sm font-medium">Kadar Debu</span>
            <CloudFog className="w-5 h-5 text-main-color" />
          </div>
          <div className="text-2xl font-bold text-main-color">
            {telemetri.debu_ugm3}{' '}
            <span className="text-sm font-normal text-slate-500">µg/m³</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">Sensor GP2Y1010AU0F</p>
        </div>

        {/* Suhu & Kelembapan */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-sm font-medium">Suhu &amp; Kelembapan</span>
            <div className="flex gap-1 text-main-color">
              <Thermometer className="w-5 h-5" />
              <Droplets className="w-5 h-5 text-sky-500" />
            </div>
          </div>
          <div className="text-2xl font-bold text-main-color">
            {telemetri.suhu_c}°C{' '}
            <span className="text-base font-medium text-slate-500">
              / {telemetri.rh_persen}%
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">Sensor DHT22</p>
        </div>

        {/* Gas Karbon Monoksida (MQ-7) */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-sm font-medium">Gas CO (MQ-7)</span>
            <Flame className="w-5 h-5 text-orange-500" />
          </div>
          <div className="text-2xl font-bold text-main-color">
            {coPpm !== null ? (
              <>
                {coPpm}{' '}
                <span className="text-sm font-normal text-slate-500">ppm</span>
              </>
            ) : (
              <>
                {telemetri.mq7_adc}{' '}
                <span className="text-sm font-normal text-slate-500">ADC</span>
              </>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {coPpm !== null
              ? `Kalibrasi R0 Aktif • ADC mentah: ${telemetri.mq7_adc}`
              : 'Menunggu kalibrasi R0 backend'}
          </p>
        </div>

        {/* Kualitas Gas / VOC (MQ-135) */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-sm font-medium">Indeks Gas (MQ-135)</span>
            <Activity className="w-5 h-5 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-main-color">
            {gasPpm !== null ? (
              <>
                {gasPpm}{' '}
                <span className="text-sm font-normal text-slate-500">ppm</span>
              </>
            ) : (
              <>
                {telemetri.mq135_adc}{' '}
                <span className="text-sm font-normal text-slate-500">ADC</span>
              </>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {gasPpm !== null
              ? `Kalibrasi R0 Aktif • ADC mentah: ${telemetri.mq135_adc}`
              : 'Menunggu kalibrasi R0 backend'}
          </p>
        </div>
      </div>
    </div>
  );
}