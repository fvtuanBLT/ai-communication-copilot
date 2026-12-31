import type { AppError } from '../shared/types.ts'

export interface GenerateRequest {
  model: string
  system: string
  user: string
  /** JSON Schema-ish object describing the expected response shape. */
  schema: unknown
  signal?: AbortSignal
  /**
   * Same-model retries on transient failures. Lower it when a fallback model
   * is waiting: retrying an overloaded model three times costs seconds the
   * fallback could have spent answering.
   */
  retries?: number
}

/**
 * The only seam a vendor is allowed through. Nothing under core/ may import a
 * provider SDK directly — it depends on this interface and gets handed an
 * implementation.
 */
export interface LlmProvider {
  listModels(): Promise<string[]>
  generate(req: GenerateRequest): Promise<string>
  /**
   * Same call, but `onDelta` receives the raw text as it arrives so the first
   * answer can reach the screen before the model has finished the second.
   * Resolves with the complete text.
   */
  generateStream(req: GenerateRequest, onDelta: (chunk: string) => void): Promise<string>
}

export class LlmError extends Error {
  // Plain field, not a `constructor(readonly info)` parameter property: Node's
  // strip-only TypeScript mode rejects those, and the tests run this file
  // straight from source with no build step.
  readonly info: AppError

  constructor(info: AppError) {
    super(info.message)
    this.name = 'LlmError'
    this.info = info
  }
}
