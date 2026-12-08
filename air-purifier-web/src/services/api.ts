import {
  CommandPayload,
  EventLogItem,
  Role,
  StatusResponse,
  TelemetryHistoryPoint,
} from '@/types/purifier';

// Ubah menjadi false jika Backend REST API sudah berjalan
const USE_MOCK = false;
const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'
).replace(/\/+$/, '');

// Data simulasi awal sesuai contoh payload di Rancangan Final
let mockState: StatusResponse = {
  online: true,
  telemetri: {
    debu_ugm3: 42.5,
    mq7_adc: 1180,
    mq135_adc: 1635,
    suhu_c: 29.5,
    rh_persen: 65.0,
    co_ppm_est: null,
    gas_ppm_est: null,
    mq7_ppm: null,
    mq135_ppm: null,
  },
  status: {
    mode: 'AUTO',
    kipas: true,
    uv: false,
    penutup_tertutup: true,
    error: 'OK',
  },
  prediksi: {
    kelas: 'Sedang',
  },
  diperbarui: new Date().toISOString(),
};

let mockAmbangDebu = 50;

const mockEvents: EventLogItem[] = [
  {
    id: '1',
    waktu: '10:15:30',
    jenis: 'PERINTAH',
    detail: 'Ubah mode ke AUTO',
    pengguna: 'admin',
  },
  {
    id: '2',
    waktu: '10:12:05',
    jenis: 'STATUS',
    detail: 'Kipas otomatis menyala (debu > ambang)',
    pengguna: 'sistem',
  },
  {
    id: '3',
    waktu: '10:05:00',
    jenis: 'KONEKSI',
    detail: 'Perangkat ap01 terhubung (online)',
    pengguna: 'sistem',
  },
];

export async function loginUser(
  username: string,
  password: string
): Promise<{ token: string; role: Role }> {
  if (USE_MOCK) {
    if (!username || !password) throw new Error('Username dan password wajib diisi');
    // Simulasi peran: akun 'operator' atau 'admin' mendapat akses penuh, lainnya hanya viewer
    const role: Role =
      username.toLowerCase() === 'admin' || username.toLowerCase() === 'operator'
        ? 'operator'
        : 'viewer';
    return { token: 'mock-jwt-token-kelompok1', role };
  }

  const res = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error('Username atau password salah');
  return res.json();
}

export async function fetchStatus(token: string): Promise<StatusResponse> {
  if (USE_MOCK) {
    // Simulasi perubahan nilai sensor setiap polling 5 detik
    const deltaDebu = (Math.random() - 0.48) * 5;
    const newDebu = Math.max(8, Number((mockState.telemetri.debu_ugm3 + deltaDebu).toFixed(1)));
    const newSuhu = Number((29 + Math.random() * 1.2).toFixed(1));
    const newRh = Number((63 + Math.random() * 4).toFixed(1));

    // Aturan mode AUTO: kipas otomatis menyala jika debu > ambang
    const kipasStatus =
      mockState.status.mode === 'AUTO' ? newDebu > mockAmbangDebu : mockState.status.kipas;

    mockState = {
      ...mockState,
      telemetri: {
        ...mockState.telemetri,
        debu_ugm3: newDebu,
        suhu_c: newSuhu,
        rh_persen: newRh,
        mq7_adc: Math.round(1150 + Math.random() * 60),
        mq135_adc: Math.round(1600 + Math.random() * 80),
      },
      status: {
        ...mockState.status,
        kipas: kipasStatus,
      },
      prediksi: {
        kelas: newDebu > 60 ? 'Buruk' : newDebu > 35 ? 'Sedang' : 'Normal',
      },
      diperbarui: new Date().toISOString(),
    };
    return mockState;
  }

  const res = await fetch(`${API_BASE_URL}/status`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Gagal mengambil status perangkat (${res.status})`);
  return res.json();
}

export async function sendCommand(
  token: string,
  payload: CommandPayload,
  username = 'operator'
): Promise<void> {
  if (USE_MOCK) {
    if (payload.target === 'uv' && !mockState.online) {
      throw new Error('Perangkat offline (409)');
    }
    if (payload.target === 'mode') {
      mockState.status.mode = payload.nilai as 'AUTO' | 'MANUAL';
    } else if (payload.target === 'kipas' && mockState.status.mode === 'MANUAL') {
      mockState.status.kipas = payload.nilai === 'ON';
    } else if (payload.target === 'uv') {
      // Pengaman UV: hanya nyala jika penutup tertutup
      if (payload.nilai === 'ON' && !mockState.status.penutup_tertutup) {
        throw new Error('Penutup ruang UV terbuka! UV tidak dapat dinyalakan.');
      }
      mockState.status.uv = payload.nilai === 'ON';
    } else if (payload.target === 'ambang_debu') {
      mockAmbangDebu = Number(payload.nilai);
    }

    mockEvents.unshift({
      id: String(Date.now()),
      waktu: new Date().toLocaleTimeString('id-ID'),
      jenis: 'PERINTAH',
      detail: `Target ${payload.target} → ${payload.nilai}`,
      pengguna: username,
    });
    return;
  }

  const res = await fetch(`${API_BASE_URL}/perintah`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Perintah ditolak server (${res.status})`);
}

export async function fetchHistoryData(token: string): Promise<{
  telemetri: TelemetryHistoryPoint[];
  kejadian: EventLogItem[];
}> {
  if (USE_MOCK) {
    const now = Date.now();
    const telemetri: TelemetryHistoryPoint[] = Array.from({ length: 12 }, (_, i) => {
      const time = new Date(now - (11 - i) * 5 * 60 * 1000);
      return {
        waktu: time.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        debu_ugm3: Number((30 + Math.sin(i) * 18 + Math.random() * 5).toFixed(1)),
        suhu_c: Number((28.5 + (i % 3) * 0.4).toFixed(1)),
        rh_persen: Number((62 + (i % 4) * 1.5).toFixed(1)),
      };
    });
    return { telemetri, kejadian: mockEvents };
  }

  const [resTel, resKej] = await Promise.all([
    fetch(`${API_BASE_URL}/riwayat/telemetri`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
    fetch(`${API_BASE_URL}/riwayat/kejadian`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  ]);
  if (!resTel.ok || !resKej.ok) throw new Error('Gagal mengambil riwayat');
  return {
    telemetri: await resTel.json(),
    kejadian: await resKej.json(),
  };
}