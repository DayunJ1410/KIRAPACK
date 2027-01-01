/**
 * KIRAPACK - DATA CONTRACT (Hợp đồng dữ liệu trung tâm)
 * Mọi module trong ui/, managers/, services/ bắt buộc dùng hằng số từ đây.
 */

export const APP_STATES = Object.freeze({
  LOADING: 'LOADING',
  WELCOME: 'WELCOME',     // Màn hình chào mừng (nền + logo tách lớp)
  PACKING: 'PACKING',     // Góc cận mặt bàn đóng gói 3D
  DECORATING: 'DECORATING'// Góc xoay bàn/tường 3D đặt đồ decor
});

export const ITEM_TYPES = Object.freeze({
  PHOTOCARD: 'photocard', // 3D 2 mặt (frontImage + backImage)
  SLEEVE: 'sleeve',       // 3D 2 lớp trong suốt/holo hở miệng
  TOPLOADER: 'toploader', // 3D nhựa cứng 3 viền hở miệng
  STICKER: 'sticker',     // Dán bám lên bề mặt gói hàng 3D
  MERCH: 'merch',         // Các loại merch khác (badge, keychain...)
  DECOR: 'decor'          // Vật phẩm trang trí bàn/tường 3D (.glb)
});

export const PLACEMENT_SURFACES = Object.freeze({
  DESK: 'DESK',           // Đặt trên mặt bàn (VD: pot_plant, xbox_controller)
  WALL: 'WALL'            // Treo trên mặt tường (VD: wall-mounted_cd_player)
});

export const MATERIAL_TYPES = Object.freeze({
  CLEAR: 'clear',
  HOLO: 'holo',
  TINT: 'tint'
});

// Kích thước chuẩn 3D (đơn vị quy ước theo tỷ lệ photocard 55x85mm)
export const CARD_DIMENSIONS = Object.freeze({
  CARD_WIDTH: 0.55,
  CARD_HEIGHT: 0.85,
  CARD_DEPTH: 0.006,
  SLEEVE_GAP: 0.014,
  TOPLOADER_GAP: 0.028
});

export const STORAGE_KEYS = Object.freeze({
  USER_STATE: 'kirapack_user_state_v1', // Xu, đồ decor đã mua, tọa độ 3D, tên User PFP
  IDB_NAME: 'KiraPackDB',
  IDB_VERSION: 1,
  STORE_CUSTOM_CARDS: 'customCards',    // Lưu cặp blob { id, name, frontBlob, backBlob }
  STORE_USER_AVATAR: 'userAvatar'       // Lưu blob avatar đã nén < 100KB
});

export const UPLOAD_LIMITS = Object.freeze({
  MAX_FILE_SIZE_BYTES: 3 * 1024 * 1024, // 3MB/ảnh gốc
  MAX_CUSTOM_CARDS: 20,
  ALLOWED_MIME_TYPES: ['image/png', 'image/jpeg', 'image/webp'] // Chặn tuyệt đối image/svg+xml
});

// Danh sách sự kiện chuẩn cho EventBus
export const EVENTS = Object.freeze({
  // Luồng màn hình & Camera
  ASSETS_LOADED: 'assets:loaded',
  START_CLICKED: 'welcome:start_clicked',
  STATE_CHANGED: 'app:state_changed',

  // Đóng gói 3D
  ITEM_SPAWNED: 'packing:item_spawned',
  DRAWER_ITEM_SELECTED: 'drawer:item_selected', // Chọn vật phẩm trong ngăn kéo -> áp dụng lên bàn 3D
  CARD_INSERTED: 'packing:card_inserted',
  PACKAGE_FLIPPED: 'packing:package_flipped',
  STICKER_APPLIED: 'packing:sticker_applied',
  PACKAGE_COMPLETED: 'packing:package_completed',

  // Đơn hàng, Kinh tế & Decor
  ORDER_CREATED: 'order:created',
  ORDER_SUBMITTED: 'order:submitted',
  COINS_UPDATED: 'economy:coins_updated',
  DECOR_PURCHASED: 'decor:purchased',
  DECOR_PLACED: 'decor:placed',

  // Hồ sơ & Dữ liệu
  PROFILE_UPDATED: 'profile:updated',
  CUSTOM_CARD_ADDED: 'custom:card_added',
  DATA_RESET: 'system:data_reset'
});