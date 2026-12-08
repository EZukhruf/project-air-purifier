require('dotenv').config();
const { sendLiveToBackup } = require('./src/services/backupService');
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mqtt = require('mqtt');
const { InfluxDB, Point } = require('@influxdata/influxdb-client');
const { predictAirQuality } = require('./mlClassifier');
const { getUserByUsername, readUsers, upsertUser } = require('./userStore');

const app = express();

// ==========================================
// 1. KONFIGURASI CORS & EXPRESS
// ==========================================
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Izinkan request tanpa Origin (healthcheck, curl, server-to-server)
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} tidak diizinkan oleh CORS`));
    },
  })
);
app.use(express.json());

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error('[Backend] JWT_SECRET wajib diisi dan minimal 16 karakter');
  process.exit(1);
}

// Bootstrap admin awal saat users.json kosong (fresh deploy VPS)
function bootstrapAdmin() {
  if (readUsers().length > 0) return;
  const username = (process.env.SEED_ADMIN_USERNAME || '').trim();
  const password = (process.env.SEED_ADMIN_PASSWORD || '').trim();
  if (!username || !password) {
    console.warn('[Auth] users.json kosong. Set SEED_ADMIN_* pada file .env.');
    return;
  }
  upsertUser({ username, password, role: (process.env.SEED_ADMIN_ROLE || 'admin').trim() });
  console.log(`[Auth] Akun awal dibuat: ${username}`);
}
bootstrapAdmin();

// ==========================================
// 2. STATE UTAMA DI MEMORI RAM
// ==========================================
let latestState = {
  online: false,
  telemetri: {
    debu_ugm3: 0,
    mq7_adc: 0,
    mq135_adc: 0,
    suhu_c: 0,
    rh_persen: 0,
    co_ppm_est: null,
    gas_ppm_est: null,
  },
  status: {
    mode: 'AUTO',
    kipas: false,
    uv: false,
    penutup_tertutup: true,
    error: 'OK',
  },
  prediksi: {
    kelas: 'Aman',
    kondisi: 'Menunggu data sensor',
    kluster: 2,
    statusCode: 0,
  },
  diperbarui: new Date().toISOString(),
};

// Log kejadian sementara di memori
const recentEvents = [];

function addEventLog(jenis, detail, pengguna = 'sistem') {
  recentEvents.unshift({
    id: String(Date.now() + Math.random()),
    waktu: new Date().toLocaleTimeString('id-ID'),
    jenis,
    detail,
    pengguna,
  });
  if (recentEvents.length > 50) recentEvents.pop();

  if (writeApi) {
    const p = new Point('kejadian')
      .tag('perangkat', 'ap01')
      .stringField('jenis', jenis)
      .stringField('detail', detail)
      .stringField('pengguna', pengguna);
    writeApi.writePoint(p);
  }
}

// ==========================================
// 3. KALKULASI KONVERSI ADC KE PPM (DENGAN FALLBACK)
// ==========================================
function hitungPpmEst(adc, r0, rl = 10, a = 100, b = -1.5) {
  const r0Num = Number(r0);
  const adcNum = Number(adc);
  const rlNum = Number(rl) || 10;
  const aNum = Number(a);
  const bNum = Number(b);

  if (!r0Num || r0Num <= 0 || !adcNum || adcNum <= 0 || isNaN(aNum) || isNaN(bNum)) {
    return null;
  }

  const divider = Number(process.env.MQ_DIVIDER_FACTOR || 1.667);
  const vPin = (adcNum / 4095) * 3.3;
  const vOut = vPin * divider;

  if (vOut <= 0 || vOut >= 5) return null;

  // Hitung Resistansi Sensor (Rs) dalam kOhm
  const rs = rlNum * ((5 - vOut) / vOut);
  const ratio = rs / r0Num;

  // Rumus Logaritmik Datasheet: PPM = a * (Rs/R0)^b
  const ppm = aNum * Math.pow(ratio, bNum);
  
  if (isNaN(ppm) || !isFinite(ppm)) return null;
  return Number(ppm.toFixed(2));
}

// ==========================================
// 4. KONEKSI INFLUXDB 2.x
// ==========================================
let writeApi = null;
let queryApi = null;
try {
  const influx = new InfluxDB({
    url: process.env.INFLUX_URL,
    token: process.env.INFLUX_TOKEN,
  });
  writeApi = influx.getWriteApi(process.env.INFLUX_ORG, process.env.INFLUX_BUCKET);
  queryApi = influx.getQueryApi(process.env.INFLUX_ORG);
  console.log('[InfluxDB] Klien berhasil terhubung.');
} catch (err) {
  console.warn('[InfluxDB] Belum terhubung:', err.message);
}

// ==========================================
// 5. KONEKSI & CLIENT MQTT (MOSQUITTO)
// ==========================================
const mqttClient = mqtt.connect(process.env.MQTT_URL, {
  username: process.env.MQTT_USER,
  password: process.env.MQTT_PASS,
  reconnectPeriod: 5000,
});

mqttClient.on('connect', () => {
  console.log('[MQTT] Terhubung ke broker Mosquitto');
  mqttClient.subscribe('purifier/sti-kel1-ap01/#', { qos: 1 });
});

mqttClient.on('error', (err) => {
  console.warn('[MQTT] Menunggu broker:', err.message);
});

mqttClient.on('message', (topic, message) => {
  const text = message.toString();
  latestState.diperbarui = new Date().toISOString();

  try {
    if (topic === 'purifier/sti-kel1-ap01/telemetry') {
      const data = JSON.parse(text);

      // Hitung Estimasi PPM dengan Nilai Default Fallback (Datasheet Standard)
      const coPpm = hitungPpmEst(
        data.mq7_adc,
        process.env.MQ7_R0,
        process.env.MQ7_RL_KOHM || 10,
        process.env.MQ7_A || 99.042,
        process.env.MQ7_B || -1.518
      );
      const gasPpm = hitungPpmEst(
        data.mq135_adc,
        process.env.MQ135_R0,
        process.env.MQ135_RL_KOHM || 10,
        process.env.MQ135_A || 116.602,
        process.env.MQ135_B || -2.769
      );

      latestState.telemetri = {
        ...data,
        co_ppm_est: coPpm,
        gas_ppm_est: gasPpm,
      };

      // --- INTEGRASI MACHINE LEARNING (K-MEANS) ---
      const estimasiAdcDebu =
        data.adc_debu ??
        data.debu_adc ??
        Math.max(0, (((Number(data.debu_ugm3) || 0) / 1000 + 0.1) / 0.17) * (4095 / 3.3));

      const hasilMl = predictAirQuality({
        adc_debu: estimasiAdcDebu,
        adc_mq135: data.mq135_adc,
        adc_mq7: data.mq7_adc,
        temp: data.suhu_c,
        hum: data.rh_persen,
      });

      latestState.prediksi = {
        kelas: hasilMl.statusText,
        kondisi: hasilMl.condition,
        kluster: hasilMl.clusterId,
        statusCode: hasilMl.statusCode,
      };

      // Kontrol Otomatis jika Mode AUTO
      if (latestState.status.mode === 'AUTO') {
        const targetKipas = hasilMl.recommendedAction.fan ? 'ON' : 'OFF';

        if (Boolean(latestState.status.kipas) !== hasilMl.recommendedAction.fan) {
          mqttClient.publish('purifier/sti-kel1-ap01/cmd/kipas', targetKipas, { qos: 1, retain: true });
        }
        
        // Interlock UV: Harus direkomendasikan ML DAN penutup fisik tertutup rapat
        if (Boolean(latestState.status.uv) !== hasilMl.recommendedAction.uv) {
          const amanNyalakanUv = hasilMl.recommendedAction.uv && latestState.status.penutup_tertutup;
          mqttClient.publish('purifier/sti-kel1-ap01/cmd/uv', amanNyalakanUv ? 'ON' : 'OFF', { qos: 1, retain: false });
        }
      }

      // Tulis ke InfluxDB Time-Series
      if (writeApi) {
        const p = new Point('telemetri')
          .tag('perangkat', 'ap01')
          .floatField('debu_ugm3', Number(data.debu_ugm3))
          .intField('mq7_adc', Number(data.mq7_adc))
          .intField('mq135_adc', Number(data.mq135_adc))
          .floatField('suhu_c', Number(data.suhu_c))
          .floatField('rh_persen', Number(data.rh_persen));
        
        if (coPpm !== null) p.floatField('co_ppm_est', coPpm);
        if (gasPpm !== null) p.floatField('gas_ppm_est', gasPpm);

        writeApi.writePoint(p);

        const pPred = new Point('prediksi')
          .tag('perangkat', 'ap01')
          .stringField('kelas', hasilMl.statusText)
          .stringField('kondisi', hasilMl.condition)
          .intField('kluster', hasilMl.clusterId);
        writeApi.writePoint(pPred);
      }

      // --- INTEGRASI BACKUP STREAM KE MONGODB (NON-BLOCKING) ---
      sendLiveToBackup({
        device_id: 'sti-kel1-ap01',
        timestamp: new Date().toISOString(),
        telemetry: latestState.telemetri,
        analytics: latestState.prediksi,
        status: latestState.status,
      });

    } else if (topic === 'purifier/sti-kel1-ap01/status') {
      const st = JSON.parse(text);
      latestState.status = st;