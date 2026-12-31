/**
 * UI text. English lives in the code as the key; Vietnamese lives here.
 * `t()` only accepts keys of this table, so a string without a translation is
 * a type error, not something found on screen later.
 *
 * Prompts and question-detection word lists are not UI text and stay where
 * they are: changing their language changes what the app does.
 */
export type Lang = 'en' | 'vi'

const VI = {
  // header
  'Listening {time}': 'Đang nghe {time}',
  'Not listening': 'Không thu âm',
  'Conversation mode': 'Chế độ giao tiếp',
  'Answer style': 'Kiểu trả lời',
  'Model in use': 'Model đang dùng',
  'no model selected': 'chưa chọn model',
  'Small window floating above the call ({key})': 'Cửa sổ nhỏ nổi trên cuộc gọi ({key})',
  Expand: 'Mở rộng',
  Compact: 'Thu gọn',
  Settings: 'Cài đặt',
  'Version {version} is ready.': 'Bản {version} đã sẵn sàng.',
  'Restart to update': 'Khởi động lại để cập nhật',
  'Stop listening before updating': 'Dừng nghe trước khi cập nhật',

  // ask + answers
  'What did they just ask? ({key} to send)': 'Họ vừa hỏi gì? ({key} để gửi)',
  'Thinking…': 'Đang nghĩ…',
  Ask: 'Hỏi',
  Answers: 'Câu trả lời',
  '{n} API calls today': '{n} lượt gọi API hôm nay',
  'Clear all': 'Xóa hết',
  'Suggestions appear here when someone asks a question.':
    'Gợi ý sẽ hiện ở đây khi có người đặt câu hỏi.',
  'is overloaded or unreachable': 'đang quá tải hoặc mất kết nối',
  'did not respond in time': 'không phản hồi kịp',
  'has used up today’s free quota': 'đã hết hạn mức miễn phí hôm nay',
  '{from} {why}. The fallback model {model} answered this one.':
    '{from} {why}. Câu này do model dự phòng {model} trả lời.',
  Copied: 'Đã chép',
  Copy: 'Chép',
  'writing…': 'đang soạn…',
  '{s}s to first word': '{s}s đầu',
  'Your documents do not have enough information for this.':
    'Chưa tìm thấy đủ thông tin trong tài liệu của bạn.',
  'Say this': 'Nói ngay',
  'rewritten · {label}': 'bản viết lại · {label}',
  'from your documents only': 'chỉ từ tài liệu của bạn',
  Original: 'Bản gốc',
  'Rewrite the answer': 'Viết lại câu trả lời',
  'Rewriting…': 'Đang viết…',
  'More detail': 'Mở rộng',
  'broader context': 'rộng hơn về chủ đề',
  'Includes the AI’s general knowledge, not from your documents.':
    'Có dùng kiến thức chung của AI, không lấy từ tài liệu của bạn.',
  'part {n}': 'đoạn {n}',

  // answer styles and rewrites
  Natural: 'Tự nhiên',
  Short: 'Ngắn',
  Detailed: 'Chi tiết',
  Structured: 'Có cấu trúc',
  Shorter: 'Ngắn hơn',
  'Easier to say': 'Dễ nói hơn',
  'More formal': 'Trang trọng hơn',
  'More casual': 'Thân mật hơn',
  'More direct': 'Thẳng hơn',
  Softer: 'Mềm hơn',
  'Switch language': 'Đổi ngôn ngữ',
  'Bullet points': 'Gạch đầu dòng',

  // modes
  'General conversation': 'Giao tiếp chung',
  'Job interview': 'Phỏng vấn xin việc',
  'Business partner': 'Đối tác kinh doanh',
  'Customer support': 'Chăm sóc khách hàng',
  'Online meeting': 'Họp trực tuyến',
  'Language practice': 'Luyện ngoại ngữ',

  // capture
  Listening: 'Đang nghe',
  Stopped: 'Đã dừng',
  Stop: 'Dừng',
  Start: 'Bắt đầu',
  '{key} stops instantly': '{key} để dừng ngay',
  'System audio': 'Âm thanh hệ thống',
  Microphone: 'Microphone',
  'Listen when the app opens': 'Tự nghe khi mở app',
  'Default device': 'Thiết bị mặc định',
  'Audio is transcribed on this computer and never saved. When a question is detected, its text, the recent transcript and matching document excerpts are sent to Gemini.':
    'Âm thanh được chuyển thành chữ ngay trên máy và không lưu lại. Khi phát hiện câu hỏi, phần chữ của câu hỏi, hội thoại gần nhất và các đoạn tài liệu liên quan được gửi tới Gemini.',
  'Unnamed device': 'Thiết bị không tên',
  'No audio source selected.': 'Chưa chọn nguồn âm thanh nào.',
  'Could not open any audio source.': 'Không mở được nguồn âm thanh nào.',
  'the source returned no audio track': 'nguồn không trả về track âm thanh nào',
  'Device disconnected.': 'Thiết bị đã ngắt kết nối.',
  'permission denied': 'bị từ chối quyền truy cập',
  'device not found': 'không tìm thấy thiết bị',
  'device is in use by another app': 'thiết bị đang bị ứng dụng khác chiếm',
  'no audio is coming through. On macOS, allow this app under System Settings → Privacy & Security → Screen & System Audio Recording, then reopen it':
    'không có âm thanh đi qua. Trên macOS, hãy cho phép ứng dụng này trong System Settings → Privacy & Security → Screen & System Audio Recording, rồi mở lại',

  // consent
  'Before you turn on listening': 'Trước khi bật thu âm',
  'The app listens to the sound playing on this computer, to the microphone you choose, or both, so it can suggest answers.':
    'Ứng dụng sẽ nghe âm thanh phát ra từ máy này, microphone bạn chọn, hoặc cả hai, để gợi ý câu trả lời.',
  'Audio is transcribed on this computer. No recording is saved.':
    'Âm thanh được chuyển thành chữ ngay trên máy. Không lưu bản ghi nào.',
  'Text goes to Gemini to write an answer: the question, the recent transcript and matching excerpts from your documents.':
    'Phần chữ được gửi tới Gemini để viết câu trả lời: câu hỏi, hội thoại gần nhất và các đoạn liên quan trong tài liệu của bạn.',
  'The app never makes a sound: no alerts, no chimes, no speech.':
    'Ứng dụng không bao giờ phát ra tiếng: không thông báo, không chuông, không đọc thành tiếng.',
  'A red dot and a timer are always visible while listening. {key} stops it instantly, even from another window.':
    'Luôn có chấm đỏ và thời gian khi đang nghe. {key} dừng ngay lập tức, kể cả khi bạn đang ở cửa sổ khác.',
  'Recording other people may need their consent, depending on where you live and work. That decision is yours.':
    'Ghi âm người khác có thể cần sự đồng ý của họ, tùy nơi bạn ở và làm việc. Đó là quyết định của bạn.',
  'I understand, turn on listening': 'Tôi hiểu, bật thu âm',

  // transcript
  Them: 'Họ',
  Me: 'Tôi',
  Conversation: 'Hội thoại',
  'hearing speech… · {n}s of audio': 'đang nghe… · {n}s âm thanh',
  'ready · {model} · {n}s of audio': 'sẵn sàng · {model} · {n}s âm thanh',
  'loading model…': 'đang nạp model…',
  error: 'lỗi',
  off: 'tắt',
  'level {n}': 'mức {n}',
  'needs {n}': 'cần vượt {n}',
  'background {n}': 'ồn nền {n}',
  'Answer this line': 'Trả lời câu này',
  Answer: 'Trả lời',
  'Nothing heard yet. Start listening and speak, or join a call.':
    'Chưa nghe được gì. Bật thu âm rồi nói, hoặc mở một cuộc họp.',
  'Direct question': 'Câu hỏi trực tiếp',
  'Question word: "{w}"': 'Từ để hỏi: "{w}"',
  'Ends like a question: "{w}"': 'Kết câu hỏi: "{w}"',
  'English question: "{w}"': 'Câu hỏi tiếng Anh: "{w}"',
  'Yes/no question: "{w}"': 'Câu hỏi yes/no: "{w}"',
  'Asks for an explanation: "{w}"': 'Yêu cầu trình bày: "{w}"',

  // knowledge base
  'Knowledge base': 'Kho tri thức',
  'Add to category': 'Nạp vào danh mục',
  'Choose files…': 'Chọn file…',
  Close: 'Đóng',
  'Paste text': 'Dán text',
  'Drop files here': 'Thả file vào đây',
  'Or drag PDF, DOCX, TXT, MD or CSV files here': 'Hoặc kéo PDF, DOCX, TXT, MD, CSV vào khung này',
  'Note name': 'Tên ghi chú',
  'Paste the content here…': 'Dán nội dung vào đây…',
  Note: 'Ghi chú',
  'Add note': 'Nạp ghi chú',
  'No documents yet. Add a CV, a price list or notes so answers are about you.':
    'Chưa có tài liệu. Nạp CV, bảng giá hoặc ghi chú để AI trả lời đúng về bạn.',
  'Skipped {n} unsupported files. PDF, DOCX, TXT, MD and CSV only.':
    'Bỏ qua {n} file không hỗ trợ. Chỉ nhận PDF, DOCX, TXT, MD, CSV.',
  'Double-click to rename': 'Bấm đúp để đổi tên',
  'Change category': 'Đổi danh mục',
  'Parts: {n}': 'Số đoạn: {n}',
  'processing…': 'đang xử lý…',
  'Delete document': 'Xóa tài liệu',
  'Delete "{name}" from the knowledge base?': 'Xóa "{name}" khỏi kho tri thức?',
  Documents: 'Tài liệu',
  'Personal profile': 'Hồ sơ cá nhân',
  'Experience & skills': 'Kinh nghiệm & kỹ năng',
  Projects: 'Dự án',
  'Goals & plans': 'Mục tiêu & kế hoạch',
  'Company & partners': 'Doanh nghiệp & đối tác',
  'Products & services': 'Sản phẩm & dịch vụ',
  'Customers & FAQ': 'Khách hàng & FAQ',
  'Pricing & terms': 'Bảng giá & điều khoản',
  'Domain knowledge': 'Kiến thức chuyên môn',
  'Meeting notes': 'Tài liệu cuộc họp',
  'Sample Q&A': 'Câu hỏi & trả lời mẫu',
  'Saved conversations': 'Hội thoại đã lưu',
  'Communication rules': 'Quy tắc giao tiếp',
  Custom: 'Tùy chỉnh',

  // settings
  'App language': 'Ngôn ngữ ứng dụng',
  'The key is encrypted by the operating system. It is never written to the database, the logs or the interface bundle. Get one at aistudio.google.com.':
    'Key được hệ điều hành mã hóa, không ghi vào database, không ghi vào log, không đi vào bundle giao diện. Lấy key tại aistudio.google.com.',
  'On the free tier, Google may use what you send to improve its products. The question, the recent transcript and the matching excerpts leave this computer. Your original files and the audio do not.':
    'Với tier miễn phí, Google có thể dùng nội dung bạn gửi để cải thiện sản phẩm của họ. Câu hỏi, hội thoại gần nhất và các đoạn liên quan rời khỏi máy. Tài liệu gốc và âm thanh thì không.',
  '•••••••• (key saved)': '•••••••• (đã có key)',
  'Paste API key': 'Dán API key',
  Save: 'Lưu',
  'Test connection': 'Kiểm tra kết nối',
  'Delete key': 'Xóa key',
  'The operating system cannot encrypt right now, so the key will not be saved.':
    'Hệ điều hành chưa cho phép mã hóa, key sẽ không được lưu.',
  'Failed: {error}': 'Thất bại: {error}',
  'Key saved and encrypted.': 'Đã lưu key và mã hóa.',
  'Connected. {n} models available.': 'Kết nối OK. {n} model khả dụng.',
  'Key deleted from this computer.': 'Đã xóa key khỏi máy.',
  Model: 'Model',
  '— choose a model —': '— chọn model —',
  'Enter a model ID': 'Nhập model ID thủ công',
  'Test the connection to list the models your account can use.':
    'Bấm Kiểm tra kết nối để lấy danh sách model tài khoản bạn dùng được.',
  'Fallback model': 'Model dự phòng',
  '— none —': '— không dùng —',
  'Enter a fallback model ID (leave empty for none)':
    'Nhập model ID dự phòng (để trống nếu không dùng)',
  'Used when the main model is overloaded, unreachable, stalled or out of free quota. The answer always says which model wrote it. A wrong key never triggers it, and the app never moves to a paid plan by itself.':
    'Dùng khi model chính quá tải, mất kết nối, bị treo hoặc hết hạn mức miễn phí. Câu trả lời luôn ghi rõ model nào đã viết. Sai key thì không chuyển, và app không bao giờ tự chuyển sang gói trả phí.',
  'Speech recognition': 'Nhận dạng giọng nói',
  'Runs entirely on this computer. Needs Python 3.10 or newer. The first install downloads about 300 MB.':
    'Chạy hoàn toàn trên máy bạn. Cần Python 3.10 trở lên. Lần cài đầu tải khoảng 300 MB.',
  'Installing…': 'Đang cài…',
  'Install speech recognition': 'Cài đặt nhận dạng giọng nói',
  'Installed and ready.': 'Đã cài. Sẵn sàng dùng.',
  'Speech recognition installed.': 'Cài xong nhận dạng giọng nói.',
  'fast, recommended': 'nhanh, nên dùng',
  'more accurate, needs a faster computer': 'chính xác hơn, cần máy mạnh hơn',
  'fastest, least accurate': 'nhanh nhất, kém chính xác',
  'Spoken language': 'Tiếng nói',
  'Detect automatically (slower)': 'Tự nhận (chậm hơn)',
  'Answer automatically when a question is detected': 'Tự trả lời khi phát hiện câu hỏi',
  'Answer language': 'Ngôn ngữ trả lời',
  'Same as the question': 'Theo ngôn ngữ câu hỏi',

  // errors from the main process and the model
  'No API key yet. Open Settings to add one.': 'Chưa có API key. Mở Cài đặt để thêm.',
  'API key is empty.': 'API key rỗng.',
  'The operating system cannot encrypt credentials right now. The key was not saved in plain text.':
    'Hệ điều hành chưa sẵn sàng mã hóa thông tin xác thực. Không lưu key ở dạng thô.',
  'Invalid category: {value}': 'Danh mục không hợp lệ: {value}',
  'Invalid command: {value}': 'Lệnh không hợp lệ: {value}',
  'No window is open.': 'Không có cửa sổ nào đang mở.',
  'No text could be extracted from this document.':
    'Không trích xuất được nội dung nào từ tài liệu này.',
  'The document name cannot be empty.': 'Tên tài liệu không được để trống.',
  'No question entered.': 'Chưa nhập câu hỏi.',
  'No model selected in Settings.': 'Chưa chọn model trong Cài đặt.',
  'Gemini returned invalid JSON.': 'Gemini trả về JSON không hợp lệ.',
  'Nothing to rewrite.': 'Không có gì để viết lại.',
  'The rewrite came back empty.': 'Bản viết lại bị trống.',
  'Rewrite blocked: it contains figures that are not in the original ({list}).':
    'Đã chặn bản viết lại: có số liệu không có trong bản gốc ({list}).',
  'Gemini did not respond within 30 seconds.': 'Gemini không phản hồi trong 30 giây.',
  'Request cancelled.': 'Yêu cầu đã bị hủy.',
  'The API key is invalid or has no permission.': 'API key không hợp lệ hoặc không có quyền.',
  'Today’s free Gemini quota is used up. It resets at midnight Pacific Time. Listening and transcription keep working; only new answers have to wait.':
    'Hết hạn mức Gemini miễn phí trong ngày. Hạn mức đặt lại lúc nửa đêm giờ Thái Bình Dương (khoảng 14:00–15:00 giờ Việt Nam). Vẫn nghe và ghi chữ bình thường, chỉ không sinh được câu trả lời.',
  'Rate limited. Wait about a minute and ask again.':
    'Đang bị giới hạn tốc độ. Chờ khoảng một phút rồi hỏi lại.',
  'This model cannot be used: {raw}': 'Model không dùng được: {raw}',
  'The model is overloaded on Google’s side (503). Retries did not help. Ask again in a few seconds, or pick another model in Settings.':
    'Model đang quá tải phía Google (503). Đã tự thử lại vài lần không được. Hỏi lại sau vài giây, hoặc đổi sang model khác trong Cài đặt.',
  'Gemini server error ({status}).': 'Lỗi phía Gemini ({status}).',
  'Cannot reach Gemini. Check the network.': 'Không kết nối được tới Gemini. Kiểm tra mạng.',
  'Gemini returned an empty response.': 'Gemini trả về phản hồi rỗng.',
  'Gemini sent nothing for {s} seconds. The model is stalled.':
    'Gemini không gửi gì trong {s} giây. Model đang treo.',
  'Unknown error.': 'Lỗi không xác định.',

  // speech recogniser process
  'Python was not found. Install Python 3.10 or newer from python.org and tick "Add python.exe to PATH", then reopen the app.':
    'Không tìm thấy Python. Cài Python 3.10 trở lên từ python.org, nhớ tích "Add python.exe to PATH", rồi mở lại ứng dụng.',
  'Python was not found. Install Python 3.10 or newer from python.org or with Homebrew, then reopen the app.':
    'Không tìm thấy Python. Cài Python 3.10 trở lên từ python.org hoặc bằng Homebrew, rồi mở lại ứng dụng.',
  'Creating a private Python environment…': 'Đang tạo môi trường Python riêng…',
  'Could not create the environment: {error}': 'Không tạo được môi trường: {error}',
  'Downloading speech recognition (a few hundred MB, this can take minutes)…':
    'Đang tải thư viện nhận dạng giọng nói (vài trăm MB, có thể mất ít phút)…',
  'Library installation failed: {error}': 'Cài thư viện thất bại: {error}',
  'Done. The first time you listen, a model of about 150 MB is downloaded.':
    'Xong. Lần đầu bật nghe sẽ tải thêm model (~150 MB).',
  'Speech recognition is not installed. Open Settings to install it.':
    'Chưa cài nhận dạng giọng nói. Mở Cài đặt để cài.',
  'The recogniser stopped unexpectedly (code {code}).':
    'Tiến trình nhận dạng dừng bất thường (mã {code}).',
  'Could not load the speech model: {error}': 'Không tải được model giọng nói: {error}',
  'Speech recognition error: {error}': 'Lỗi nhận dạng: {error}'
} as const

export type Msg = keyof typeof VI

let current: Lang = 'en'

export const setLang = (lang: Lang): void => void (current = lang)
export const getLang = (): Lang => current

export function t(key: Msg, vars: Record<string, string | number> = {}): string {
  const text: string = current === 'vi' ? VI[key] : key
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole
  )
}

/** For the self-check only. */
export const TRANSLATIONS: Readonly<Record<string, string>> = VI
