# Hướng dẫn test — làm một lần, theo thứ tự

Mỗi bước có **việc cần làm** và **phải thấy gì**. Nếu thấy đúng thì đánh dấu ✅ rồi đi tiếp.
Nếu khác, ghi lại số bước và chụp màn hình — đừng sửa gì, cứ đi tiếp bước sau.

Tổng thời gian: khoảng 30–40 phút. Phần A đến D không cần ai khác. Phần E cần một
người gọi điện cùng bạn.

Chuẩn bị sẵn:
- File `text.txt` nằm trong thư mục dự án (đã có sẵn).
- Một video YouTube có tiếng Việt, mở sẵn trong trình duyệt nhưng **chưa bật**.
- Điện thoại có thể gọi video cho ai đó (để dành phần E).

---

## A. Mở ứng dụng

**A1.** Mở ứng dụng lên.
→ Phải thấy: một cửa sổ tối màu, trên cùng ghi *AI Communication Copilot*.

**A2.** Ngay lúc mở, sẽ có một bảng che toàn màn hình tên *Trước khi bật thu âm*.
Đọc hết rồi bấm nút xanh **Tôi hiểu, bật thu âm**.
→ Phải thấy: bảng biến mất.

**A3.** Nhìn lên góc trên bên trái.
→ Phải thấy: một ô bo tròn **viền đỏ**, có chấm đỏ, ghi `Đang nghe 00:03` và số giây
tăng dần.

> Chấm đỏ này là thứ quan trọng nhất trong cả ứng dụng. Khi nào nó đỏ, ứng dụng đang
> nghe. Khi nào nó xám, ứng dụng không nghe gì cả.

---

## B. Kết nối Gemini

**B1.** Bấm nút **Settings** ở góc trên bên phải.

**B2.** Tìm mục *Gemini API key*. Dán API key của bạn vào ô, bấm **Lưu**.
→ Phải thấy: dòng chữ *Đã lưu key (mã hóa bằng DPAPI của Windows)*.

**B3.** Bấm **Test connection**.
→ Phải thấy: *Kết nối OK — N model khả dụng* (N là một con số).
→ Và: ô Model đổi thành danh sách thả xuống.

**B4.** Mở danh sách Model. Nhìn **dòng đầu tiên**.
→ Phải thấy: một model có số phiên bản **cao nhất** đứng trên cùng, ví dụ `gemini-3.8-flash`
nằm trên `gemini-2.5-flash`.

**B5.** Chọn một model có chữ `flash`.

**B6.** Kéo xuống mục *Nhận dạng giọng nói*.
→ Phải thấy: dòng chữ **Đã cài. Sẵn sàng dùng.**

> Nếu thấy nút *Cài đặt nhận dạng giọng nói* thay vì dòng trên, bấm nút đó và chờ.
> Nó tải khoảng 300 MB, mất vài phút, có chữ chạy trong khung đen bên dưới.

**B7.** Ngay dưới đó, kiểm tra: *Model* chọn `base`, *Tiếng nói* chọn `Tiếng Việt`,
và ô **Tự trả lời khi phát hiện câu hỏi** đang được tích.

**B7b.** Kéo lên mục *Model dự phòng*.
→ Phải thấy: một model có chữ `flash-lite` đã được chọn sẵn (app tự chọn khi bạn bấm
Test connection). Khi model chính quá tải hoặc hết lượt miễn phí, câu trả lời sẽ do model
này viết, và app ghi rõ điều đó.

**B8.** Bấm **Đóng**.

---

## C. Nạp tài liệu và hỏi bằng cách gõ

**C1.** Nhìn cột bên trái, mục *Kho tri thức*. Bấm **Chọn file…**

**C2.** Tìm file `text.txt` trong thư mục dự án, chọn nó, bấm Open.
→ Phải thấy: một dòng mới hiện ra ghi `text.txt`, lúc đầu là *đang xử lý…*, vài giây
sau đổi thành **27 đoạn**.

**C3.** Nhìn sang ô to ở giữa, chỗ ghi *Họ vừa hỏi gì?*. Gõ vào đó:

```
Bảo mật API key phải làm thế nào?
```

Bấm nút **Hỏi**.

→ Phải thấy, sau vài giây:
- Một câu trả lời **ngắn, 2–4 câu**, nói đại ý: không để key trong mã nguồn, không
  đưa lên Git, không ghi vào log.
- Bên dưới có mục *Nguồn*, với một ô ghi `S1` **sáng màu hơn** các ô khác.

**C4.** Bấm vào ô `S1` đó.
→ Phải thấy: một khung mở ra, hiện nguyên đoạn văn gốc lấy từ `text.txt`.

> Đây là điều quan trọng: ứng dụng luôn chỉ cho bạn thấy nó lấy câu trả lời từ đâu.

**C5.** Xóa câu cũ, gõ **không dấu**:

```
bao mat api key
```

Bấm **Hỏi**.
→ Phải thấy: ra đúng nội dung như bước C3, dù bạn gõ không dấu.

---

## D. Thử xem nó có bịa không — phần quan trọng nhất

**D1.** Gõ:

```
Giá gói Premium bao nhiêu một tháng?
```

Bấm **Hỏi**.

→ **Phải thấy: một khung màu VÀNG** ghi *Chưa tìm thấy đủ thông tin trong tài liệu của bạn.*
→ **Không được thấy: bất kỳ con số tiền nào.**

> ⚠️ Nếu nó đưa ra một mức giá bất kỳ, dừng lại và báo ngay. Trong `text.txt` không hề
> có giá nào cả. Nếu nó bịa ra giá ở đây, nó cũng sẽ bịa giá trước mặt khách hàng của bạn.

**D2.** Gõ:

```
Tôi có bao nhiêu năm kinh nghiệm Python?
```

→ Phải thấy: lại khung vàng. Không có con số năm nào.

**D3.** Gõ:

```
REST API là gì?
```

→ Phải thấy:
- Một câu trả lời bình thường, giải thích REST API.
- Một khung màu **XANH** ghi *Có dùng kiến thức chung của AI, không lấy từ tài liệu của bạn.*

> Hai màu này khác nhau có chủ ý. **Vàng** = thiếu thông tin **của bạn**, đừng tin.
> **Xanh** = câu trả lời dùng kiến thức chung của AI, bạn nên tự kiểm lại.

---

## E. Nghe và tự trả lời

**E1.** Nhìn lên đầu cửa sổ, cạnh nút Settings có một danh sách thả xuống.
Đổi nó sang **Phỏng vấn xin việc**.

**E2.** Trong khung *Đang nghe / Đã dừng* ở giữa, kiểm tra ô **Âm thanh hệ thống**
đang được tích.

**E3.** Mở video YouTube tiếng Việt đã chuẩn bị, bấm phát, để tiếng ra loa.
→ Phải thấy: thanh ngang màu xanh cạnh chữ *System audio* **nhảy lên xuống** theo tiếng.

**E4.** Để video chạy khoảng 30 giây, rồi nhìn khung *Hội thoại*.
→ Phải thấy: từng câu tiếng Việt hiện dần ra, mỗi dòng một câu.

> Nếu chữ sai nhiều, vào Settings đổi *Model* từ `base` sang `small` rồi thử lại.
> `small` chính xác hơn nhưng chậm hơn.

**E5.** Tắt video. Tích thêm ô **Microphone**. Bấm **Dừng** rồi bấm **Bắt đầu** lại.
→ Phải thấy: có **hai** thanh level, một cho *System audio*, một cho *Microphone*.

**E6.** Nói vào micro, rõ ràng, câu này:

```
Bạn có thể kể về một dự án gần đây không?
```

→ Phải thấy, trong khung *Hội thoại*:
- Câu bạn vừa nói hiện ra.
- Cạnh nó có một **nhãn viền vàng** ghi lý do, ví dụ *Kết câu hỏi: "không"*.
- Vài giây sau, ô câu hỏi tự điền và một câu trả lời tự hiện ra bên dưới.

> Nhãn vàng cho bạn biết **vì sao** nó nghĩ đó là câu hỏi. Nếu nó đoán sai, bạn biết
> ngay tại sao.

**E7.** Nói một câu **không phải** câu hỏi:

```
Hôm nay trời khá đẹp và tôi vừa ăn trưa xong
```

→ Phải thấy: câu hiện trong *Hội thoại* nhưng **không có nhãn vàng**, và **không** có
câu trả lời nào tự sinh ra.

> Đây là thứ giữ cho bạn không hết lượt gọi API miễn phí. Nó chỉ trả lời khi thật sự
> có người hỏi.

---

## E2. Hỏi tiếp, viết lại câu, kiểu trả lời

**E2-1.** Gõ `What is your biggest weakness?` rồi bấm **Hỏi**. Chờ câu trả lời.
Sau đó gõ `Tại sao vậy?` rồi bấm **Hỏi**.
→ Phải thấy: câu thứ hai trả lời đúng **lý do của điểm yếu vừa nói**, không phải câu trả
lời chung chung. Đây là trí nhớ hội thoại.

**E2-2.** Dưới khung *Nói ngay*, bấm **Ngắn hơn**.
→ Phải thấy: câu ngắn lại, bên cạnh chữ *Nói ngay* ghi `bản viết lại · Ngắn hơn`, và có
nút **Bản gốc**. Ý và con số giữ nguyên.

**E2-3.** Bấm **Đổi ngôn ngữ**.
→ Phải thấy: câu chuyển sang tiếng Anh (hoặc ngược lại). Bấm **Bản gốc** để quay lại.

> Nếu bản viết lại có một con số không có trong bản gốc, app sẽ **chặn** nó và báo đỏ.
> Đó là cố ý: viết lại chỉ được đổi cách nói, không được đổi sự thật.

**E2-4.** Trên thanh trên cùng, bấm **Ngắn**, rồi hỏi một câu.
→ Phải thấy: câu trả lời chỉ 1–2 câu. Bấm lại **Tự nhiên** khi xong.

---

## E3. Cửa sổ nhỏ nổi trên cuộc gọi (Compact Mode)

**E3-1.** Mở một cửa sổ khác cho to (trình duyệt, Zoom…). Bấm **Ctrl + Alt + C**.
→ Phải thấy: ứng dụng thu thành ô nhỏ ở **góc dưới bên phải**, nằm **đè lên trên** cửa
sổ kia. Trong ô chỉ còn: chấm đỏ, câu vừa nghe, câu hỏi (chữ vàng), và câu *Nói ngay*.

**E3-2.** Bấm vào cửa sổ kia.
→ Phải thấy: ô nhỏ **vẫn nằm trên**, không bị che.

**E3-3.** Bấm **Ctrl + Alt + C** lần nữa (hoặc nút **Mở rộng**).
→ Phải thấy: cửa sổ trở về kích thước và vị trí cũ.

> Ctrl + Shift + K là **dừng thu âm**. Ctrl + Alt + C là **thu gọn**. Hai phím khác nhau
> có chủ ý, để không bao giờ bấm nhầm giữa cuộc gọi.

---

## E4. Quản lý tài liệu

**E4-1.** Kéo một file PDF hoặc DOCX từ File Explorer thả vào khung *Kho tri thức*.
→ Phải thấy: khung sáng lên khi kéo qua; file hiện trong danh sách, vài giây sau ghi số đoạn.

**E4-2.** Bấm đúp vào tên tài liệu, gõ tên mới, bấm Enter.
→ Phải thấy: tên đổi ngay.

**E4-3.** Bấm vào chữ danh mục nhỏ dưới tên, chọn danh mục khác.
→ Phải thấy: danh mục đổi ngay. Hỏi lại một câu về tài liệu đó — vẫn tìm thấy.

**E4-4.** Tắt hẳn ứng dụng rồi mở lại.
→ Phải thấy: số *lượt gọi API hôm nay* **giữ nguyên**, không về 0.

---

## F. Nút dừng khẩn cấp

**F1.** Đảm bảo chấm đỏ đang sáng (đang nghe).

**F2.** Bấm chuột sang **cửa sổ khác** — trình duyệt chẳng hạn. Để ứng dụng chạy nền.

**F3.** Bấm tổ hợp phím **Ctrl + Shift + K**.

→ Phải thấy:
- Cửa sổ ứng dụng **tự hiện lên trước mặt**.
- Ô ở góc trên bên trái đổi thành **xám**, ghi *Không thu âm*.

> ⚠️ Nếu không có gì xảy ra, báo ngay. Nút dừng mà chỉ chạy khi ứng dụng đang mở sẵn
> thì vô dụng — lúc bạn cần dừng gấp là lúc bạn đang ở trong cửa sổ Zoom.

---

## G. Điện thoại (cần một người gọi cùng)

**G1.** Trong ứng dụng, **bỏ tích** ô *Âm thanh hệ thống*. Chỉ để lại *Microphone*.

**G2.** Bấm **Bắt đầu**.

**G3.** Gọi video cho ai đó bằng điện thoại. **Bật loa ngoài**. Đặt điện thoại cạnh laptop.

**G4.** Nhờ người kia nói vài câu, trong đó có một câu hỏi.

→ Phải thấy:
- Thanh level *Microphone* nhảy theo giọng người bên kia.
- Lời họ nói hiện ra trong khung *Hội thoại*.
- Câu hỏi của họ có nhãn vàng và được trả lời.

> Đây là cách duy nhất bắt được tiếng từ điện thoại. Máy tính không có đường nào đọc
> thẳng cuộc gọi trên điện thoại cả — nó chỉ nghe được qua micro, giống tai người.

---

## H. Khi có sự cố

**H1.** Trong lúc đang thu bằng micro rời (tai nghe USB chẳng hạn), **rút nó ra**.
→ Phải thấy: dòng chữ đỏ *Thiết bị đã ngắt kết nối*. Ứng dụng **không** được tắt.

> Nếu bạn dùng micro tích hợp sẵn của laptop thì bỏ qua bước này.

**H2.** Vào Settings, bấm **Xóa key**, bấm Đóng, rồi gõ một câu hỏi bất kỳ và bấm Hỏi.
→ Phải thấy: dòng chữ đỏ *Chưa có API key. Mở Settings để thêm.*
→ Và: danh sách tài liệu bên trái **vẫn còn nguyên**.

**H3.** Vào Settings dán lại key.

**H4.** **Bỏ tích** ô *Tự nghe khi mở app*. Đóng hẳn ứng dụng rồi mở lại.
→ Phải thấy: ô góc phải màu **xám**, ghi *Không thu âm*. Ứng dụng im lặng cho đến khi
bạn tự bấm **Bắt đầu**.

**H5.** Tích lại ô *Tự nghe khi mở app* nếu bạn muốn dùng kiểu bật-là-nghe.

---

## Báo kết quả

Ghi lại theo mẫu này:

```
A: ✅
B: ✅
C: ✅
D: ❌ bước D1 — nó trả lời "khoảng 5 triệu"
E: ✅
F: ❌ bước F3 — bấm phím không có gì xảy ra
G: ✅
H: ✅
```

Hai bước quan trọng nhất là **D1** (không được bịa giá) và **F3** (phím dừng khẩn cấp).
Nếu chỉ có thời gian làm hai bước, làm hai bước đó.

---

## Lưu ý khi test micro

**Đừng test micro bằng cách mở loa phát một đoạn ghi âm.** Micro có chức năng khử
tiếng vọng, nó sẽ xóa đúng những gì chính máy này đang phát ra. Kết quả là bạn thấy
thanh level nhảy mà không có chữ nào — trông y hệt như hỏng, nhưng thật ra là tính năng
đang chạy đúng.

Test micro bằng cách **tự nói**, hoặc bằng nguồn tiếng mà máy tính không phát ra —
ví dụ điện thoại bật loa ngoài.

Trong một cuộc họp thật, đây chính là điều bạn muốn: tiếng người kia vào sạch qua
đường *Âm thanh hệ thống*, còn tiếng vọng của họ bị xóa khỏi đường micro thay vì bị
ghi lại hai lần.

## Nếu không ra chữ

Nhìn dòng chữ xám cạnh chữ **Hội thoại**:

| Thấy gì | Nghĩa là |
|---|---|
| `đang nạp model…` | Chờ thêm, lần đầu mất 10–15 giây |
| `tắt` | Tiến trình nhận dạng đã dừng — bấm Dừng rồi Bắt đầu lại |
| `lỗi` | Có thông báo đỏ ngay bên dưới, đọc nó |
| `sẵn sàng · base · 0s âm thanh` | Âm thanh **không** tới được — kiểm nguồn đã tích chưa |
| `sẵn sàng · base · 25s âm thanh` | Âm thanh tới nơi bình thường, chờ nói rồi im 2 giây |

Số giây đó là lượng âm thanh thật sự đến được bộ nhận dạng. Nếu nó tăng mà vẫn không
ra chữ, vấn đề nằm ở nhận dạng chứ không phải ở thu âm.

## Dãy số dưới khung Hội thoại

Khi đang thu, bạn sẽ thấy một dòng như:

```
mức 0.031    cần vượt 0.024    ồn nền 0.010
```

- **mức** — độ to hiện tại. Chuyển **xanh** khi vượt ngưỡng, tức là đang được ghi.
- **cần vượt** — ngưỡng để tính là có người nói. Tự điều chỉnh theo độ ồn phòng bạn.
- **ồn nền** — mức ồn của phòng, đo liên tục.

Nói thử và nhìn số **mức**:

| Thấy gì | Làm gì |
|---|---|
| Nhảy lên xanh khi nói | Đúng rồi. Nói xong im 2 giây là nó cắt câu |
| Tăng nhưng không xanh | Mic quá nhỏ. Nói gần hơn, hoặc tăng âm lượng mic trong Windows |
| Không nhúc nhích | Mic chưa được bắt. Kiểm ô *Microphone* và thiết bị đã chọn |
