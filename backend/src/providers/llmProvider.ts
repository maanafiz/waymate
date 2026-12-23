/** Something the model may ask us to run. */
export interface ToolDefinition {
  name: string
  description: string
  /** A JSON Schema object describing the arguments. */
  parameters: Record<string, unknown>
}

/** The model asking for a tool. `args` is unchecked model output: validate it before use. */
export interface ToolCall {
  id: string
  name: string
  args: unknown
}

/** What a tool returned, matched to its call by `callId`. */
export interface ToolResult {
  callId: string
  name: string
  output: unknown
  isError?: boolean
}

export type LlmMessage =
  | { role: 'user'; content: string }
  | {
      role: 'assistant'
      content: string
      toolCalls?: ToolCall[]
      /** From the same reply as `toolCalls`, passed back untouched. Only the adapter that made it can read it. */
      providerState?: unknown
    }
  | { role: 'tool'; results: ToolResult[] }

export interface LlmReply {
  /** May be empty when the model only asks for tools. */
  text: string
  toolCalls: ToolCall[]
  /** Set with tool calls: what the vendor needs to see again (thought signatures, encrypted reasoning). */
  providerState?: unknown
  inputTokens: number
  outputTokens: number
}

/** Model adapter: instructions, the conversation and the tools go in, text or tool calls come out. One implementation per model vendor. */
export interface LlmProvider {
  /** The model that answers, logged with every turn. */
  model: string
  /**
   * Throws UpstreamError when the model fails, times out or sends neither text nor a tool call.
   * With `requireTool` the vendor is told to answer with a tool call; a model may still send text alone, so callers check.
   * A `signal` aborted by `AbortSignal.timeout` counts as a timeout.
   */
  reply(
    req: {
      instructions: string
      messages: LlmMessage[]
      tools?: ToolDefinition[]
      /** The model must answer with a tool call, never with text alone. Only with `tools`. */
      requireTool?: boolean
    },
    opts?: { signal?: AbortSignal },
  ): Promise<LlmReply>
}
