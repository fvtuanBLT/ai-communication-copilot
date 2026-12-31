# AI Communication Copilot

Trợ lý giao tiếp chạy local trên Windows. Nạp tài liệu của bạn vào, hỏi, nó trả lời
dựa trên đúng tài liệu đó và chỉ ra nguồn. Nó gợi ý — bạn là người nói.

Quy ước kỹ thuật và các luật bắt buộc nằm trong [CLAUDE.md](CLAUDE.md).

## Trạng thái

Cả 5 phase đã dựng xong:

1. Nạp tài liệu → hỏi → FTS5 tìm → Gemini trả lời → hiện nguồn
2. Thu âm hệ thống + microphone, chấm đỏ, phím dừng khẩn cấp
3. Nhận dạng giọng nói chạy trên máy, transcript realtime, tự phát hiện câu hỏi
4. Sáu chế độ giao tiếp
5. Đếm lượt gọi API, đóng gói installer Windows

Bản cập nhật 2026-11-17:

- **Trí nhớ hội thoại** — hỏi tiếp "Tại sao?" là nó hiểu đang nói về câu nào.
- **Viết lại câu** — Ngắn hơn · Dễ nói hơn · Trang trọng/Thân mật hơn · Thẳng/Mềm hơn ·
  Đổi ngôn ngữ · Gạch đầu dòng. Chỉ đổi cách nói; bản viết lại có số liệu lạ bị chặn.
- **Kiểu trả lời** — Tự nhiên · Ngắn · Chi tiết · Có cấu trúc.
- **Compact Mode** — `Ctrl+Alt+C`: ô nhỏ nổi trên Zoom/Meet, chỉ còn câu cần nói.
- **Model dự phòng** — model chính quá tải / treo / hết lượt miễn phí thì tự chuyển sang
  model miễn phí bạn chọn, và ghi rõ. Model treo được cho nghỉ 5 phút.
- **Kho tri thức** — kéo-thả file, đổi tên, đổi danh mục.
- **Lượt gọi API** được lưu theo ngày, không về 0 khi mở lại app.

Xem [HUONG-DAN-TEST.md](HUONG-DAN-TEST.md) để test toàn bộ theo từng bước.

## Chạy

```bash
npm install
npm run dev
```

Lần đầu: **Settings → dán Gemini API key → Test connection → chọn model**.
Lấy key miễn phí tại [aistudio.google.com](https://aistudio.google.com/apikey).

Không model ID nào được hard-code; danh sách lấy trực tiếp từ tài khoản của bạn.

### Nếu cửa sổ không mở

Terminal tích hợp của VS Code / Claude Code đặt `ELECTRON_RUN_AS_NODE=1`, khiến
Electron khởi động như Node thuần. `electron.vite.config.ts` đã xóa biến này; nếu
vẫn lỗi, chạy `npm run dev` từ PowerShell thường.

## Lệnh

| | |
|---|---|
| `npm run dev` | chạy app, hot reload |
| `npm run check` | self-check (76 test, không cần mạng, không cần API key) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | build vào `out/` |
| `npm run package` | đóng gói installer Windows vào `dist/` |

## Nhận dạng giọng nói

Chạy hoàn toàn trên máy bạn qua một tiến trình Python riêng (`stt/server.py`).
Âm thanh không rời khỏi máy và không được ghi ra đĩa.

Cần Python 3.10+ cài sẵn. Lần đầu, vào Settings bấm **Cài đặt nhận dạng giọng nói**
— nó tự tạo môi trường riêng và tải thư viện (~300 MB), không đụng Python toàn cục.

Model mặc định là `base`, chọn vì đã đo trên chính máy này: `base` chạy 3.64x realtime
ngay cả khi CPU bị chiếm, còn `small` tụt xuống 0.92x — tức là không theo kịp lời nói.
Máy mạnh hơn thì đổi sang `small` trong Settings, không cần sửa code.

## Dữ liệu của bạn nằm ở đâu

- Tài liệu + chỉ mục: `%APPDATA%/ai-communication-copilot/kb.db`
- API key: cùng thư mục, mã hóa bằng DPAPI của Windows, không nằm trong DB và không
  ghi vào log.
- Mỗi lần hỏi, chỉ **câu hỏi + các đoạn được truy xuất** rời khỏi máy. Tài liệu gốc
  thì không. Với tier miễn phí, Google có thể dùng nội dung gửi lên để cải thiện sản
  phẩm của họ.

## Cấu trúc

```
src/main/        cửa sổ · SQLite · nạp tài liệu · API key · IPC
src/preload/     contextBridge, chỉ expose các kênh khai báo trong shared/
src/shared/      types dùng chung main ↔ renderer
src/core/        retrieval · prompt · sinh câu trả lời · phát hiện câu hỏi · 6 modes
src/providers/   GeminiAdapter                            (nơi duy nhất biết Gemini)
src/renderer/    React UI · thu âm · worklet PCM
stt/server.py    tiến trình nhận dạng giọng nói (PCM vào stdin, JSON ra stdout)
```
