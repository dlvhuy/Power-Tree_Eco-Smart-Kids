# Mô hình 3D thành phố Power Tree (Blender → GLB)

Mọi vật thể được dựng bằng Python trong Blender 5.3, không dùng AI chuyển ảnh sang 3D. Kích thước và vị trí lấy từ `ref/manifest.json` và `ref/layout.json` (bản sao từ thư mục ảnh tham chiếu chung).

## Dựng lại

Chạy từ gốc repo (khoảng 10 giây):

```
blender --background --factory-startup --python blender/build_city.py --python-exit-code 1
node blender/check_glb.mjs
```

Thêm `-- --no-render` sau lệnh blender để bỏ bước render. Script ghi:

- `public/models/<id>.glb`: mỗi loại vật thể một file, cùng `city_full.glb` đã lắp theo layout
- `blender/power_tree_city.blend`: cảnh đã lắp
- `blender/renders/city_*.jpg`: ảnh 4 góc theo `camera_hints` của layout (ống kính 60 mm cho góc trước và cận cây, 42 mm cho ba góc bên để thấy cả sa bàn như ảnh tham chiếu), thêm góc cận cây `05_can_cay`; `compare_*.jpg` ghép ảnh tham chiếu bên trái, render bên phải
- `blender/renders/glb_report.json`: số tam giác và dung lượng từng GLB
- `blender/textures/*.png`: hai texture 256 px tạo bằng code (ô pin mặt trời, gạch lát vỉa hè)

| File | Vai trò |
|---|---|
| `build_lib.py` | Dựng lưới (box, lathe, tube…), vật liệu, xuất GLB, đếm tam giác |
| `build_objects.py` | Cây năng lượng, đài phun, bể ngầm, bơm, cống, ống thoát |
| `build_props.py` | Đường, vạch qua đường, vỉa hè, ô piezo, đèn, cây ven đường, bồn hoa, ghế, dải phân cách, nền sa bàn |
| `build_buildings.py` | Nhà `building_a/b/c`, biển `fpt_sign` |
| `build_vehicles.py` | Xe `car_sedan/hatchback/suv`, người đi bộ |
| `build_render.py` | Ánh sáng ấm và render kiểm tra |
| `build_city.py` | Chạy toàn bộ: xuất từng vật thể, lắp cảnh, xuất, lưu, render |
| `check_glb.mjs` | Đọc header và JSON của GLB, kiểm tên node và vật liệu, đếm tam giác |

## Quy ước

- Đơn vị mét. glTF Y-up; trục đường là Z; +Z hướng về người xem ảnh trước; gốc cây lớn tại (0,0,0); mặt nhựa đường ở y = 0.
- Mặt trước mỗi vật thể quay về +Z. `rot_y_deg` của layout là `rotation.y` của three.js.
- Gốc tọa độ ở đáy giữa vật, trừ các trường hợp sau:
  - `road_segment`: gốc ở **mặt** nhựa đường, khối nhựa dày 5 cm nằm dưới, để khớp layout (y = 0 là mặt đường, ô piezo đặt ở y = −0.03).
  - `storm_drain`: gốc ở mặt song chắn, hố ga bê tông sâu 1.2 m nằm dưới (layout cho ống thoát rời hố ở y = −1.0, sâu hơn 0.6 m của manifest).
  - `drain_pipe_NN`: gốc ở trung điểm ống, dựng đúng từ `start` tới `end` của layout.
  - `car_NN`: gốc ở tâm hình chiếu xe trên mặt đường.
  - `power_tree`: gốc ở tâm chân cây trên mặt đường; `pipe_up` kéo xuống tới bơm ở y = −2.5.
- Vật liệu Principled đơn giản (màu, roughness, emissive qua `KHR_materials_emissive_strength`). Vật trong suốt dùng `alphaMode: BLEND`, không dùng transmission để chạy nhẹ trên máy không card rời. Không nén Draco/meshopt, nên không cần thêm bộ giải mã khi chạy offline.

## Node cho hoạt ảnh

| Node | Ghi chú |
|---|---|
| `tree_trunk` | Thân dáng bình: 16 nhánh gỗ vàng uốn lượn (chân xòe, bụng phình giữ túi nước, cổ thắt ở y ≈ 6.4, loe ra 10 nhánh đỡ tán), 3 đai đồng và lõi tối phía sau. Các nhánh ở mặt trước (±40°) để hở từ y 0.9 tới 6.1 để thấy túi nước và ống |
| `tree_led_strips` | Dải LED vàng (`mat_trunk_light`) chạy dọc mọi nhánh thân và nhánh tán; UV v chạy từ gốc lên ngọn để làm hiệu ứng sáng chạy lên |
| `tree_canopy` | Tán lá gồm 23 cụm lá to (vòng ngoài bán kính ≈ 4.4 m), gốc vẫn ở y = 8 nhưng lá nằm từ y ≈ 9 tới 13.6; `solar_leaf_*` và `mist_nozzle_*` là con của nó nên đi theo khi tán đung đưa |
| `solar_leaf_01..12` | Tấm 2.9 × 1.6 m, gốc ở tâm tấm; `rot_y_deg`, `tilt_deg` lấy từ layout (mũi lá hướng ra ngoài và chúc xuống theo `tilt_deg`). Vị trí lệch layout để nằm ở rìa tán rộng hơn: vòng ngoài đẩy ra ×1.3 và hạ 0.3 m, vòng trong ×1.15 và nâng 0.25 m |
| `water_bag_L`, `water_bag_R` | Khối nước, gốc ở đáy túi (y = 3.0): chỉnh `scale.y` từ 0 đến 1 để đổi mực nước. Vỏ trong suốt và dây buộc nằm riêng ở `water_bag_*_shell` |
| `pipe_up` | Ống đứng từ y = −2.5 tới 9, UV v dọc theo ống để làm dòng chảy. Thêm `pipe_down` (nhánh chữ T đổ xuống đài phun, UV v chạy từ thân ra bể), `pipe_arrows` và `pipe_fittings` (khớp đồng) |
| `mist_nozzle_01..06` | Gốc ở đầu vòi, phun xuống. Con `mist_spray_01..06`: nón sương trong mờ (`mat_mist`), gốc ở đầu vòi, bật/tắt hoặc `scale` để làm nhịp phun. `mist_pipes`: ống cấp từ đỉnh `pipe_up` ra từng vòi |
| `fountain_water` | Gốc ở đáy bể: `scale.y` là mực nước. `fountain_jet_01..03` có gốc ở chân tia: `scale.y` là độ cao tia. Còn có `fountain_stream` |
| `tank_water` | Nước bể ngầm, gốc ở sàn trong bể: `scale.y` là mực nước. Bể bê tông bỏ thành trước (+Z) để thấy nước như mặt cắt `05_mat_cat` |
| `piezo_cable_01..08` | Chỉ có trong `city_full`: dây vàng ngầm (y ≈ −0.35 tới −0.6) từ mỗi cụm piezo về chân cây, `mat_piezo_cable`, UV v chạy 0 → 1 về phía cây để làm xung điện |
| `water_pump` / `pump_light` | Bơm và đèn báo (`mat_pump_light`) |
| `lamp_head_01..16` | Chụp đèn, mặt kính dùng `mat_lamp_light` |
| `piezo_tile_01..48` | Dùng chung `mat_piezo_glow`; muốn từng ô sáng riêng thì web clone vật liệu |
| `building_window_01..06` | Kính sáng của mỗi tòa nhà (cửa kính lớn các tầng, cửa ra vào), `mat_window_light` |
| `fpt_sign` | Biển 4.9 × 1.9 m ở tầng 2 mặt nhà `building_a` hướng ra đường. `city_full` có thêm `fpt_sign_02`, biển vẫy (scale 0.65) vuông góc mặt nhà ở y 4.2, z 6 để nhìn thấy từ góc trước dọc đường |
| `car_01..07` | Con: `car_NN_body`, `car_NN_wheel_fl/fr/rl/rr` (gốc ở trục bánh, quay quanh trục X) |
| `drain_pipe_01..04_flow` | Lõi phát sáng trong ống thoát, UV dọc ống |
| `pedestrian_01..10` | Tượng người đứng yên |

## Ngân sách

`city_full.glb`: 95 346 tam giác, 4,3 MB. Số liệu từng file nằm trong `renders/glb_report.json`.
