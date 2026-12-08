'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Wind, Lock, User, Eye, EyeOff } from 'lucide-react';
import { loginUser } from '@/services/api';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await loginUser(username, password);
      localStorage.setItem('purifier_token', res.token);
      localStorage.setItem('purifier_role', res.role);
      localStorage.setItem('purifier_user', username);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        {/* Header Deep Navy */}
        <div className="bg-main-color p-6 text-center text-white">
          <div className="w-12 h-12 bg-main-color-elevated rounded-xl flex items-center justify-center mx-auto mb-3 border border-white/10">
            <Wind className="w-7 h-7 text-main-color-soft" />
          </div>
          <h1 className="text-xl font-bold tracking-wide">Smart Air Purifier</h1>
          <p className="text-xs text-main-color-soft mt-1">
            Sistem Monitoring & Kendali Kualitas Udara — Kelompok 1
          </p>
        </div>

        {/* Form Login */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-danger-color font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-main-color mb-1.5">
              Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                required
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg text-main-color focus:outline-none focus:border-accent-blue"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-main-color mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-10 py-2 text-sm border border-slate-300 rounded-lg text-main-color focus:outline-none focus:border-accent-blue"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-main-color transition cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-accent-blue hover:bg-accent-blue-hover text-white text-sm font-bold rounded-lg transition cursor-pointer disabled:opacity-50 shadow-sm"
          >
            {loading ? 'Memproses...' : 'Masuk ke Dashboard'}
          </button>

          <p className="text-[11px] text-center text-slate-400 pt-2">
            Akun akses: <strong>admin@gmail.com</strong> (Admin), <strong>admin</strong> (Operator),
            atau <strong>dosen</strong> (Viewer).
          </p>
        </form>
      </div>
    </div>
  );
}