const mqtt = require('mqtt');

const client = mqtt.connect('mqtt://localhost:1883', {
  will: {
    topic: 'purifier/ap01/availability',
    payload: 'offline',
    qos: 1,
    retain: true,
  },
});

let state = {
  mode: 'AUTO',
  kipas: false,
  uv: false,
  penutup_tertutup: true,
  error: 'OK',
};
let ambangDebu = 50;

function publishStatus() {
  client.publish('purifier/ap01/status', JSON.stringify(state), { qos: 1, retain: true });
}

client.on('connect', () => {
  console.log('[Simulator ESP32] Terhubung ke broker!');
  client.publish('purifier/ap01/availability', 'online', { qos: 1, retain: true });
  client.subscribe('purifier/ap01/cmd/#', { qos: 1 });
  publishStatus();

  // Kirim data sensor tiap 5 detik (Bagian 4.1)
  setInterval(() => {
    const debu = Number((25 + Math.random() * 45).toFixed(1));
    if (state.mode === 'AUTO') {
      state.kipas = debu > ambangDebu;
      publishStatus();
    }

    const telemetry = {
      debu_ugm3: debu,
      mq7_adc: Math.round(1150 + Math.random() * 80),
      mq135_adc: Math.round(1600 + Math.random() * 100),
      suhu_c: Number((28.8 + Math.random() * 1.5).toFixed(1)),
      rh_persen: Number((62 + Math.random() * 5).toFixed(1)),
    };

    client.publish('purifier/ap01/telemetry', JSON.stringify(telemetry), { qos: 0 });
    console.log('[ESP32 -> Broker] Telemetry terkirim:', telemetry);
  }, 5000);
});

// Terima perintah dari Web melalui Backend
client.on('message', (topic, message) => {
  const val = message.toString();
  console.log(`[Broker -> ESP32] Perintah diterima: ${topic} = ${val}`);

  if (topic === 'purifier/ap01/cmd/mode') {
    state.mode = val;
  } else if (topic === 'purifier/ap01/cmd/kipas' && state.mode === 'MANUAL') {
    state.kipas = val === 'ON';
  } else if (topic === 'purifier/ap01/cmd/uv') {
    state.uv = val === 'ON' && state.penutup_tertutup;
  } else if (topic === 'purifier/ap01/cmd/ambang_debu') {
    ambangDebu = Number(val);
  }
  publishStatus();
});