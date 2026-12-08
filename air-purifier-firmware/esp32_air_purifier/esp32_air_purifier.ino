#include <WiFi.h>
#include <WiFiClientSecure.h> // Library TLS/SSL ESP32
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>

// Library internal ESP32 untuk mencegah restart saat lonjakan daya Wi-Fi
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

// ==========================================
// 1. KONFIGURASI LOGIKA RELAY
// ==========================================
// Jika modul relay kamu Active HIGH (Menyala saat HIGH):
#define RELAY_ON  LOW
#define RELAY_OFF HIGH

// Catatan: Jika modul relay kamu Active LOW (Menyala saat LOW), ubah menjadi:
// #define RELAY_ON  LOW
// #define RELAY_OFF HIGH

// ==========================================
// 2. KONFIGURASI TERPUSAT & TOPIK MQTT
// ==========================================
#define DEVICE_ID        "sti-kel1-ap01"
#define TOPIC_ROOT       "purifier/" DEVICE_ID

const char* WIFI_SSID     = "test";          // Sesuaikan SSID Wi-Fi kamu
const char* WIFI_PASS     = "12345678";      // Sesuaikan Password Wi-Fi kamu

// Host Broker MQTTS VPS Produksi (Port 8883 SSL/TLS)
const char* MQTT_HOST      = "iot.getcleanair.tech";
const uint16_t MQTT_PORT   = 8883;
const char* MQTT_USER      = "";
const char* MQTT_PASS      = "";
const char* MQTT_CLIENT_ID = "esp32-" DEVICE_ID "-client";

// Pemetaan Topik MQTT Dinamis (Cocok dengan Backend & Web)
const char* TOPIC_TELEMETRY    = TOPIC_ROOT "/telemetry";
const char* TOPIC_STATUS       = TOPIC_ROOT "/status";
const char* TOPIC_AVAILABILITY = TOPIC_ROOT "/availability";
const char* TOPIC_CMD_ALL      = TOPIC_ROOT "/cmd/+";

const char* TOPIC_CMD_MODE     = TOPIC_ROOT "/cmd/mode";
const char* TOPIC_CMD_KIPAS    = TOPIC_ROOT "/cmd/kipas";
const char* TOPIC_CMD_UV       = TOPIC_ROOT "/cmd/uv";

// Parameter Kalibrasi Sensor Debu (GP2Y1010AU0F)
const float ADC_VREF       = 3.3f;
const int   ADC_MAX        = 4095;
const float DIV_R1_OHM     = 10000.0f; // Voltage divider R1 (10k)
const float DIV_R2_OHM     = 15000.0f; // Voltage divider R2 (15k)
const float DUST_V0        = 0.4f;     // Offset zero-dust terkalibrasi (Volts)
const float DUST_SLOPE     = 170.0f;   // Kemiringan pembacaan ug/m3 per Volt
const int   DUST_SAMPLES   = 8;        // Jumlah sampel rata-rata

// ==========================================
// 3. PEMETAAN PIN HARDWARE ESP32
// ==========================================
#define PIN_DHT         4   // DHT22 Data
#define PIN_MQ7_ADC     34  // MQ-7 AO (Sensor CO)
#define PIN_MQ135_ADC   35  // MQ-135 AO (Kualitas Udara)
#define PIN_DUST_LED    25  // GP2Y1010AU0F LED (Pin 3)
#define PIN_DUST_ADC    32  // GP2Y1010AU0F Vo (Pin 5)
#define PIN_REED_SWITCH 13  // Reed Switch (Status Penutup)
#define PIN_RELAY_FAN   26  // Relay IN1 (Kipas Purifier)
#define PIN_RELAY_UV    33  // Relay IN2 (Lampu UV-C)

#define DHTTYPE DHT22
DHT dht(PIN_DHT, DHTTYPE);

WiFiClientSecure espClient;
PubSubClient mqtt(espClient);

// ==========================================
// 4. VARIABEL STATUS & TIMER NON-BLOCKING
// ==========================================
String modeOperasi      = "AUTO"; // "AUTO" atau "MANUAL"
bool kipasNyala         = false;
bool uvNyala            = false;
bool penutupTertutup    = true;
String kodeError        = "OK";

int lastRawDebuAdc      = 0;
unsigned long lastTelemetryMs = 0;
const unsigned long INTERVAL_TELEMETRY = 3000; // Kirim data sensor tiap 3 detik

// Timer reconnect non-blocking
unsigned long lastWifiAttempt = 0;
unsigned long lastMqttAttempt = 0;

// ==========================================
// 5. FUNGSI AKTUATOR & PUBLIKASI STATUS
// ==========================================
void terapkanRelay() {
  // Interlock keras: matikan UV paksa jika penutup terbuka atau koneksi terputus
  if (!penutupTertutup || !mqtt.connected()) {
    uvNyala = false;
  }

  // Terapkan sinyal ke relay secara konsisten
  digitalWrite(PIN_RELAY_FAN, kipasNyala ? RELAY_ON : RELAY_OFF);
  digitalWrite(PIN_RELAY_UV,  uvNyala    ? RELAY_ON : RELAY_OFF);
}

void publishStatus() {
  if (!mqtt.connected()) return;

  StaticJsonDocument<384> doc;
  doc["mode"]             = modeOperasi;
  doc["kipas"]            = kipasNyala;
  doc["uv"]               = uvNyala;
  doc["penutup_tertutup"] = penutupTertutup;
  doc["error"]            = kodeError;

  char buffer[384];
  serializeJson(doc, buffer);
  mqtt.publish(TOPIC_STATUS, buffer, true);
}

// ==========================================
// 6. BACA SENSOR DEBU (MULTI-SAMPLING)
// ==========================================
float bacaDebuUgm3() {
  long totalAdc = 0;

  for (int i = 0; i < DUST_SAMPLES; i++) {
    digitalWrite(PIN_DUST_LED, LOW);
    delayMicroseconds(280);
    totalAdc += analogRead(PIN_DUST_ADC);
    delayMicroseconds(40);
    digitalWrite(PIN_DUST_LED, HIGH);
    delayMicroseconds(9680);
  }

  lastRawDebuAdc = totalAdc / DUST_SAMPLES;

  // Hitung tegangan terukur & kompensasi voltage divider (10k / 15k)
  float voltageAdc = lastRawDebuAdc * (ADC_VREF / (float)ADC_MAX);
  float voltageVo  = voltageAdc * ((DIV_R1_OHM + DIV_R2_OHM) / DIV_R2_OHM);

  // Hitung densitas debu
  float density = (voltageVo - DUST_V0) * DUST_SLOPE;
  if (density < 0.0f) density = 0.0f;
  return round(density * 10.0f) / 10.0f;
}

// ==========================================
// 7. TERIMA PERINTAH DARI BACKEND/ML & WEB VIA MQTT
// ==========================================
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String topikStr = String(topic);
  String nilaiStr = "";
  for (unsigned int i = 0; i < length; i++) {
    nilaiStr += (char)payload[i];
  }
  nilaiStr.trim();

  Serial.printf("[MQTT Masuk] %s => %s\n", topikStr.c_str(), nilaiStr.c_str());

  if (topikStr == TOPIC_CMD_MODE) {
    if (nilaiStr == "AUTO" || nilaiStr == "MANUAL") {
      modeOperasi = nilaiStr;
    }
  }
  else if (topikStr == TOPIC_CMD_KIPAS) {
    kipasNyala = (nilaiStr == "ON" || nilaiStr == "1" || nilaiStr == "true");
  }
  else if (topikStr == TOPIC_CMD_UV) {
    bool reqUv = (nilaiStr == "ON" || nilaiStr == "1" || nilaiStr == "true");
    uvNyala = (reqUv && penutupTertutup);
  }

  terapkanRelay();
  publishStatus();
}

// ==========================================
// 8. MANAJEMEN KONEKSI NON-BLOCKING
// ==========================================
void pastikanWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - lastWifiAttempt < 10000) return;

  lastWifiAttempt = millis();
  Serial.printf("[WiFi] Menghubungkan ke: %s...\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

void pastikanMQTT() {
  if (mqtt.connected()) return;
  if (WiFi.status() != WL_CONNECTED) return;
  if (millis() - lastMqttAttempt < 5000) return;

  lastMqttAttempt = millis();
  Serial.print("[MQTTS Port 8883] Menghubungkan ke Broker VPS...");

  bool terhubung = false;
  if (strlen(MQTT_USER) > 0) {
    terhubung = mqtt.connect(MQTT_CLIENT_ID, MQTT_USER, MQTT_PASS, TOPIC_AVAILABILITY, 1, true, "offline");
  } else {
    terhubung = mqtt.connect(MQTT_CLIENT_ID, TOPIC_AVAILABILITY, 1, true, "offline");
  }

  if (terhubung) {
    Serial.println(" Berhasil (MQTTS TLS Connected)!");
    mqtt.publish(TOPIC_AVAILABILITY, "online", true);
    mqtt.subscribe(TOPIC_CMD_ALL, 1);
    publishStatus();
  } else {
    Serial.printf(" Gagal (rc=%d), mencoba lagi...\n", mqtt.state());
    terapkanRelay();
  }
}

// ==========================================
// 9. SETUP & LOOP UTAMA
// ==========================================
void setup() {
  // Matikan Brownout Detector agar ESP32 tidak restart saat lonjakan daya Wi-Fi
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

  Serial.begin(115200);

  // Mode Insecure untuk mengabaikan validasi rantai sertifikat root CA manual pada ESP32
  espClient.setInsecure();

  // Turunkan TX Power Wi-Fi agar adaptor/LM2596 tidak drop tegangan
  WiFi.setTxPower(WIFI_POWER_15dBm);

  // Konfigurasi ADC ESP32
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db);

  // Inisialisasi Pin Relay (Kondisi MATI saat booting)
  pinMode(PIN_RELAY_FAN, OUTPUT);
  pinMode(PIN_RELAY_UV, OUTPUT);
  digitalWrite(PIN_RELAY_FAN, RELAY_OFF);
  digitalWrite(PIN_RELAY_UV, RELAY_OFF);

  // Inisialisasi Sensor & Interlock Reed Switch
  pinMode(PIN_DUST_LED, OUTPUT);
  digitalWrite(PIN_DUST_LED, HIGH);
  pinMode(PIN_REED_SWITCH, INPUT_PULLUP);

  terapkanRelay();
  dht.begin();

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(512);
  mqtt.setCallback(mqttCallback);

  pastikanWiFi();
}

void loop() {
  pastikanWiFi();
  pastikanMQTT();
  mqtt.loop();

  // Interlock Reed Switch pada GPIO 13 (LOW = Penutup Tertutup, HIGH = Terbuka)
  bool tutupSekarang = (digitalRead(PIN_REED_SWITCH) == LOW);
  if (tutupSekarang != penutupTertutup) {
    penutupTertutup = tutupSekarang;
    if (!penutupTertutup && uvNyala) {
      Serial.println("[INTERLOCK] Penutup terbuka! Mematikan UV-C otomatis.");
    }
    terapkanRelay();
    publishStatus();
  }

  // Kirim telemetri setiap 3 detik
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
      suhu = 0.0f;
      rh = 0.0f;
    } else {
      kodeError = "OK";
    }

    StaticJsonDocument<384> doc;
    doc["adc_debu"]  = lastRawDebuAdc;
    doc["debu_ugm3"] = debu;
    doc["mq7_adc"]   = mq7Adc;
    doc["mq135_adc"] = mq135Adc;
    doc["suhu_c"]    = round(suhu * 10.0f) / 10.0f;
    doc["rh_persen"] = round(rh * 10.0f) / 10.0f;

    char buffer[384];
    serializeJson(doc, buffer);

    if (mqtt.connected()) {
      mqtt.publish(TOPIC_TELEMETRY, buffer);
    }
    Serial.printf("[Telemetry] %s\n", buffer);
  }
}