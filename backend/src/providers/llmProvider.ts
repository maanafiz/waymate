export interface LlmMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface LlmReply {
  text: string
  inputTokens: number
  outputTokens: number
}

/** Model adapter: instructions and the conversation go in, text comes out. One implementation per model vendor. */
export interface LlmProvider {
  /** The model that answers, logged with every turn. */
  model: string
  /** Throws UpstreamError when the model fails, times out or sends no text. */
  reply(req: { instructions: string; messages: LlmMessage[] }, signal?: AbortSignal): Promise<LlmReply>
}
