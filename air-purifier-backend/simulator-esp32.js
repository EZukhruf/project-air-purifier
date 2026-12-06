require('dotenv').config();
const mqtt = require('mqtt');

const MQTT_URL = process.env.MQTT_URL || 'mqtt://localhost:1883';
const MQTT_USER = (process.env.MQTT_USER || '').trim();
const MQTT_PASS = (process.env.MQTT_PASS || '').trim();
const TOPIC_ROOT = (process.env.MQTT_TOPIC_ROOT || '').trim().replace(/^\/+|\/+$/g, '');

if (!TOPIC_ROOT) {
  console.error('[Simulator ESP32] MQTT_TOPIC_ROOT wajib diisi di .env');
  process.exit(1);
}

const TOPIC_TELEMETRY = `${TOPIC_ROOT}/telemetry`;
const TOPIC_STATUS = `${TOPIC_ROOT}/status`;
const TOPIC_AVAILABILITY = `${TOPIC_ROOT}/availability`;
const TOPIC_CMD_ALL = `${TOPIC_ROOT}/cmd/+`;
const topicCmd = (target) => `${TOPIC_ROOT}/cmd/${target}`;

const options = {
  will: {
    topic: TOPIC_AVAILABILITY,
    payload: 'offline',
    qos: 1,
    retain: true,
  },
};

if (MQTT_USER && MQTT_PASS) {
  options.username = MQTT_USER;
  options.password = MQTT_PASS;
}

const client = mqtt.connect(MQTT_URL, options);

let state = {
  mode: 'AUTO',
  kipas: false,
  uv: false,
  penutup_tertutup: true,
  error: 'OK',
};
let ambangDebu = 50;

// Backend ML otoritatif di mode AUTO; ambang lokal hanya fallback bila backend senyap
const BACKEND_CMD_TIMEOUT = 30000; // 30 detik
let lastBackendCmdMs = 0;
let backendPernahKontrolKipas = false;

function toAdcDebu(debuUgm3) {
  const voltage = debuUgm3 / 170 + 0.6;
  const adc = Math.round((voltage / 3.3) * 4095);
  return Math.max(0, Math.min(4095, adc));
}

function publishStatus() {
  client.publish(TOPIC_STATUS, JSON.stringify(state), { qos: 1, retain: true });
}

client.on('connect', () => {
  console.log('[Simulator ESP32] Terhubung ke broker!');
  client.publish(TOPIC_AVAILABILITY, 'online', { qos: 1, retain: true });
  client.subscribe(TOPIC_CMD_ALL, { qos: 1 });
  publishStatus();

  // Kirim data sensor tiap 5 detik (Bagian 4.1)
  setInterval(() => {
    const debu = Number((25 + Math.random() * 45).toFixed(1));
    if (state.mode === 'AUTO') {
      const backendAktif =
        backendPernahKontrolKipas &&
        Date.now() - lastBackendCmdMs < BACKEND_CMD_TIMEOUT;

      if (!backendAktif) {
        state.kipas = debu > ambangDebu;
        publishStatus();
      }
    }

    const telemetry = {
      adc_debu: toAdcDebu(debu),
      debu_ugm3: debu,
      mq7_adc: Math.round(1150 + Math.random() * 80),
      mq135_adc: Math.round(1600 + Math.random() * 100),
      suhu_c: Number((28.8 + Math.random() * 1.5).toFixed(1)),
      rh_persen: Number((62 + Math.random() * 5).toFixed(1)),
    };

    client.publish(TOPIC_TELEMETRY, JSON.stringify(telemetry), { qos: 0 });
    console.log('[ESP32 -> Broker] Telemetry terkirim:', telemetry);
  }, 5000);
});

// Terima perintah dari Web melalui Backend
client.on('message', (topic, message) => {
  const val = message.toString();
  console.log(`[Broker -> ESP32] Perintah diterima: ${topic} = ${val}`);

  if (topic === topicCmd('mode')) {
    state.mode = val;
  } else if (topic === topicCmd('kipas')) {
    // Terima baik di MANUAL maupun AUTO (dari ML Backend)
    state.kipas = val === 'ON';
    lastBackendCmdMs = Date.now();
    backendPernahKontrolKipas = true;
  } else if (topic === topicCmd('uv')) {
    state.uv = val === 'ON' && state.penutup_tertutup;
  } else if (topic === topicCmd('ambang_debu')) {
    ambangDebu = Number(val);
  }
  publishStatus();
});
