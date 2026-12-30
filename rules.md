# KIRAPACK - Project Rules

## 1. Công nghệ & Cấu trúc thư mục hiện có
- Chỉ dùng HTML5, CSS3, Vanilla JS (ES6 Modules) và Three.js (Import Map CDN). KHÔNG dùng framework (React, Vue, Tailwind).
- Tôn trọng tuyệt đối tên thư mục/file đang có trong workspace:
  - Model 3D: `assets/model/` (số ít) và `assets/model/decor/`
  - CSS: `css/main.css`, `css/animation.css` (số ít), `css/workspace.css`, `css/phone-modal.css`
  - UI Views: `js/ui/DrawerView.js`, `PhoneView.js`, `ShopView.js`, `WorkSpaceView.js`

## 2. Kiến trúc MVC & Giao tiếp
- `js/ui/`: Chỉ render DOM và phát/nhận sự kiện qua `EventBus`. TUYỆT ĐỐI không viết logic tính xu, chấm đơn hàng hay gọi Storage tại đây.
- `js/managers/`: Chứa toàn bộ logic game và Three.js 3D. Không thao tác trực tiếp vào DOM của HUD ngoài vùng canvas.
- `js/services/`: Chứa `StorageService.js`, `ImageProcessor.js`, `AudioService.js`, `SnapshotService.js`.
- Mọi tên sự kiện, loại vật phẩm, khóa lưu trữ phải import từ `js/core/Constants.js`. Không viết cứng chuỗi (magic strings).

## 3. Lưu trữ cục bộ (V1) & Mở rộng Cloud (V2)
- KHÔNG gọi `localStorage` hoặc `indexedDB` ở bất kỳ file nào ngoài `js/services/StorageService.js`.
- Toàn bộ hàm trong `StorageService.js` BẮT BUỘC viết dạng `async` (trả về Promise) để V2 nâng cấp Cloud không phải sửa code các manager.
- Luôn bọc `try/catch` khi gọi `JSON.parse()` kèm giá trị mặc định an toàn.

## 4. Bảo mật & An toàn dữ liệu (Bắt buộc)
- Chống XSS: KHÔNG dùng `innerHTML` cho dữ liệu người dùng nhập hoặc đọc từ Storage (tên User PFP, tên card custom). BẮT BUỘC dùng `textContent`.
- Chống EXIF & file độc hại: Ảnh tự upload trong `ImageProcessor.js` chỉ chấp nhận `image/png`, `image/jpeg`, `image/webp` (chặn tuyệt đối `image/svg+xml`) và phải vẽ lại qua HTML5 `<canvas>` (`toBlob`) để xóa sạch EXIF.
- Chống Clickjacking: Giữ nguyên cấu hình `X-Frame-Options: DENY` và `frame-ancestors 'none'` trong `vercel.json`.

## 5. Đồ họa 3D & Thẩm mỹ UI
- Photocard (2 mặt front/back), Sleeve và Toploader dựng thủ tục 3D trực tiếp trong Three.js (không dùng ảnh phẳng 2D) để trượt lồng theo trục Y và lật 180°.
- Vật liệu kính trong suốt dùng `MeshPhysicalMaterial` (`opacity` + `clearcoat`), tránh dùng `transmission` nặng GPU. Luôn gọi `.dispose()` khi xóa texture card custom.
- Bảng màu pastel chủ đạo:
  - Sky Pastel: `#C8E4FF`
  - Pink Logo: `#FF94B8`
  - Soft Pink: `#FFD1E1`
  - Cream Star: `#FFF5C2`
  - Cloud White: `#FFFFFF`
  - Text Main: `#5A4A6A`