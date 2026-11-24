#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>

// ==========================================
// 1. KONFIGURASI WI-FI & BROKER MQTT
// ==========================================
const char* WIFI_SSID = "NAMA_WIFI_KAMU";
const char* WIFI_PASS = "PASSWORD_WIFI_KAMU";

// Untuk tes lokal: isi IP Laptop (cek via 'ipconfig' di terminal)
// Untuk Azure VM: isi DNS Azure (contoh: "purifier-kelompok1.southeastasia.cloudapp.azure.com")
const char* MQTT_HOST = "192.168.1.10";
const int   MQTT_PORT = 1883; // Ganti ke 8883 dengan WiFiClientSecure saat pakai TLS di Azure
const char* MQTT_USER = "esp32-ap01";
const char* MQTT_PASS = "PasswordESP32Kuat";

// Topik MQTT sesuai kontrak Backend & Web
const char* TOPIC_TELEMETRY    = "purifier/ap01/telemetry";
const char* TOPIC_STATUS       = "purifier/ap01/status";
const char* TOPIC_AVAILABILITY = "purifier/ap01/availability";
const char* TOPIC_CMD_ALL      = "purifier/ap01/cmd/#";

// ==========================================
// 2. PEMETAAN PIN HARDWARE ESP32 (ADC1 AMAN WIFI)
// ==========================================
#define PIN_DUST_ADC    34
#define PIN_DUST_LED    25
#define PIN_MQ7_ADC     35
#define PIN_MQ135_ADC   32
#define PIN_DHT         4
#define PIN_REED_SWITCH 27  // LOW = Penutup tertutup rapat (magnet menempel)
#define PIN_RELAY_FAN   26
#define PIN_RELAY_UV    14

#define DHTTYPE DHT22
DHT dht(PIN_DHT, DHTTYPE);

WiFiClient espClient;
PubSubClient mqtt(espClient);

// ==========================================
// 3. VARIABEL STATUS & KENDALI PERANGKAT
// ==========================================
String modeOperasi      = "AUTO"; // "AUTO" atau "MANUAL"
bool kipasNyala         = false;
bool uvNyala            = false;  // Selalu mulai dari OFF demi keamanan
bool penutupTertutup    = true;
String kodeError        = "OK";
float ambangDebu        = 50.0;   // Batas default mode AUTO (µg/m³)

unsigned long lastTelemetryMs = 0;
const unsigned long INTERVAL_TELEMETRY = 5000; // Kirim tiap 5 detik

// ==========================================
// 4. FUNGSI AKTUATOR & PUBLIKASI STATUS
// ==========================================
void terapkanRelay() {
  // Interlock keras: matikan UV paksa jika penutup terbuka atau koneksi terputus
  if (!penutupTertutup || !mqtt.connected()) {
    uvNyala = false;
  }

  // Catatan: Jika modul relay kamu Active-LOW, balikkan HIGH dan LOW di bawah ini
  digitalWrite(PIN_RELAY_FAN, kipasNyala ? HIGH : LOW);
  digitalWrite(PIN_RELAY_UV,  uvNyala ? HIGH : LOW);
}

void publishStatus() {
  StaticJsonDocument<256> doc;
  doc["mode"]             = modeOperasi;
  doc["kipas"]            = kipasNyala;
  doc["uv"]               = uvNyala;
  doc["penutup_tertutup"] = penutupTertutup;
  doc["error"]            = kodeError;

  char buffer[256];
  serializeJson(doc, buffer);
  mqtt.publish(TOPIC_STATUS, buffer, true); // retained = true
}

// ==========================================
// 5. BACA SENSOR DEBU GP2Y1010AU0F
// ==========================================
float bacaDebuUgm3() {
  digitalWrite(PIN_DUST_LED, LOW); // Nyalakan LED IR sensor debu (active low)
  delayMicroseconds(280);
  int rawAdc = analogRead(PIN_DUST_ADC);
  delayMicroseconds(40);
  digitalWrite(PIN_DUST_LED, HIGH);
  delayMicroseconds(9680);

  // Konversi ADC 12-bit (0-4095) ke tegangan (0-3.3V) -> kalibrasi dasar µg/m³
  float voltage = rawAdc * (3.3 / 4095.0);
  float density = (voltage - 0.6) * 170.0;
  if (density < 0) density = 0.0;
  return round(density * 10.0) / 10.0;
}

// ==========================================
// 6. TERIMA PERINTAH DARI WEB VIA MQTT
// ==========================================
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String topikStr = String(topic);
  String nilaiStr = "";
  for (unsigned int i = 0; i < length; i++) {
    nilaiStr += (char)payload[i];
  }
  nilaiStr.trim();

  Serial.printf("[MQTT Masuk] %s => %s\n", topikStr.c_str(), nilaiStr.c_str());

  if (topikStr == "purifier/ap01/cmd/mode") {
    if (nilaiStr == "AUTO" || nilaiStr == "MANUAL") {
      modeOperasi = nilaiStr;
    }
  } 
  else if (topikStr == "purifier/ap01/cmd/kipas") {
    if (modeOperasi == "MANUAL") {
      kipasNyala = (nilaiStr == "ON");
    }
  } 
  else if (topikStr == "purifier/ap01/cmd/uv") {
    if (nilaiStr == "ON" && penutupTertutup) {
      uvNyala = true;
    } else {
      uvNyala = false;
    }
  } 
  else if (topikStr == "purifier/ap01/cmd/ambang_debu") {
    float val = nilaiStr.toFloat();
    if (val >= 5.0 && val <= 500.0) {
      ambangDebu = val;
    }
  }

  terapkanRelay();
  publishStatus();
}

// ==========================================
// 7. KONEKSI WI-FI & RECONNECT MQTT
// ==========================================
void setupWiFi() {
  Serial.printf("Menghubungkan ke Wi-Fi: %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\nTerhubung! IP ESP32: %s\n", WiFi.localIP().toString().c_str());
}

void reconnectMQTT() {
  while (!mqtt.connected()) {
    Serial.print("Menghubungkan ke Broker MQTT...");
    // Set Last Will & Testament (otomatis offline jika ESP32 putus mendadak)
    if (mqtt.connect("esp32-ap01-client", MQTT_USER, MQTT_PASS, TOPIC_AVAILABILITY, 1, true, "offline")) {
      Serial.println(" Berhasil!");
      mqtt.publish(TOPIC_AVAILABILITY, "online", true);
      mqtt.subscribe(TOPIC_CMD_ALL, 1);
      publishStatus();
    } else {
      Serial.printf(" Gagal (rc=%d), coba lagi 3 detik...\n", mqtt.state());
      terapkanRelay(); // Pastikan UV mati selama terputus
      delay(3000);
    }
  }
}

// ==========================================
// 8. SETUP & LOOP UTAMA
// ==========================================
void setup() {
  Serial.begin(115200);

  pinMode(PIN_DUST_LED, OUTPUT);
  digitalWrite(PIN_DUST_LED, HIGH);
  pinMode(PIN_REED_SWITCH, INPUT_PULLUP);
  pinMode(PIN_RELAY_FAN, OUTPUT);
  pinMode(PIN_RELAY_UV, OUTPUT);

  terapkanRelay(); // Kondisi awal aman (semua mati)
  dht.begin();

  setupWiFi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(mqttCallback);
}

void loop() {
  if (!mqtt.connected()) {
    reconnectMQTT();
  }
  mqtt.loop();

  // Pantau terus Reed Switch secara real-time (Interlock UV-C)
  bool tutupSekarang = (digitalRead(PIN_REED_SWITCH) == LOW);
  if (tutupSekarang != penutupTertutup) {
    penutupTertutup = tutupSekarang;
    if (!penutupTertutup && uvNyala) {
      Serial.println("[INTERLOCK] Penutup terbuka! Mematikan UV-C otomatis.");
    }
    terapkanRelay();
    publishStatus();
  }

  // Kirim data telemetri setiap 5 detik
  unsigned long now = millis();
  if (now - lastTelemetryMs >= INTERVAL_TELEMETRY) {
    lastTelemetryMs = now;

    float debu   = bacaDebuUgm3();
    int mq7Adc   = analogRead(PIN_MQ7_ADC);
    int mq135Adc = analogRead(PIN_MQ135_ADC);
    float suhu   = dht.readTemperature();
    float rh     = dht.readHumidity();

    if (isnan(suhu) || isnan(rh)) {
      kodeError = "ERR_DHT22";
      suhu = 0.0;
      rh = 0.0;
    } else {
      kodeError = "OK";
    }

    // Logika otomatis kipas pada mode AUTO
    if (modeOperasi == "AUTO") {
      bool targetKipas = (debu > ambangDebu);
      if (targetKipas != kipasNyala) {
        kipasNyala = targetKipas;
        terapkanRelay();
        publishStatus();
      }
    }

    // Susun JSON Telemetri sesuai kontrak Backend
    StaticJsonDocument<256> doc;
    doc["debu_ugm3"] = debu;
    doc["mq7_adc"]   = mq7Adc;
    doc["mq135_adc"] = mq135Adc;
    doc["suhu_c"]    = round(suhu * 10.0) / 10.0;
    doc["rh_persen"] = round(rh * 10.0) / 10.0;

    char buffer[256];
    serializeJson(doc, buffer);
    mqtt.publish(TOPIC_TELEMETRY, buffer);
    Serial.printf("[Telemetry] %s\n", buffer);
  }
}