import type { ApiProfile } from '../types'
import { getImageModelFamily } from '../domain/image'
import { isApiProxyLocked } from './devProxy'
import { isTauri } from './platform'
import { readRuntimeEnv } from './runtimeEnv'

/** 云函数转发地址，构建时用 VITE_IMAGE_API_PROXY_URL 覆盖 */
export const IMAGE_API_RELAY_URL = (
  readRuntimeEnv(import.meta.env.VITE_IMAGE_API_PROXY_URL) ||
  'https://gpt-image-aqzuoonyeh.cn-hangzhou.fcapp.run'
).replace(/\/+$/, '')

/** 云函数按自己的路径前缀转发，上游地址里同名的版本段要去掉 */
export function getRelayUpstreamBaseUrl(baseUrl: string, apiVersion: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed) return trimmed

  try {
    const url = new URL(trimmed)
    if (url.pathname === `/${apiVersion}` || url.pathname.endsWith(`/${apiVersion}`)) {
      url.pathname = url.pathname.slice(0, -(apiVersion.length + 1)) || '/'
    }
    return url.toString().replace(/\/+$/, '')
  } catch {
    return trimmed.replace(new RegExp(`/${apiVersion}$`), '')
  }
}

/** 把上游地址和密钥编码进 X-Target-Config，避免额外自定义头触发跨域预检 */
function encodeRelayConfig(config: Record<string, string>) {
  const bytes = new TextEncoder().encode(JSON.stringify(config))
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export interface ImageApiRelay {
  headers: Record<string, string>
  url: (path: string) => string
}

/**
 * 网页部署没有本地代理时，OpenAI Images 与原生图像接口经云函数转发，规避中转站的跨域限制。
 * 部署端代理优先；代理被锁定时必须走本地代理，不回落到云函数。
 */
export function getImageApiRelay(profile: ApiProfile, useApiProxy: boolean, apiVersion = 'v1'): ImageApiRelay | null {
  if (!IMAGE_API_RELAY_URL || isTauri) return null
  if (useApiProxy || isApiProxyLocked()) return null
  const imagesMode = profile.apiMode === 'images' && (profile.provider === 'openai' || profile.provider === 'new-api')
  if (!imagesMode && !getImageModelFamily(profile)) return null

  const prefix = profile.provider === 'bytedance' ? 'api/v3' : apiVersion
  const upstreamVersion = profile.provider === 'bytedance' ? 'v3' : apiVersion
  const headers = {
    'X-Target-Config': encodeRelayConfig({ baseUrl: getRelayUpstreamBaseUrl(profile.baseUrl, upstreamVersion), apiKey: profile.apiKey }),
  }
  return { headers, url: (path: string) => `${IMAGE_API_RELAY_URL}/${prefix}/${path.replace(/^\/+/, '')}` }
}
