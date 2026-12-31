// Single source of truth for anything crossing the main <-> renderer boundary.

export const CATEGORIES = [
  'personal-profile',
  'experience',
  'projects',
  'goals',
  'company',
  'products',
  'customers-faq',
  'pricing-terms',
  'domain-knowledge',
  'meeting-notes',
  'qa-samples',
  'saved-conversations',
  'communication-rules',
  'custom'
] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  'personal-profile': 'Hồ sơ cá nhân',
  experience: 'Kinh nghiệm & kỹ năng',
  projects: 'Dự án',
  goals: 'Mục tiêu & kế hoạch',
  company: 'Doanh nghiệp & đối tác',
  products: 'Sản phẩm & dịch vụ',
  'customers-faq': 'Khách hàng & FAQ',
  'pricing-terms': 'Bảng giá & điều khoản',
  'domain-knowledge': 'Kiến thức chuyên môn',
  'meeting-notes': 'Tài liệu cuộc họp',
  'qa-samples': 'Câu hỏi & trả lời mẫu',
  'saved-conversations': 'Hội thoại đã lưu',
  'communication-rules': 'Quy tắc giao tiếp',
  custom: 'Tùy chỉnh'
}

export interface Usage {
  /** Model calls made today (local date), persisted across restarts. */
  calls: number
  day: string
  lastError: string | null
}

export type DocStatus = 'processing' | 'ready' | 'error'

export interface DocumentRow {
  id: number
  name: string
  category: Category
  source: string | null
  status: DocStatus
  error: string | null
  chunks: number
  created_at: number
  updated_at: number
}

/** One retrieved chunk, labelled S1/S2/... for the model and the UI to agree on. */
export interface Source {
  id: string
  docId: number
  docName: string
  category: Category
  ord: number
  text: string
  snippet: string
  score: number
}

export interface AnswerResult {
  /** What to say right now. Documents only. */
  answer: string
  /** The same question answered more fully; may add general knowledge. */
  expanded: string
  keyPoints: string[]
  usedSourceIds: string[]
  /** True when retrieval did not supply enough grounding. Never paper over it. */
  missing: boolean
  missingNote: string | null
  /** True when the answer leans on the model's own knowledge, not the user's files. */
  usedGeneralKnowledge: boolean
  generalNote: string | null
  sources: Source[]
  model: string
  /** Set when `model` failed and the fallback answered instead. */
  fallbackFrom: string | null
  /** Why the primary was abandoned; shown so the switch is never silent. */
  fallbackReason: ErrKind | null
  mode: string
  ms: number
  /** Milliseconds until the first word appeared. Null when not streamed. */
  firstTokenMs: number | null
}

/**
 * What the conversation looked like when a question was asked. The model reads
 * it to understand what is being asked; retrieval only ever sees the question
 * plus `retrievalHint`, so earlier small talk cannot drag in unrelated chunks.
 */
export interface AskContext {
  /** Recent transcript and earlier suggestions, already capped in size. */
  conversation?: string
  /** For a bare follow-up ("Tại sao?"): the question it refers to. */
  retrievalHint?: string
}

export const ANSWER_SHAPES = ['natural', 'short', 'detailed', 'structured'] as const
export type AnswerShape = (typeof ANSWER_SHAPES)[number]

export const SHAPE_LABELS: Record<AnswerShape, string> = {
  natural: 'Tự nhiên',
  short: 'Ngắn',
  detailed: 'Chi tiết',
  structured: 'Có cấu trúc'
}

export const REWRITE_IDS = [
  'shorter',
  'easier',
  'formal',
  'casual',
  'direct',
  'softer',
  'translate',
  'bullets'
] as const
export type RewriteId = (typeof REWRITE_IDS)[number]

export const REWRITE_LABELS: Record<RewriteId, string> = {
  shorter: 'Ngắn hơn',
  easier: 'Dễ nói hơn',
  formal: 'Trang trọng hơn',
  casual: 'Thân mật hơn',
  direct: 'Thẳng hơn',
  softer: 'Mềm hơn',
  translate: 'Đổi ngôn ngữ',
  bullets: 'Gạch đầu dòng'
}

/** One question and its answers, kept in a scrollable list during a session. */
export interface QaEntry {
  id: number
  question: string
  at: number
  state: 'streaming' | 'done' | 'error'
  /** Filled progressively while streaming, replaced by the final result. */
  grounded: string
  expanded: string
  result: AnswerResult | null
  error: string | null
}

export const MAX_QA_ENTRIES = 50

export type ErrKind = 'auth' | 'quota' | 'network' | 'timeout' | 'config' | 'internal'

export interface AppError {
  kind: ErrKind
  message: string
}

export type Res<T> = { ok: true; data: T } | { ok: false; error: AppError }

export interface Settings {
  model: string
  /**
   * Tried once when `model` is overloaded, unreachable or times out. Another
   * free model the user picked — never a silent move to a paid tier. Empty
   * means no fallback.
   */
  fallbackModel: string
  answerLanguage: 'auto' | 'vi' | 'en'
  /** First-run recording consent. Capture cannot start until this is true. */
  consentAccepted: boolean
  /** Start listening as soon as the app opens. */
  autoArm: boolean
  captureSystem: boolean
  captureMic: boolean
  micDeviceId: string
  sttModel: string
  /** '' lets Whisper auto-detect; pinning it is faster and more accurate. */
  sttLanguage: string
  /** Generate an answer by itself when a question is detected. */
  autoAnswer: boolean
  mode: string
  answerShape: AnswerShape
}

export const DEFAULT_SETTINGS: Settings = {
  model: '',
  fallbackModel: '',
  answerLanguage: 'auto',
  consentAccepted: false,
  autoArm: true,
  captureSystem: true,
  captureMic: false,
  micDeviceId: '',
  sttModel: 'base',
  sttLanguage: 'vi',
  autoAnswer: true,
  mode: 'general',
  answerShape: 'natural'
}

export type AudioSourceKind = 'system' | 'mic'

export interface AudioDevice {
  id: string
  label: string
}

export interface SourceState {
  kind: AudioSourceKind
  label: string
  /** 0..1 smoothed RMS, for the level meter. */
  level: number
  error: string | null
}

export interface CaptureState {
  running: boolean
  startedAt: number | null
  sources: SourceState[]
  error: string | null
}

export const IDLE_CAPTURE: CaptureState = {
  running: false,
  startedAt: null,
  sources: [],
  error: null
}

export type Speaker = 'system' | 'mic' | 'unknown'

export interface Turn {
  id: number
  speaker: Speaker
  text: string
  t0: number
  t1: number
  at: number
  /** Set when this turn was detected as something to answer. */
  question: { reason: string; confidence: 'high' | 'medium' } | null
}

export interface SttStatus {
  state: 'stopped' | 'loading' | 'running' | 'error'
  model: string
  error: string | null
  /** Seconds of audio that actually reached the recogniser. */
  fedSeconds: number
}

/** What the voice detector currently sees. Numbers only, never audio. */
export interface LevelInfo {
  rms: number
  noise: number
  open: number
}

export type SttEvent =
  | { type: 'ready'; model: string; device: string }
  | { type: 'final'; text: string; t0: number; t1: number }
  | { type: 'speech'; active: boolean }
  | { type: 'level'; rms: number; noise: number; open: number }
  | { type: 'error'; message: string }
  | { type: 'status'; status: SttStatus }

export const STT_MODELS = ['tiny', 'base', 'small'] as const

/** Main -> renderer pushes. */
export const PUSH = {
  stopCapture: 'push:stopCapture',
  stt: 'push:stt',
  answer: 'push:answer',
  sttInstall: 'push:sttInstall',
  compact: 'push:compact'
} as const

export interface KeyStatus {
  present: boolean
  encrypted: boolean
}

export const IPC = {
  docsList: 'docs:list',
  docsAddFiles: 'docs:addFiles',
  docsAddText: 'docs:addText',
  docsDelete: 'docs:delete',
  docsUpdate: 'docs:update',
  docsAddPaths: 'docs:addPaths',
  docsChunks: 'docs:chunks',
  ask: 'ask:run',
  rewrite: 'ask:rewrite',
  windowCompact: 'window:compact',
  sttInstalled: 'stt:installed',
  sttInstall: 'stt:install',
  sttStart: 'stt:start',
  sttStop: 'stt:stop',
  sttFeed: 'stt:feed',
  usage: 'usage:get',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  keyStatus: 'key:status',
  keySet: 'key:set',
  keyClear: 'key:clear',
  keyTest: 'key:test',
  modelsList: 'models:list'
} as const
