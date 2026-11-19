# ✨ KIRAPACK — Photocard & Merch Packing Simulator

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla_JS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Architecture](https://img.shields.io/badge/Architecture-MVC_%7C_ES6_Modules-blueviolet?style=for-the-badge)

---

## 📖 Giới thiệu

**KIRAPACK** là một ứng dụng Web mô phỏng trải nghiệm đóng gói photocard và merch (*Packing Simulator*) ngay trên trình duyệt. Lấy cảm hứng từ văn hóa sưu tầm và trao đổi merch, ứng dụng mang đến một không gian bàn làm việc góc nhìn chính diện (tỷ lệ 16:9), nơi người dùng có thể tự tay lựa chọn phụ kiện bảo vệ, trang trí gói hàng và hoàn thành các đơn đặt hàng từ khách ảo.

Dự án được xây dựng hoàn toàn bằng **HTML5, CSS3 và Vanilla JavaScript (ES6 Modules)** không phụ thuộc vào framework bên ngoài, tập trung vào việc tối ưu hóa thao tác kéo-thả mượt mà, quản lý cấu trúc lớp hiển thị (*Layering*) chính xác và tổ chức mã nguồn theo chuẩn kiến trúc phần mềm hiện đại.

---

## 🌟 Tính năng nổi bật

* **Kéo-thả & Xếp lớp phụ kiện bảo vệ (Drag & Drop Layering):**
  * Cơ chế tương tác trực quan sử dụng `Pointer Events`, hỗ trợ đồng bộ cả chuột (Desktop) và cảm ứng (Tablet).
  * Quản lý chặt chẽ thứ tự đè lớp (`z-index`) theo đúng quy trình đóng gói thực tế: **Photocard $\rightarrow$ Sleeve Holo $\rightarrow$ Toploader $\rightarrow$ Bìa Carton / Băng dính Washi $\rightarrow$ Sticker trang trí**.
* **Tự tải ảnh cá nhân (Custom Photocard Upload):**
  * Cho phép người dùng tải hình ảnh từ thiết bị cá nhân để biến thành photocard trong game.
  * Xử lý tự động cắt khung theo tỷ lệ chuẩn, bo góc và nén dung lượng bằng HTML5 Canvas trước khi lưu trữ cục bộ.
* **Chế độ nhận đơn hàng (Order Mode) & Hệ thống Kinh tế:**
  * Nhận thông báo tin nhắn đặt hàng qua giao diện điện thoại pop-up với các yêu cầu ngẫu nhiên (loại card, mẫu sleeve, số lượng sticker...).
  * Hệ thống tự động kiểm định gói hàng (*Validation*) để trao thưởng tiền xu khi hoàn thành đúng yêu cầu.
* **Cửa hàng & Trang trí bàn làm việc (Desk Decor):**
  * Dùng tiền xu tích lũy để mở khóa các vật phẩm decor (pegboard, kệ mini, đèn bàn, standee...) và ghim cố định lên các khu vực trống trên mặt bàn.
  * Tự động lưu tiến trình người chơi (số dư xu, vật phẩm đã mở khóa và tọa độ decor) ngay trên trình duyệt.

---

## 🏗️ Kiến trúc & Design Patterns

Dự án áp dụng **Kiến trúc phân lớp (Layered Architecture)** theo mô hình **MVC (Models - Views - Controllers)** kết hợp với các **Design Patterns** cốt lõi nhằm giảm thiểu sự phụ thuộc chéo (*Loose Coupling*) và dễ dàng mở rộng tính năng:

### 1. Kiến trúc MVC (Models - Views - Controllers)
* **Models (`js/models/`):** Định nghĩa cấu trúc dữ liệu, trạng thái gói hàng, quy tắc xếp lớp (`z-index`), thông tin đơn hàng và số dư tiền xu. Hoàn toàn độc lập với giao diện DOM.
* **Views (`js/views/`):** Chịu trách nhiệm render giao diện mặt bàn, ngăn kéo vật phẩm, pop-up điện thoại và cửa hàng dựa trên dữ liệu từ Model.
* **Controllers (`js/controllers/`):** Đóng vai trò điều phối trung tâm, tiếp nhận tương tác người dùng (kéo-thả, nhấn nút mua đồ, giao đơn), xử lý nghiệp vụ và cập nhật lại Model/View.

### 2. Design Patterns áp dụng
* **Observer Pattern (Event Bus):**
  * Thiết lập một kênh giao tiếp sự kiện trung tâm (`EventBus`). Khi có thay đổi trạng thái (ví dụ: hoàn thành đơn hàng, dán sticker, mua đồ decor), Controller chỉ cần phát đi sự kiện (*emit*). Các module liên quan như UI hiển thị tiền xu, trình phát âm thanh SFX và hệ thống lưu trữ sẽ tự động lắng nghe (*subscribe*) và phản hồi độc lập mà không cần gọi hàm trực tiếp lẫn nhau.
* **Decorator Pattern:**
  * Mô hình hóa quá trình bọc nhiều lớp phụ kiện quanh một chiếc photocard gốc. Mỗi lớp phụ kiện được thêm vào (*Sleeve Holo*, *Toploader*, *Bìa Carton*, *Washi Tape*, *Sticker*) sẽ "bọc" (*wrap*) đối tượng hiện tại để mở rộng thuộc tính bảo vệ, thẩm mỹ và cập nhật trạng thái gói hàng một cách linh hoạt, giúp bộ kiểm tra đơn hàng (*Order Validation*) dễ dàng truy xuất đầy đủ các lớp đã đóng gói.

---

## 📁 Cấu trúc thư mục

```text
kirapack/
├── index.html                  # Điểm khởi chạy giao diện chính (Layout 16:9)
├── .gitignore                  # Cấu hình loại trừ file tạm, IDE và biến môi trường
├── README.md                   # Tài liệu hướng dẫn dự án
│
├── assets/                     # Tài nguyên đa phương tiện (Hình ảnh WebP/PNG & Âm thanh)
│   ├── images/                 # Mặt bàn, photocard, sleeve, toploader, sticker, decor
│   └── audio/                  # Hiệu ứng âm thanh ASMR/SFX (sột soạt, dán sticker, thông báo)
│
├── css/                        # Tập tin định kiểu giao diện
│   ├── main.css                # Biến CSS toàn cục, Reset & Responsive layout
│   ├── workspace.css           # Khu vực bàn làm việc, ngăn kéo & hiệu ứng kéo-thả
│   └── modals.css              # Giao diện điện thoại đơn hàng & cửa hàng Desk Decor
│
├── data/                       # Dữ liệu cấu hình tĩnh (JSON)
│   └── itemsCatalog.json       # Danh mục vật phẩm (ID, loại, đường dẫn ảnh, giá xu)
│
└── js/                         # Mã nguồn JavaScript (ES6 Modules)
    ├── main.js                 # Khởi tạo ứng dụng và kết nối các tầng kiến trúc
    ├── core/                   # Hạ tầng dùng chung (EventBus.js, Constants.js)
    ├── models/                 # Các lớp thực thể & dữ liệu (Photocard, Packaging, Order...)
    ├── views/                  # Quản lý hiển thị DOM/Canvas (WorkspaceView, PhoneView, ShopView)
    ├── controllers/            # Điều phối nghiệp vụ (DragDropController, OrderController, EconomyController)
    └── services/               # Giao tiếp Browser APIs (LocalStorage/IndexedDB, ImageProcessor, Audio)
```

---

## 🚀 Hướng dẫn chạy thử trên máy (Local Setup)

> **Lưu ý quan trọng:** Do dự án sử dụng **ES6 Modules** (`<script type="module">`) và nạp dữ liệu từ file JSON cục bộ, trình duyệt sẽ chặn nếu bạn mở trực tiếp file `index.html` qua giao thức `file:///` (lỗi CORS). Bạn cần chạy dự án thông qua một máy chủ cục bộ (Local Server) như **VS Code Live Server**.

### Yêu cầu chuẩn bị
* Trình duyệt web hiện đại (Chrome, Edge, Firefox hoặc Safari).
* [Visual Studio Code (VS Code)](https://code.visualstudio.com/).
* Extension **Live Server** (tác giả *Ritwick Dey*) cài đặt trên VS Code.

### Các bước thực hiện

1. **Clone dự án về máy:**
   Mở Terminal / Command Prompt và chạy lệnh sau:
   ```bash
   git clone [https://github.com/](https://github.com/)<ten-tai-khoan-cua-ban>/kirapack.git
   ```

2. **Mở thư mục dự án bằng VS Code:**
   ```bash
   cd kirapack
   code .
   ```

3. **Cài đặt Live Server (nếu chưa có):**
   * Trong VS Code, nhấn tổ hợp phím `Ctrl + Shift + X` (Windows) hoặc `Cmd + Shift + X` (macOS) để mở mục **Extensions**.
   * Tìm kiếm từ khóa **Live Server** và nhấn **Install**.

4. **Khởi chạy ứng dụng:**
   * Mở file `index.html` trong thanh Explorer bên trái.
   * Nhấn chuột phải vào vùng soạn thảo và chọn **"Open with Live Server"** (hoặc nhấn vào nút **Go Live** ở góc dưới cùng bên phải thanh trạng thái VS Code).
   * Trình duyệt sẽ tự động mở ứng dụng tại địa chỉ mặc định: `http://127.0.0.1:5500/index.html`.