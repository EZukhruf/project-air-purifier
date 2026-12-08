'use client';

import { useState } from 'react';
import { Fan, Sliders, Sun, ShieldCheck } from 'lucide-react';
import { CommandPayload, Role, StatusResponse } from '@/types/purifier';

interface ControlPanelProps {
  data: StatusResponse;
  role: Role;
  onSendCommand: (payload: CommandPayload) => Promise<void>;
}

export default function ControlPanel({ data, role, onSendCommand }: ControlPanelProps) {
  const [loadingTarget, setLoadingTarget] = useState<string | null>(null);

  const isOperator = role === 'operator' || role === 'admin';
  const { status, online } = data;

  const canControlUv = isOperator && online && status.penutup_tertutup && status.mode === 'MANUAL';
  const canControlFan = isOperator && status.mode === 'MANUAL';

  const handleAction = async (payload: CommandPayload) => {
    setLoadingTarget(payload.target);
    try {
      await onSendCommand(payload);
    } finally {
      setLoadingTarget(null);
    }
  };

  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-bold text-main-color">Panel Kontrol Perangkat</h2>
          <p className="text-xs text-slate-500">
            {isOperator
              ? 'Anda masuk sebagai Operator — kendali penuh aktif.'
              : 'Mode Viewer (Hanya Lihat) — login sebagai operator untuk mengendalikan alat.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full bg-main-color-light text-main-color">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          Interlock Hardware Aktif
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. Mode Operasi (AUTO / MANUAL) */}
        <div className="p-4 rounded-xl border border-slate-200 bg-[#f8fafd] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-main-color">Mode Sistem</span>
            <Sliders className="w-4 h-4 text-accent-blue" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['AUTO', 'MANUAL'] as const).map((m) => (
              <button
                key={m}
                disabled={!isOperator || loadingTarget === 'mode'}
                onClick={() => handleAction({ target: 'mode', nilai: m })}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  status.mode === m
                    ? 'bg-main-color text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-main-color-light'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            AUTO: kipas &amp; UV-C dikendalikan otomatis oleh klasifikasi K-Means ML.
          </p>
        </div>

        {/* 2. Sakelar Kipas (Khusus Mode MANUAL) */}
        <div className="p-4 rounded-xl border border-slate-200 bg-[#f8fafd] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-main-color">Kipas Exhaust</span>
            <Fan
              className={`w-4 h-4 ${
                status.kipas ? 'text-accent-blue animate-spin' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="flex items-center justify-between">
            <span
              className={`text-sm font-bold ${
                status.kipas ? 'text-emerald-600' : 'text-slate-500'
              }`}
            >
              {status.kipas ? 'MENYALA (ON)' : 'MATI (OFF)'}
            </span>
            <button
              disabled={!canControlFan || loadingTarget === 'kipas'}
              onClick={() =>
                handleAction({ target: 'kipas', nilai: status.kipas ? 'OFF' : 'ON' })
              }
              className={`px-4 py-2 rounded-lg text-xs font-bold text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                status.kipas
                  ? 'bg-danger-color hover:bg-red-700'
                  : 'bg-accent-blue hover:bg-accent-blue-hover'
              }`}
            >
              {status.kipas ? 'Matikan' : 'Nyalakan'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            {status.mode === 'AUTO'
              ? 'Ubah ke MANUAL untuk kontrol kipas langsung.'
              : 'Kontrol manual kipas aktif.'}
          </p>
        </div>

        {/* 3. Sakelar Lampu UV-C */}
        <div className="p-4 rounded-xl border border-slate-200 bg-[#f8fafd] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-main-color">Lampu UV-C</span>
            <Sun
              className={`w-4 h-4 ${
                status.uv ? 'text-amber-500' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="flex items-center justify-between">
            <span
              className={`text-sm font-bold ${
                status.uv ? 'text-amber-600' : 'text-slate-500'
              }`}
            >
              {status.uv ? 'MENYALA (ON)' : 'MATI (OFF)'}
            </span>
            <button
              disabled={!canControlUv || loadingTarget === 'uv'}
              onClick={() =>
                handleAction({ target: 'uv', nilai: status.uv ? 'OFF' : 'ON' })
              }
              className={`px-4 py-2 rounded-lg text-xs font-bold text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                status.uv
                  ? 'bg-danger-color hover:bg-red-700'
                  : 'bg-accent-blue hover:bg-accent-blue-hover'
              }`}
            >
              {status.uv ? 'Matikan UV' : 'Nyalakan UV'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            {!online
              ? 'Terkunci: perangkat offline.'
              : !status.penutup_tertutup
              ? 'Terkunci: penutup ruang UV terbuka.'
              : status.mode === 'AUTO'
              ? 'Otomatis aktif saat status Bahaya (K-Means).'
              : 'Kontrol manual UV-C aktif (penutup aman).'}
          </p>
        </div>
      </div>
    </div>
  );
}