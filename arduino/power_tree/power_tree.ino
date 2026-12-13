/*
  POWER TREE - Eco Smart Kids
  Bo mạch: Arduino Uno, Serial 9600 baud.

  Trang web là "bộ não": mô phỏng quyết định đèn và bơm theo quy trình
  Sáng -> Tối -> Mưa lũ -> Hạn hán, rồi gửi xuống một dòng lệnh:
    LED:1;PUMP:0
  (gửi khi có thay đổi và nhắc lại mỗi giây).

  Arduino bật/tắt chân theo lệnh và báo lại mỗi 500 ms một dòng JSON:
    {"led":1,"pump":0}

  An toàn: quá 3 giây không nhận được lệnh (rút cáp, đóng trang) thì tắt bơm và đèn.

  Chân 4: đèn đường LED. Chân 2: motor bơm qua transistor/relay (xem arduino/README.md).
*/

const uint8_t PIN_PUMP = 2;
const uint8_t PIN_LED = 4;

const unsigned long REPORT_INTERVAL_MS = 500;
const unsigned long FAILSAFE_MS = 3000;

bool ledOn = false;
bool pumpOn = false;
unsigned long lastCommandMs = 0;
bool linked = false;
unsigned long lastReportMs = 0;

char lineBuffer[24];
uint8_t lineLength = 0;
bool lineTooLong = false;

void applyOutputs() {
  digitalWrite(PIN_LED, ledOn ? HIGH : LOW);
  digitalWrite(PIN_PUMP, pumpOn ? HIGH : LOW);
}

void reportState() {
  Serial.print(F("{\"led\":"));
  Serial.print(ledOn ? 1 : 0);
  Serial.print(F(",\"pump\":"));
  Serial.print(pumpOn ? 1 : 0);
  Serial.print(F("}\n"));
  lastReportMs = millis();
}

bool readFlag(const char *text, char &value) {
  if (text[0] != '0' && text[0] != '1') return false;
  value = text[0];
  return true;
}

void handleLine(const char *line) {
  char led;
  char pump;
  if (strncmp(line, "LED:", 4) != 0 || !readFlag(line + 4, led)) return;
  if (strncmp(line + 5, ";PUMP:", 6) != 0 || !readFlag(line + 11, pump) || line[12] != '\0') return;
  ledOn = led == '1';
  pumpOn = pump == '1';
  lastCommandMs = millis();
  linked = true;
  applyOutputs();
  reportState();
}

void readSerialLines() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      lineBuffer[lineLength] = '\0';
      if (!lineTooLong) handleLine(lineBuffer);
      lineLength = 0;
      lineTooLong = false;
    } else if (lineLength < sizeof(lineBuffer) - 1) {
      lineBuffer[lineLength++] = c;
    } else {
      lineTooLong = true;
    }
  }
}

void setup() {
  pinMode(PIN_PUMP, OUTPUT);
  pinMode(PIN_LED, OUTPUT);
  applyOutputs();
  Serial.begin(9600);
  reportState();
}

void loop() {
  readSerialLines();
  if (linked && millis() - lastCommandMs > FAILSAFE_MS) {
    linked = false;
    ledOn = false;
    pumpOn = false;
    applyOutputs();
    reportState();
  }
  if (millis() - lastReportMs >= REPORT_INTERVAL_MS) reportState();
}
