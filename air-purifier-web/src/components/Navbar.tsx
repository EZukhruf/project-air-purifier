'use client';

import { useRouter } from 'next/navigation';
import { Wind, LogOut, Wifi, WifiOff } from 'lucide-react';
import { Role } from '@/types/purifier';

interface NavbarProps {
  online?: boolean;
  role: Role | null;
  username: string;
}

export default function Navbar({ online = false, role, username }: NavbarProps) {
  const router = useRouter();

  const handleLogout = () => {
    localStorage.removeItem('purifier_token');
    localStorage.removeItem('purifier_role');
    localStorage.removeItem('purifier_user');
    router.push('/login');
  };

  return (
    <header className="bg-main-color text-white shadow-md sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        {/* Brand & Status Perangkat */}
        <div className="flex items-center gap-3">
          <div className="bg-white/15 p-2 rounded-lg">
            <Wind className="w-6 h-6 text-main-color-soft" />
          </div>
          <div>
            <h1 className="font-bold text-base sm:text-lg leading-tight">
              Smart Air Purifier
            </h1>
            <div className="flex items-center gap-2 text-xs text-blue-100">
              <span>Unit: ap01</span>
              <span>•</span>
              {online ? (
                <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                  <Wifi className="w-3.5 h-3.5" /> Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-red-300 font-medium">
                  <WifiOff className="w-3.5 h-3.5" /> Offline
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Info Pengguna & Tombol Keluar */}
        <div className="flex items-center gap-3">
          <div className="flex flex-col text-right text-xs">
            <span className="font-medium text-white">{username || 'Pengguna'}</span>
            <span className="uppercase tracking-wider text-[10px] text-main-color-soft">
              {role || 'viewer'}
            </span>
          </div>

          <button
            onClick={handleLogout}
            title="Keluar"
            className="p-2 rounded-lg bg-danger-color hover:bg-red-700 text-white transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}