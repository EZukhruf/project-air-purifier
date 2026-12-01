// air-purifier-backend/mlClassifier.js

// Urutan fitur wajib sama dengan saat training:
// [adc_debu, adc_mq135, adc_mq7, temp, hum]
const SCALER_MEAN = [
  1106.6909702748178,
  797.8569826135727,
  834.3381940549635,
  30.954346606842403,
  76.63067863151991
];

const SCALER_SCALE = [
  798.1779913319302,
  241.4049949398764,
  205.69613561500393,
  0.2479119913731754,
  5.5962837139567965
];

// 4 Centroid (dalam ruang StandardScaler) beserta pemetaan aksi purifier
const CENTROIDS = [
  {
    id: 0,
    label: "Bau Kimia / Parfum",
    statusCode: 1,
    statusText: "Waspada",
    fanOn: true,
    uvOn: false,
    coords: [
      -0.2742377317107667,
      1.43070131370486,
      1.4926363007819468,
      0.6544472516639738,
      -0.5046120458614416
    ]
  },
  {
    id: 1,
    label: "Lembap / Uap Air",
    statusCode: 0,
    statusText: "Aman",
    fanOn: false,
    uvOn: false,
    coords: [
      -0.07693871380742333,
      -0.3068427956231098,
      -0.5980410437589768,
      -1.591039307258786,
      1.3469042821260424
    ]
  },
  {
    id: 2,
    label: "Udara Bersih",
    statusCode: 0,
    statusText: "Aman",
    fanOn: false,
    uvOn: false,
    coords: [
      -0.9014678910015784,
      -1.2251619254758408,
      -1.042954656394682,
      0.43918488575777703,
      -0.9778630500772498
    ]
  },
  {
    id: 3,
    label: "Asap Rokok",
    statusCode: 2,
    statusText: "Bahaya",
    fanOn: true,
    uvOn: true,
    coords: [
      1.3285651109011432,
      0.15314433420887624,
      0.18891026162810695,
      0.4673482904551833,
      0.20432404361845774
    ]
  }
];

/**
 * Memprediksi kondisi udara dari pembacaan sensor real-time ESP32.
 * @param {Object} sensorData - { adc_debu, adc_mq135, adc_mq7, temp, hum }
 */
function predictAirQuality(sensorData) {
  const rawFeatures = [
    Number(sensorData.adc_debu) || 0,
    Number(sensorData.adc_mq135) || 0,
    Number(sensorData.adc_mq7) || 0,
    Number(sensorData.temp) || 0,
    Number(sensorData.hum) || 0
  ];

  // 1. Standardisasi fitur (Z-score scaling)
  const scaled = rawFeatures.map(
    (val, i) => (val - SCALER_MEAN[i]) / SCALER_SCALE[i]
  );

  // 2. Cari Centroid terdekat menggunakan jarak Euclidean
  let closestCluster = CENTROIDS[2];
  let minDistance = Infinity;

  for (const cluster of CENTROIDS) {
    const distance = Math.sqrt(
      scaled.reduce((sum, val, i) => sum + Math.pow(val - cluster.coords[i], 2), 0)
    );
    if (distance < minDistance) {
      minDistance = distance;
      closestCluster = cluster;
    }
  }

  return {
    clusterId: closestCluster.id,
    condition: closestCluster.label,      // Contoh: "Lembap / Uap Air"
    statusCode: closestCluster.statusCode, // 0 = Aman, 1 = Waspada, 2 = Bahaya
    statusText: closestCluster.statusText,
    recommendedAction: {
      fan: closestCluster.fanOn,
      uv: closestCluster.uvOn
    },
    distance: Number(minDistance.toFixed(4))
  };
}

module.exports = { predictAirQuality };