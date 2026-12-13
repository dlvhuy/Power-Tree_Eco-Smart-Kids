# Ảnh tham chiếu và danh sách vật thể — thành phố Power Tree

Thư mục chung cho phiên dựng Blender và phiên cảnh three.js. Ảnh AI tạo bằng Codex CLI (công cụ tạo ảnh có sẵn), dùng ảnh mẫu và `01_truoc.png` làm ảnh tham chiếu phong cách.

**Kích thước và vị trí lấy từ `manifest.json` / `layout.json`.** Ảnh chỉ để lấy hình dáng, màu và chi tiết; tỉ lệ trong ảnh AI có thể lệch.

## File chung

| File | Nội dung |
|---|---|
| `manifest.json` | 23 vật thể (30 id kể cả 7 phần của `power_tree`): tên tiếng Việt, số lượng, kích thước mét `[x, y, z]`, màu/vật liệu, phần cần hoạt ảnh. |
| `layout.json` | 190 bản sao trong cảnh: `pos` [x, y, z] mét, `rot_y_deg`, mặt cắt ngang đường (`cross_section_x`), gợi ý camera 4 góc. Gốc ở gốc cây lớn, y lên, z dọc đường, +z về phía ảnh trước, +x bên phải ảnh trước. |

## Ảnh toàn cảnh (`../reference/`)

| File | Nội dung |
|---|---|
| `00_anh_mau_goc.webp` / `.png` | Ảnh mẫu của người dùng (có nét vẽ tay đỏ — không dựng theo nét đỏ). |
| `00_anh_mau_da_tay_net_do.png` | Ảnh mẫu đã tẩy nét đỏ bằng inpaint (còn vệt mờ chỗ nét cũ). |
| `01_truoc.png` | Phía trước (như ảnh mẫu), góc cao ~35°: có ô piezo phát sáng trên mọi làn, vòi phun sương dưới tán, song chắn cống ở mép đường. |
| `02_phai.png` | Từ bên phải (+x): đường chạy ngang ảnh, bể phun bên trái thân cây, dãy nhà có biển FPT phía bên kia đường. |
| `03_sau.png` | Từ phía sau (−z): biển FPT ở bên phải ảnh, bể phun bị thân che. |
| `04_trai.png` | Từ bên trái (−x): bể phun bên phải thân, nhà FPT ở cuối dãy gần camera (thấy lưng). |
| `05_mat_cat.png` | Mặt cắt ngang qua thân cây: bể ngầm bê tông, bơm chìm, ống đứng lên thân → túi nước → vòi sương, ống tràn xuống đài phun, cống + ống PVC dốc về bể, dây piezo về cây. |

## Ảnh từng vật thể (`<id>/`)

- `views.png` — tấm 4 góc nền trắng (FRONT, RIGHT, BACK, LEFT; nhãn dưới mỗi góc). `power_tree` xếp lưới 2×2, còn lại xếp một hàng.
- `crop_ref.png` — vùng cắt từ ảnh mẫu đã tẩy nét đỏ (chỉ góc trước), có cho 23 id.

| id | views | crop_ref | Ghi chú |
|---|---|---|---|
| power_tree | ✓ | ✓ | Tán trong ảnh chỉ rộng ~2.2 lần thân; dựng theo manifest (tán 12 m, thân 3.4 m) và ảnh 01. |
| power_tree_trunk | ✓ | ✓ | Ảnh có đai đồng ở đỉnh và chân; ảnh cảnh có đai ở eo — dùng cả hai. |
| power_tree_led_strip | ✓ | — | |
| power_tree_canopy | ✓ | ✓ | |
| power_tree_solar_leaf | ✓ | ✓ | Mặt sau màu xanh lá nhạt, có giá đỡ. |
| power_tree_water_bag | ✓ | ✓ | |
| power_tree_pipe | ✓ | ✓ | Có chạc chữ T gần chân (nhánh đổ xuống đài phun). |
| power_tree_mist_nozzle | ✓ | — | |
| fountain_basin | ✓ | ✓ | |
| median_strip | ✓ | ✓ | Ảnh là đoạn ngắn có mũi bo; kéo dài theo manifest (50 m). |
| underground_tank | ✓ | — | Mặt trước là mặt cắt thấy nước. |
| water_pump | ✓ | — | Ảnh là bơm cạn; ảnh 05 là bơm chìm xanh — chọn một. |
| storm_drain | ✓ | — | Hố ga + song chắn, ống ra bên phải. |
| drain_pipe | ✓ | — | Ảnh vẽ đứng; trong cảnh ống nằm ngang (xem `start`/`end` trong layout). |
| piezo_tile | ✓ | — | |
| street_lamp | ✓ | ✓ | |
| road_segment | ✓ | ✓ | |
| crosswalk | ✓ | ✓ | |
| sidewalk | ✓ | ✓ | |
| building_a | ✓ | ✓ | Nhà có biển FPT. |
| fpt_sign | ✓ | ✓ | |
| building_b | ✓ | ✓ | crop_ref có vệt mờ từ nét đỏ đã tẩy. Ảnh hẹp hơn manifest. |
| building_c | ✓ | ✓ | Ảnh hẹp hơn manifest. |
| roadside_tree | ✓ | ✓ | |
| shrub_flower | ✓ | ✓ | |
| bench | ✓ | ✓ | |
| car_sedan | ✓ | ✓ | Ảnh màu trắng; biến thể cam theo layout. |
| car_hatchback | ✓ | ✓ | Ảnh màu đỏ; biến thể xanh theo layout. |
| car_suv | ✓ | ✓ | Ảnh màu trắng; biến thể vàng theo layout. |
| pedestrian | ✓ | ✓ | Bé trai áo cam đỏ đeo ba lô; biến thể khác trong layout đổi màu áo. |

`DONE` có nghĩa là toàn bộ file trên đã ghi xong.
