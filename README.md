# MiniCord — Discord-Style P2P Call & Chat

Ứng dụng gọi Voice/Video 1–2 người (P2P WebRTC), share màn hình kèm âm thanh, nhắn tin real-time (kênh chung + DM + dán ảnh), tạo tài khoản, bảng vẽ chung và cảm xúc bay.

## Điểm tối ưu cho sử dụng ổn định
- **WebRTC Perfect Negotiation + Auto ICE Restart**: Chống xung đột khi 2 người cùng bật cam/share và tự nối lại nếu Wi-Fi chập chờn.
- **Bitrate Cap + `contentHint`**: Tự giới hạn bitrate hợp lý (Cam 1.2 Mbps, Share màn hình 2.5 Mbps sắc nét) để không lag và không bóp âm thanh.
- **Chọn Mic/Cam + Chỉnh âm lượng đối phương ngay trong cuộc gọi**, phím tắt `Ctrl+M` (Mic), `Ctrl+D` (Deafen).
- **Compression Gzip + Keep-alive**: Tải web siêu nhẹ (~80 KB gzip), giữ server Render thức khi đang mở tab.
- **Lưu dữ liệu linh hoạt**: Tự dùng `db.json` (atomic write) hoặc **PostgreSQL vĩnh viễn** khi gắn `DATABASE_URL`.

## Deploy miễn phí 24/7 lên Render.com
1. Đẩy thư mục nguồn lên 1 repo **GitHub**.
2. Vào https://dashboard.render.com -> **New +** -> **Blueprint** -> chọn repo -> **Apply**.
3. Render tự đọc `render.yaml` (gói Free, tự chạy `npm run build` và `npm start`).

### Biến môi trường tùy chọn trên Render Dashboard -> Environment
- **Giữ tài khoản & lịch sử chat vĩnh viễn (không mất khi Render ngủ/redeploy):**
  - `DATABASE_URL`: Chuỗi kết nối PostgreSQL miễn phí từ [neon.tech](https://neon.tech) hoặc [supabase.com](https://supabase.com).
- **Gọi mượt xuyên 4G / mạng chặn NAT:**
  - `METERED_APP_NAME` & `METERED_API_KEY`: Lấy miễn phí tại [metered.ca](https://www.metered.ca/tools/openrelay/).
  - *(Hoặc `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`).*
