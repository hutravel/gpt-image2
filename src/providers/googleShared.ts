import type { ApiProfile } from '../types'
import { buildProfileApiUrl, readClientDevProxyConfig, shouldUseApiProxy } from '../lib/devProxy'
import { getImageApiRelay } from '../lib/imageApiRelay'
import { isRecord } from '../lib/isRecord'
import { t } from '../i18n'
import { isEventStreamResponse, readJsonServerSentEvents } from '../lib/serverSentEvents'
import { appendStreamingFormatHint } from './imagePipeline'

export function cleanGeminiModel(model: string) {
  return model.trim().replace(/^models\//, '')
}

export function buildGeminiEndpointUrl(profile: ApiProfile, stream = false) {
  return buildGeminiRequest(profile, stream).url
}

export function buildGeminiRequest(profile: ApiProfile, stream = false): { url: string, headers: Record<string, string> } {
  const proxyConfig = readClientDevProxyConfig()
  const useApiProxy = profile.provider === 'new-api' && shouldUseApiProxy(profile.apiProxy, proxyConfig)
  // 云函数整段回传响应，流式请求经它转发会被当成非流式解析，因此流式一律直连
  const relay = stream ? null : getImageApiRelay(profile, useApiProxy, 'v1beta')
  const model = cleanGeminiModel(profile.model)
  const action = stream ? ':streamGenerateContent?alt=sse' : ':generateContent'
  const path = `models/${encodeURIComponent(model)}${action}`
  if (!relay) {
    return {
      url: buildProfileApiUrl(profile, path, proxyConfig, useApiProxy, 'v1beta'),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': profile.apiKey },
    }
  }
  return { url: relay.url(path), headers: { 'Content-Type': 'application/json', ...relay.headers } }
}

export function createGeminiHeaders(profile: ApiProfile): Record<string, string> {
  return buildGeminiRequest(profile).headers
}

export function parseImageDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[\w.+-]+);base64,([\s\S]+)$/)
  return match ? { mimeType: match[1], data: match[2] } : null
}

export function getGeminiErrorMessage(payload: Record<string, unknown>, fallback = t('runtimeErrors.geminiRequestFailed')): string | null {
  if (typeof payload.error === 'string' && payload.error.trim()) return payload.error.trim()
  if (!isRecord(payload.error)) return null
  const message = typeof payload.error.message === 'string' ? payload.error.message.trim() : ''
  if (message) return message
  const status = typeof payload.error.status === 'string' ? payload.error.status.trim() : ''
  return status || fallback
}

export async function consumeGeminiResponse(
  response: Response,
  onChunk: (chunk: Record<string, unknown>, isStream: boolean) => void | Promise<void>,
  options: {
    stream: boolean
    signals?: Array<AbortSignal | undefined>
    errorFallback?: string
    onComplete?: () => void
    acceptInterruptedStream?: () => boolean
  },
): Promise<{ isStream: boolean; rawPayload?: unknown }> {
  const getEventErrorMessage = (event: Record<string, unknown>) =>
    getGeminiErrorMessage(event, options.errorFallback)

  if (options.stream && isEventStreamResponse(response)) {
    await readJsonServerSentEvents(response, (event) => onChunk(event, true), {
      signals: options.signals,
      acceptInterruptedStream: options.acceptInterruptedStream,
      formatErrorMessage: appendStreamingFormatHint,
      getEventErrorMessage,
    }).finally(() => options.onComplete?.())
    return { isStream: true }
  }

  const rawPayload = await response.json() as unknown
  options.onComplete?.()
  const items = Array.isArray(rawPayload) ? rawPayload : [rawPayload]
  for (const item of items) {
    if (!isRecord(item)) continue
    const errorMessage = getEventErrorMessage(item)
    if (errorMessage) throw new Error(errorMessage)
    await onChunk(item, false)
  }
  return { isStream: false, rawPayload }
}
