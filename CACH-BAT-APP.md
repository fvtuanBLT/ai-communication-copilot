# Cách tự bật ứng dụng

Có ba cách. Cách 1 là cách bạn nên dùng hằng ngày.

---

## Cách 1 — Cài đặt như một phần mềm bình thường (nên dùng)

1. Mở thư mục `dist` trong thư mục dự án.
2. Bấm đúp vào **`AI Communication Copilot Setup 0.1.0.exe`**.
3. Windows có thể hiện cảnh báo *"Windows protected your PC"* — đây là vì phần mềm
   chưa mua chứng chỉ ký số, không phải vì nó nguy hiểm. Bấm **More info** →
   **Run anyway**.
4. Chọn thư mục cài rồi bấm Install.

Sau đó bật bằng **Start Menu → gõ "AI Communication"**, hoặc ghim vào thanh taskbar
cho tiện. Không cần terminal, không cần tôi, không cần gì khác.

---

## Cách 2 — Chạy thẳng không cài

Vào `dist\win-unpacked\` rồi bấm đúp **`AI Communication Copilot.exe`**.

Dùng được ngay, nhưng không có shortcut trong Start Menu. Tiện khi muốn thử nhanh.

---

## Cách 3 — Chế độ lập trình

Chỉ dùng khi đang sửa code. Mở **PowerShell** (không phải terminal trong VS Code),
rồi:

```powershell
cd "E:\Desktop-cu\AI COMMUNICATION COPILOT"
npm run dev
```

Đóng cửa sổ ứng dụng là dev server tự tắt. Muốn tắt bằng bàn phím thì bấm `Ctrl+C`
trong PowerShell.

---

## Dữ liệu dùng chung giữa cả ba cách

Cài đặt, tài liệu, API key và phần nhận dạng giọng nói đều nằm ở một chỗ:

```
%APPDATA%\ai-communication-copilot\
```

Nghĩa là bật bằng cách nào cũng thấy đúng tài liệu và đúng API key đã nhập. Cài bản
installer **không** làm mất những gì bạn đã nạp.

---

## Nếu lỡ có hai bản đang chạy cùng lúc

Hai bản cùng mở sẽ tranh nhau thư mục dữ liệu và bản mở sau thường tự thoát. Đóng bớt
đi một bản. Muốn chắc chắn dọn sạch, mở PowerShell:

```powershell
Stop-Process -Name 'AI Communication Copilot' -Force -ErrorAction SilentlyContinue
Stop-Process -Name electron -Force -ErrorAction SilentlyContinue
Stop-Process -Name python -Force -ErrorAction SilentlyContinue
```

(`python` ở đây là tiến trình nhận dạng giọng nói của ứng dụng.)

---

## Build lại sau khi sửa code

```powershell
npm run package
```

Installer mới sẽ nằm trong `dist`. Cài đè lên bản cũ, dữ liệu vẫn giữ nguyên.
