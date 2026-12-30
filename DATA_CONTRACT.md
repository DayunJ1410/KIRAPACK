# KIRAPACK - Data Contract

## 1. Tài nguyên hiện có & Quy ước đường dẫn
- Bàn 3D: `assets/model/desk.glb`
- Decor đặt bàn (`DESK`):
  - `assets/model/decor/pot_plant_with_succulent.glb`
  - `assets/model/decor/xbox_controller_white.glb`
- Decor treo tường (`WALL`):
  - `assets/model/decor/wall-mounted_cd_player.glb`
- Màn hình Chào mừng (tách 2 lớp riêng):
  - Nền bìa: `assets/images/ui/welcome_bg.*`
  - Logo + vé Idol tách nền: `assets/images/ui/welcome_logo.*`
- Photocard 2 mặt: `assets/images/photocard/front/` và `assets/images/photocard/back/`
- Khác: `assets/images/textures/`, `assets/images/stickers/`, `assets/images/merch/`, `assets/images/decor/`, `assets/audio/`

## 2. Cấu trúc dữ liệu (Schemas)
- **Photocard (`itemsCatalog.json`):**
  `{ id, name, type: "photocard", frontImage, backImage }`
- **Custom Photocard (IndexedDB `customCards`):**
  `{ id, name, frontBlob, backBlob, createdAt }` (tỷ lệ cắt 55x85mm)
- **Sleeve / Toploader 3D (`itemsCatalog.json`):**
  `{ id, name, type: "sleeve" | "toploader", materialType: "clear" | "holo" | "tint", color, dimensions: { width, height, gap }, price }`
- **Sticker / Merch (`itemsCatalog.json`):**
  `{ id, name, type: "sticker" | "merch", category, image, price }`
- **Decor (`itemsCatalog.json`):**
  `{ id, name, type: "decor", modelPath, thumbnail, price, placementSurface: "DESK" | "WALL" }`
- **Trạng thái người chơi (LocalStorage `kirapack_user_state_v1`):**
  ```json
  {
    "profile": { "name": "Kira Fan", "avatarType": "default", "avatarId": "avatar_01" },
    "coins": 100,
    "unlockedDecor": [],
    "placedDecor": [
      { "id": "decor_01", "surface": "DESK", "position": { "x": 0, "y": 0, "z": 0 }, "rotationY": 0 }
    ]
  }