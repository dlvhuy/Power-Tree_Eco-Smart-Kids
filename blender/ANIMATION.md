# Animation năng lượng và dòng nước: kỹ thuật và trạng thái

Tài liệu này gom các kỹ thuật để làm các hiệu ứng sau:

- Ô tô đè lên ô piezo thì ô sáng lên và một icon "+⚡" bay lên.
- Lá pin mặt trời cũng bật icon "+⚡".
- Nước chảy trong ống, túi nước dâng lên, phun sương và đài phun.
- Tất cả đi theo trạng thái của hệ thống.

Video minh hoạ được dựng bằng `blender/build_anim.py`, xuất ra ba file trong `blender/renders/`: `power_tree_animation.mp4`, `power_tree_ngay_dem.mp4` và `power_tree_mua_lu.mp4` (mục 10). Các tham số dưới đây dùng chung cho video và cho bản web (`src/city3d`).

## 1. Trạng thái: một nguồn sự thật, hình ảnh chỉ đọc theo

Web đã có mô phỏng ở `src/city3d/simulation.ts`. Mỗi khung hình, `stepSimulation` trả về `SimState`. Quy tắc chung: **hiệu ứng chỉ đọc `SimState`, không tự giữ logic riêng**. Như vậy video, web và phần cứng Arduino (`rt.hw`) luôn khớp nhau.

| Trạng thái (trường trong `SimState`) | Điều kiện | Hiệu ứng |
|---|---|---|
| Xe đè piezo (`piezoW > 0`, `carsOnPiezo`) | Thân xe chồng lên ô | Ô sáng rồi tắt dần (2,5 /s). Khi xe vừa chạm một hàng ô (sườn lên) thì bật icon "+⚡" |
| Có nắng (`solarW > 0`) | `sunElevation(hour) > 0`, giảm khi mưa | Lá pin phát sáng nhẹ, icon "+⚡" bật lên với nhịp tỉ lệ với `solarW` |
| Bơm chạy (`pumpOn`) | Bể ngầm ≥ 70% thì bật, ≤ 10% thì tắt (có trễ) | Vệt sáng chạy lên trong `pipe_up` và chạy ra `pipe_down`, mũi tên nhấp nháy, túi nước dâng |
| Phun sương (`misting`) | Hạn ≥ 0,15 và túi còn nước | Nón sương `mist_spray_*` mở ra và đập nhịp, túi nước hạ dần |
| Mức nước (`bag`, `tank`) | Số 0..1 | `water_bag_L/R`, `tank_water`, `fountain_water` dùng `scale.y` (gốc ở đáy) |
| Pin lưu trữ (`battery`) | % | Thanh pin trên HUD |

Ngưỡng bật/tắt bơm có trễ (hysteresis) để bơm không bật tắt liên tục. Khi chuyển trạng thái, hình ảnh không nhảy cóc mà làm mượt: `x = THREE.MathUtils.damp(x, target, 6, dt)`.

## 2. Ô piezo sáng khi xe đè lên

Hiện có ở `Scene.tsx` (`Lamps`):

- Phát hiện chạm bằng so khoảng cách theo trục z với `CAR_HALF_LEN` trong cùng làn. Mỗi ô có một giá trị `rt.piezoGlow[i]` = 1 khi đang bị đè, giảm dần 2,5 mỗi giây.
- 48 ô là một `InstancedMesh`, màu từng ô đặt bằng `setColorAt`.

Phần cần thêm để có icon:

- **Bắt sườn lên.** Lưu tập ô đang bị đè ở khung trước. Hàng ô nào khung trước chưa bị đè mà khung này bị đè thì phát sự kiện `spawnIcon(vị trí hàng ô)`. Mỗi lần xe qua một cụm 3 hàng sẽ bật 3 icon nối nhau.
- Không bật icon theo từng khung hình khi xe còn đè, nếu không icon sẽ chồng thành cột.

## 3. Icon "+⚡" bay lên

**Hình.** Vẽ một lần lên `CanvasTexture`, 128 × 64 px: viên thuốc nền tối, dấu "+" và tia sét màu vàng. Có hai biến thể: nền xanh ngọc cho piezo, nền xanh đậm cho pin mặt trời. Không dùng ký tự emoji ⚡ vì font mỗi máy khác nhau.

**Đối tượng.** `THREE.Sprite` (luôn quay về phía camera) với `SpriteMaterial({ map, transparent: true, depthWrite: false })`.

**Pool.** Tạo sẵn khoảng 40 sprite, ẩn đi, khi cần thì lấy một cái rảnh. Không tạo hoặc xoá object trong `useFrame`.

**Chuyển động trong vòng đời 1,4 s** (với `u = tuổi / 1,4`):

- Bay lên: `y = y0 + 2.2 * (1 - (1 - u)^3)` (ease-out cubic).
- Nảy khi xuất hiện: `scale = size * easeOutBack(min(1, u / 0.25))`, với `easeOutBack(u) = 1 + 2.70158 (u-1)^3 + 1.70158 (u-1)^2`.
- Mờ dần: `opacity = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4`.

**Thứ tự vẽ.** `renderOrder` cao, `depthTest: true` để icon vẫn bị nhà hoặc tán cây che đúng chỗ. Nếu muốn icon luôn nổi trên cùng thì đặt `depthTest: false`.

Nếu cần hàng trăm icon thì thay sprite bằng một `InstancedMesh` mặt phẳng với shader billboard, truyền tuổi qua `InstancedBufferAttribute`. Với vài chục icon, sprite là đủ.

Tránh dùng `<Html>` của drei cho icon bay: mỗi cái là một phần tử DOM, nặng trên laptop không có card rời.

## 4. Icon từ lá pin mặt trời: lượng tử năng lượng

Để số icon nói lên công suất, mỗi icon tượng trưng cho một lượng điện cố định:

```ts
acc += rt.sim.solarW * dt;            // J
while (acc >= SOLAR_QUANTUM) {        // ví dụ 12 J
  acc -= SOLAR_QUANTUM;
  spawnIcon(solarPool, leafPosition(nextLeaf++ % 12));
}
```

- Nắng gắt thì icon bật dày, chiều tối thưa dần, ban đêm hoặc mưa to thì không có.
- Lá vừa bật icon thì loé sáng: `emissiveIntensity = base + 1.5 * max(0, 1 - tuổi * 1.5)`. Các lá dùng chung một mesh nhưng cần vật liệu riêng, hoặc dùng màu theo instance.

Piezo cũng làm được kiểu này (cộng `piezoW * dt`). Với trẻ em, bật icon theo từng lần xe chạm dễ hiểu hơn, nên giữ cách ở mục 2.

## 5. Dòng nước chảy trong ống

Có ba cách, từ nhẹ đến nặng:

1. **Cuộn UV.** Ống `pipe_up`, `pipe_down`, `drain_pipe_*_flow` và `tree_led_strips` đã có UV v chạy dọc theo ống (xem README). Gắn một texture sọc nhỏ, đặt `wrapT = RepeatWrapping`, rồi mỗi khung gọi `texture.offset.y -= speed * dt`. Rẻ nhất, hợp với máy yếu.
2. **Dải sáng bằng shader.** Dùng `material.onBeforeCompile` chèn uniform `uTime` và `uFlow`:
   `emissive *= base + uFlow * pow(0.5 + 0.5 * sin(6.2832 * (vUv.y * k - uTime * speed)), 4.0);`
   Khi bơm tắt thì `uFlow` damp về 0, vệt sáng tắt êm. Video dùng đúng công thức này: Wave texture dạng bands, luỹ thừa 4, `k` khoảng 1 vệt mỗi 0,9 m.
3. **Hạt chạy theo đường.** Component `Flow` hiện có: các hạt `InstancedMesh` chạy theo `CatmullRomCurve3`. Đẹp nhưng tốn hơn; nên giảm `perPath` khi `rt.quality = 0`.

Mũi tên `pipe_arrows` nhấp nháy khi bơm chạy: `emissiveIntensity = 2 + 5 * (0.5 + 0.5 * sin(8 * t))`.

Dải LED thân cây dùng cùng shader dải sáng: một vệt sáng chạy từ gốc lên tán, ý là "điện chạy lên".

## 6. Mức nước, phun sương, đài phun

- **Túi nước:** `water_bag_L/R.scale.y = damp(bag)`. Bơm làm túi dâng khoảng 0,1 mỗi giây trong video. Vỏ túi `_shell` đứng yên.
- **Phun sương:**
  - `mist_spray_NN` mở ra từ 0 trong 0,6 s: `scale = smooth(t / 0.6)`.
  - Sau đó đập nhịp: `0.8 + 0.3 * (0.5 + 0.5 * sin(5t + i))`.
  - Độ trong `mat_mist` khoảng 0,3. Muốn có hạt sương thì thêm `THREE.Points` rơi chậm dưới mỗi vòi.
- **Đài phun:** `fountain_jet_NN.scale.y = 0.75 + 0.3 * sin(5t + 2i)`, cộng thêm khi bơm chạy.

## 7. Ngày, hoàng hôn, đêm

Lấy theo `rt.controls.hour`: `sunElevation(hour)` và `isDark(hour)` đã có trong `simulation.ts`.

- **Bầu trời:** một quả cầu trời (hoặc `scene.background` bằng shader) tô gradient từ màu chân trời lên màu đỉnh trời theo độ cao. Hai màu này nội suy theo giờ:
  - trưa: đỉnh `#2f7fe0`, chân trời `#b4dcff`
  - hoàng hôn: `#4a5a9a` / `#ff9a5a`
  - đêm: `#040a1c` / `#14224a`

  Dùng sẵn `Sky` của three/examples cũng được, nhưng nặng hơn và khó chỉnh màu cho kiểu sa bàn.
- **Sao:** khoảng 600 điểm `THREE.Points` trên nửa cầu trên, `sizeAttenuation: false`. Độ trong đi từ 0 lúc hoàng hôn lên 1 khi tối hẳn. Cho mỗi sao một pha riêng để nhấp nháy nhẹ.
- **Mặt trời, mặt trăng:** mỗi cái là đĩa `MeshBasicMaterial` đặt xa theo hướng `sunElevation`, cộng một sprite quầng sáng mềm (texture tròn mờ dần). Đèn `DirectionalLight` đổi:
  - cường độ: trưa 3,2 → hoàng hôn 1,0 (màu cam) → đêm 0,45 (ánh trăng xanh nhạt `#9bb8ff`)
  - góc chiếu theo giờ
- **Ánh sáng nền:** `HemisphereLight` hoặc ambient đổi từ màu kem ban ngày sang xanh tối ban đêm (`#1c2848`, rất yếu).
- **Đèn đường:**
  - Khi `sim.lampOn`, `mat_lamp_light.emissiveIntensity` tăng mạnh. Bật dần trong khoảng 0,3 s, không bật cùng lúc như công tắc.
  - Vật liệu khác cũng sáng theo đèn: cửa sổ (`mat_window_light`), đèn pha và đèn hậu xe, dải LED thân cây.
  - 16 `PointLight` thật là quá nặng cho laptop không card rời. Thay bằng một vệt sáng giả dưới mỗi đèn: mặt phẳng tròn trên mặt đường, texture tròn mờ, `AdditiveBlending`, độ đậm theo `lampOn`. Chỉ dùng `PointLight` thật ở mức chất lượng cao.
- **Pin lá:** icon thưa dần khi nắng yếu và tắt hẳn ban đêm. Đây là lý do nên dùng cách lượng tử năng lượng ở mục 4: số icon tự giảm theo `solarW`.

## 8. Mưa và ngập lụt

Lấy theo `rt.controls.rain` và `sim.flood`, `sim.tank`, `sim.drainFlow`, `sim.pumpOn`.

- **Mưa:**
  - Khoảng 3000 vệt mưa trong một `LineSegments` hoặc `InstancedMesh` mảnh, nằm trong khối bao quanh camera.
  - Vệt rơi bằng cách dịch cả khối xuống rồi quay vòng: `y = -(t * 17) mod 24`. Dùng hai bản chồng nhau để không thấy khe hở.
  - Độ trong tỉ lệ với `rain`. Không cập nhật từng vệt trên CPU.
- **Nước ngập:**
  - Một mặt phẳng trong suốt phủ lòng đường và vỉa hè, đặt `position.y = sim.flood * 0.27`.
  - Vượt 0,18 m (mép vỉa hè) thì nước tràn lên vỉa hè, nhưng không lên tới dải phân cách cao 0,35 m.
  - Mặt nước gợn bằng normal map cuộn theo thời gian. Nước đục nên để màu xanh xám, độ trong khoảng 0,6.
- **Xe chậm lại:** web đã có `slow = 1 - 0.6 * flood`. Video dùng đúng công thức này.
- **Trời tối khi mưa to:** đèn đường bật khi `rain > 0.6`, như điều kiện `dark` trong `Lamps`.
- **Nhìn xuyên đất (chế độ x-ray):** khi bật `rt.xray`, giảm opacity các vật liệu mặt đất (`mat_board_wood`, `mat_ground`, `mat_asphalt`, `mat_road_paint`, `mat_grass`, `mat_soil`, `mat_paver`, `mat_curb*`) xuống khoảng 0,15, đồng thời làm mờ mặt nước ngập. Khi đó thấy được:
  - hố ga `storm_drain_*`
  - ống `drain_pipe_*`, với lõi `_flow` có vệt sáng chạy về bể (UV v chạy từ hố ga về bể)
  - bể ngầm, với `tank_water.scale.y = sim.tank`
  - dây piezo ngầm
- **Chuỗi nhân quả hiện trong video mưa lũ:** mưa → nước dâng ngập ô piezo, xe chậm → hố ga thu nước về bể ngầm → bể đạt 70% thì bơm bật → nước lên túi trong thân cây → tạnh mưa, đường rút nước, túi đầy để dành cho ngày hạn.

## 9. Hiệu năng trên laptop không card rời

- Không cấp phát trong `useFrame`: dùng lại `Vector3` và `Color`, dùng pool icon.
- Vật liệu dùng chung. Chỉ những thứ cần sáng riêng (ô piezo, lá pin) mới dùng màu instance hoặc vật liệu clone.
- Giới hạn icon cùng lúc (khoảng 40) và số hạt theo `rt.quality`.
- Animation chỉ đổi uniform, `scale` và `offset`, không đổi hình học.

## 10. Video minh hoạ trong Blender

`build_anim.py` dựng lại thành phố từ `build_city.build_city()`, rồi tính từng khung (24 fps, 1280 × 720, EEVEE). Có ba kịch bản:

| Kịch bản | File video | Độ dài |
|---|---|---|
| `energy`: piezo, lá pin, bơm, phun sương | `renders/power_tree_animation.mp4` | 20 s |
| `daynight`: trời xanh và mặt trời → hoàng hôn → đêm có trăng, sao, đèn đường | `renders/power_tree_ngay_dem.mp4` | 24 s |
| `flood`: mưa, ngập, hố ga, bể ngầm, bơm lên túi nước | `renders/power_tree_mua_lu.mp4` | 24 s |

Cách làm từng hiệu ứng:

| Hiệu ứng | Cách làm trong Blender | Tương ứng trên web |
|---|---|---|
| Ô piezo sáng riêng từng ô | `Object Info › Color` điều khiển Emission Strength của `mat_piezo_glow`; mỗi ô đặt `obj.color` | `setColorAt` trên `InstancedMesh` |
| Icon "+⚡" | Mesh viên thuốc, dấu cộng và tia sét; pool 36 + 24 object; xoay theo camera; độ mờ qua `obj.color` alpha (vật liệu dithered) | `Sprite` + `CanvasTexture`, `opacity` |
| Lá pin loé | `Object Info › Color` vào emission của `mat_solar_cell` | `emissiveIntensity` từng lá |
| Nước chảy, LED chạy | Wave texture (bands) trên UV, dịch `Mapping.Location.y` theo thời gian | `texture.offset` hoặc uniform `uTime` |
| Túi nước, sương, đài phun | `scale` theo trạng thái | như trên |
| Bảng trạng thái | Chữ 3D gắn vào camera, font Segoe UI | Overlay React (HTML) bên ngoài canvas |
| Trời, sao | World shader: gradient theo độ cao, sao bằng Voronoi; camera thấy trời, phần còn lại chiếu bằng màu nền riêng (`Light Path › Is Camera Ray`) | Gradient nền + `Points` |
| Mặt trời, mặt trăng | Cầu phát sáng ở xa 380 m + mặt phẳng quầng sáng quay theo camera | Đĩa + sprite quầng |
| Đèn đường | Emission `mat_lamp_light` + 16 point light (không đổ bóng) | Emission + vệt sáng giả |
| Mưa | 3600 vệt mảnh, hai bản chồng nhau trượt xuống theo vòng 24 m | `LineSegments` dịch theo vòng |
| Ngập | Mặt phẳng trong suốt nâng theo mực nước, gợn bằng Noise 4D | Mặt phẳng + normal map cuộn |
| Nhìn xuyên đất | Giảm Alpha các vật liệu mặt đất xuống 0,15 | `opacity` khi `rt.xray` |

Kịch bản `energy`:

- **0–7 s:** xe qua cụm piezo phía trước, ô sáng, icon bay lên.
- **7–13 s:** camera lên tán; lá pin loé và bật icon, LED chạy lên thân.
- **13–20 s:** bơm bật; vệt nước chạy lên ống, mũi tên nhấp nháy, túi dâng từ 35% lên khoảng 95%. Từ giây 16,5 phun sương bật.

Kịch bản `daynight`:

- **0–8 s:** 10 h đến 16 h, trời xanh, mặt trời, lá pin bật icon.
- **8–13 s:** hoàng hôn, trời cam, mặt trời lặn, icon pin thưa dần.
- **13–24 s:** 18 h 30 đến 21 h, sao hiện dần, trăng lên, đèn đường, cửa sổ, đèn xe và LED thân cây sáng. Pin lưu trữ giảm vì đèn tiêu thụ; xe qua piezo vẫn bù thêm.

Kịch bản `flood`:

- **0–9 s:** mưa to, nước dâng tới 27 cm, ngập ô piezo, tràn lên vỉa hè, xe chậm lại, đèn bật vì trời tối.
- **9–16 s:** mặt đất mờ đi để thấy hố ga, ống dẫn chảy về bể ngầm, bể dâng lên 82%. Từ giây 13,5 bơm bật.
- **16–24 s:** nước lên túi trong thân cây, đài phun chạy, mưa tạnh, đường rút nước, trời quang trở lại.

Bảng trạng thái góc trái đổi màu theo từng trạng thái.

Lệnh dựng lại video (`<kịch_bản>` là `energy`, `daynight` hoặc `flood`):

```
blender --background --factory-startup --python blender/build_anim.py --python-exit-code 1 -- <kịch_bản> <thư_mục_khung>
ffmpeg -framerate 24 -i <thư_mục_khung>/frame_%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 20 blender/renders/<tên>.mp4
```

Máy này không có `ffmpeg` trong PATH. Bản đã dùng là `ffmpeg` đi kèm gói Python `imageio-ffmpeg`.
