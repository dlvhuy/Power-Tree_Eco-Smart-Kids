# Arduino cho POWER TREE

Sketch: `power_tree/power_tree.ino` (Arduino Uno, Serial 9600 baud). Không có nút bấm, không có phao hay piezo.

## Web là "bộ não", Arduino làm theo

Trang web chạy quy trình **Sáng → Tối → Mưa lũ → Hạn hán** và tự tính đèn, bơm:

| Trạng thái | Đèn LED (chân 4) | Bơm (chân 2) |
|---|---|---|
| Sáng | tắt (có nắng) | tắt |
| Tối | bật bằng điện trong pin | tắt |
| Mưa lũ | bật khi trời tối | bật khi bể ngầm đầy 70%, tắt khi túi trong cây đầy hoặc bể còn 10% |
| Hạn hán | tắt | tắt — nước phun sương tự chảy từ túi trong cây |

Web gửi xuống một dòng lệnh mỗi khi đèn/bơm đổi, và nhắc lại mỗi giây:

```
LED:1;PUMP:0
```

Bo bật/tắt chân theo lệnh và gửi lên mỗi 500 ms (và ngay sau mỗi lệnh) một dòng:

```
{"led":1,"pump":0}
```

Dòng lệnh lạ hoặc sai chính tả bị bỏ qua. Khi cấp điện, đèn và bơm tắt.

**An toàn:** nếu quá 3 giây không có lệnh (rút cáp, đóng trang web), bo tự tắt bơm và đèn.

## Nối dây

### Đèn LED (chân 4)

```
Chân 4 ──[điện trở 220 Ω]──►|── GND
                          LED (chân dài về phía điện trở)
```

### Motor bơm (chân 2) qua transistor NPN

```
                 +5V hoặc nguồn bơm riêng (vd 4 pin AA)
                    │
                    ├──────────┐
                    │          │
                 [ BƠM ]   diode 1N4007
                    │       (vạch trắng quay lên phía +)
                    ├──────────┘
                    │
                    C
Chân 2 ──[1 kΩ]── B   transistor TIP120 hoặc 2N2222
                    E
                    │
                   GND ── GND của Arduino (nối chung)
```

- Diode chống ngược mắc song song với bơm, vạch trắng (cathode) về phía cực +. Khi bơm tắt, cuộn dây trong motor sinh xung điện ngược; diode dẫn xung này đi vòng, không cho nó phá transistor và Arduino.
- Nếu dùng module relay 5 V thay transistor: chân 2 nối vào chân `IN`, `VCC` vào 5 V, `GND` vào GND; bơm nối qua tiếp điểm `COM`/`NO` của relay. Nhiều module relay đã có sẵn diode; nếu module không có thì vẫn phải mắc diode song song với bơm như trên.
- Nguồn bơm riêng thì GND của nguồn đó phải nối chung với GND của Arduino.

> **Cảnh báo:** Không bao giờ nối motor bơm trực tiếp vào chân Arduino. Mỗi chân chỉ cho tối đa khoảng 20 mA, còn motor bơm mini kéo vài trăm mA: nối thẳng sẽ làm hỏng chân hoặc cả bo. Luôn đi qua transistor hoặc relay, và luôn có diode chống ngược.

## Nạp code

1. Mở `power_tree/power_tree.ino` bằng Arduino IDE, chọn bo **Arduino Uno** và cổng COM.
2. Bấm **Upload**.
3. Đóng Serial Monitor của Arduino IDE (một cổng COM chỉ một chương trình mở được), rồi mở trang POWER TREE bằng Chrome hoặc Edge và bấm **Kết nối Arduino**.

Thử không cần web: mở Serial Monitor ở 9600 baud, chọn kiểu xuống dòng **Newline**, gõ `LED:1;PUMP:1` rồi Enter; đèn và bơm phải bật và dòng in ra là `{"led":1,"pump":1}`. Sau 3 giây không gõ gì, cả hai tự tắt.
