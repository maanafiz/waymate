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
  /**
   * `onText` gets each piece of the answer as it arrives; the result holds the whole answer.
   * Throws UpstreamError when the model fails, times out or sends no text, possibly after some pieces.
   */
  reply(
    req: { instructions: string; messages: LlmMessage[] },
    opts?: { signal?: AbortSignal; onText?: (text: string) => void },
  ): Promise<LlmReply>
}
