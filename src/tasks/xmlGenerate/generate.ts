import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { streamText } from 'ai'
import { GENERATION_TEMPERATURE, SNIPPET_UPDATE_INTERVAL_MS } from './constants.js'
import { extractSnippet } from './helpers.js'

export class TimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TimeoutError'
  }
}

export async function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  operation: string
): Promise<T> {
  if (timeoutMs <= 0) {
    return fn(new AbortController().signal)
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => {
    controller.abort(new TimeoutError(`${operation} 超时（${timeoutMs}ms）`))
  }, timeoutMs)

  try {
    return await fn(controller.signal)
  } finally {
    clearTimeout(timeoutId)
  }
}

export interface StreamGenerationOptions {
  provider: ReturnType<typeof createOpenAICompatible>
  modelId: string
  prompt: string
  timeoutMs: number
  onProgress: (snippet: string, elapsedSeconds: number) => void
}

export async function streamXmlGeneration(options: StreamGenerationOptions): Promise<string> {
  const { provider, modelId, prompt, timeoutMs, onProgress } = options

  const startTime = Date.now()
  let accumulated = ''
  let lastSnippetUpdate = 0

  const run = async (signal: AbortSignal): Promise<string> => {
    const result = streamText({
      model: provider(modelId),
      temperature: GENERATION_TEMPERATURE,
      topP: 0.95,
      abortSignal: signal,
      messages: [{ role: 'user', content: prompt }],
    })

    for await (const chunk of result.textStream) {
      accumulated += chunk

      const now = Date.now()
      if (now - lastSnippetUpdate >= SNIPPET_UPDATE_INTERVAL_MS) {
        const elapsedSeconds = Math.floor((now - startTime) / 1000)
        onProgress(extractSnippet(accumulated), elapsedSeconds)
        lastSnippetUpdate = now
      }
    }

    return accumulated
  }

  return withTimeout(run, timeoutMs, 'XML 生成')
}
