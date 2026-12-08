export type Role = 'viewer' | 'operator' | 'admin';
export type PurifierMode = 'AUTO' | 'MANUAL';
export type AirQualityClass = 'Aman' | 'Waspada' | 'Bahaya' | 'Normal' | 'Sedang' | 'Buruk';
export type DeviceError =
  | 'OK'
  | 'DHT_ERROR'
  | 'MQ7_ERROR'
  | 'MQ135_ERROR'
  | 'GP2Y_ERROR'
  | 'REED_ERROR';

export interface StatusResponse {
  online: boolean;
  telemetri: {
    debu_ugm3: number;
    mq7_adc: number;
    mq135_adc: number;
    suhu_c: number;
    rh_persen: number;
    co_ppm_est: number | null;
    gas_ppm_est: number | null;
    mq7_ppm: number | null;
    mq135_ppm: number | null;
  };
  status: {
    mode: PurifierMode;
    kipas: boolean;
    uv: boolean;
    penutup_tertutup: boolean;
    error: DeviceError;
  };
  prediksi: {
    kelas: AirQualityClass;
    kondisi?: string;
    kluster?: number;
    statusCode?: number;
  };
  diperbarui: string;
}

export interface CommandPayload {
  target: 'mode' | 'kipas' | 'uv' | 'ambang_debu';
  nilai: string | number;
}

export interface TelemetryHistoryPoint {
  waktu: string;
  debu_ugm3: number;
  suhu_c: number;
  rh_persen: number;
}

export interface EventLogItem {
  id: string;
  waktu: string;
  jenis: string;
  detail: string;
  pengguna: string;
}