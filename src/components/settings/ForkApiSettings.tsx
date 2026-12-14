import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ApiProfile, AppSettings, CustomProviderDefinition } from '../../types'
import { getUnsupportedModelReason } from '../../domain/image'
import { DEFAULT_IMAGES_MODEL, DEFAULT_FAL_MODEL, DEFAULT_RESPONSES_MODEL, splitModelList, switchApiProfileProvider } from '../../providers/profileConfig'
import { useCloseOnEscape } from '../../hooks/useCloseOnEscape'
import { t, useLanguage } from '../../lib/i18n'
import { CloseIcon } from '../icons'

function readApiProfileJson(text: string) {
  const parsed = JSON.parse(text) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(t('forkApiSettings.jsonMustBeAnObject'))
  }

  const record = parsed as Record<string, unknown>
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  const apiUrl = typeof record.apiUrl === 'string'
    ? record.apiUrl.trim()
    : typeof record.baseUrl === 'string'
      ? record.baseUrl.trim()
      : ''
  const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : ''

  if (!name) throw new Error(t('forkApiSettings.missingName'))
  if (!apiUrl) throw new Error(t('forkApiSettings.missingApiUrl'))
  if (!apiKey) throw new Error(t('forkApiSettings.missingApiKey'))

  return { name, apiUrl, apiKey }
}

function decodeBase64Text(value: string) {
  const normalized = value.trim().replace(/^data:[^,]+,/, '').replace(/\s+/g, '')
  if (!normalized) throw new Error(t('forkApiSettings.base64ContentIsEmpty'))

  try {
    const binary = atob(normalized)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  } catch {
    throw new Error(t('forkApiSettings.base64ContentCannotBeDecoded'))
  }
}

const CUSTOM_ASYNC_ENDPOINT_PROVIDER_ID = 'custom-async-endpoint'
const LEGACY_FAST_AI_TASKS_PROVIDER_ID = 'custom-fast-ai-tasks'

function createCustomAsyncEndpointProvider(endpointPath: string): CustomProviderDefinition {
  return {
    id: CUSTOM_ASYNC_ENDPOINT_PROVIDER_ID,
    name: '自定义异步端点',
    submit: {
      path: `${endpointPath}/generations`,
      method: 'POST',
      contentType: 'json',
      body: {
        model: '$profile.model',
        prompt: '$prompt',
        size: '$params.size',
        quality: '$params.quality',
        output_format: '$params.output_format',
        output_compression: '$params.output_compression',
        moderation: '$params.moderation',
        n: '$params.n',
        image_urls: '$inputImages.dataUrls',
      },
      taskIdPath: 'id',
    },
    editSubmit: {
      path: `${endpointPath}/edits`,
      method: 'POST',
      contentType: 'multipart',
      body: {
        model: '$profile.model',
        prompt: '$prompt',
        size: '$params.size',
        quality: '$params.quality',
        output_format: '$params.output_format',
        output_compression: '$params.output_compression',
        moderation: '$params.moderation',
        n: '$params.n',
      },
      files: [
        { field: 'image[]', source: 'inputImages', array: true },
        { field: 'mask', source: 'mask' },
      ],
      taskIdPath: 'id',
    },
    poll: {
      path: `${endpointPath}/{task_id}`,
      method: 'GET',
      intervalSeconds: 2,
      statusPath: 'status',
      successValues: ['succeeded'],
      failureValues: ['failed'],
      errorPath: 'error',
      result: {
        imageUrlPaths: ['result.*.file_url'],
        b64JsonPaths: [],
      },
    },
  }
}


/** 按服务商分组的可选生图模型；覆盖 OpenAI 兼容接口中的 GPT Image 系列与 Google / xAI / 字节跳动原生图像模型 */
const MODEL_CATALOG: Record<'openai' | 'google' | 'xai' | 'bytedance', { id: string; label: string }[]> = {
  openai: [
    { id: 'gpt-image-2.6-sunburst', label: 'GPT Image 2.6 Sunburst' },
    { id: 'gpt-image-2.6-flare', label: 'GPT Image 2.6 Flare' },
    { id: 'gpt-image-2.5-sunburst', label: 'GPT Image 2.5 Sunburst' },
    { id: 'gpt-image-2.5-flare', label: 'GPT Image 2.5 Flare' },
    { id: 'gpt-image-2', label: 'GPT Image 2' },
  ],
  google: [
    { id: 'gemini-nano-banana-2.1', label: 'Gemini 2.1 Nano Banana' },
    { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image' },
    { id: 'gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image (Preview)' },
    { id: 'gemini-3.1-flash-lite-image', label: 'Gemini 3.1 Flash Lite Image' },
    { id: 'gemini-3-pro-image', label: 'Gemini 3 Pro Image' },
  ],
  xai: [
    { id: 'grok-imagine-image-2.0', label: 'Grok Imagine Image 2.0' },
  ],
  bytedance: [
    { id: 'doubao-seedream-5-5-261028', label: 'Seedream 5.5' },
  ],
}

const DEFAULT_CHECKED_MODELS = ['gpt-image-2.6-sunburst', 'gpt-image-2']

/** 当前服务商可见的模型清单：OpenAI 兼容接口用 GPT 清单，Google/xAI/字节跳动用各自原生清单；其他（fal、自定义）为空 */
function getCatalogForProvider(provider: string) {
  if (provider === 'google') return MODEL_CATALOG.google
  if (provider === 'xai') return MODEL_CATALOG.xai
  if (provider === 'bytedance') return MODEL_CATALOG.bytedance
  // OpenAI 兼容接口与其余走 OpenAI 兼容协议的服务商都展示 GPT 清单
  return MODEL_CATALOG.openai
}

interface ForkApiSettingsProps {
  draft: AppSettings
  activeProfile: ApiProfile
  locked: boolean
  commitSettings: (settings: AppSettings) => void
  updateActiveProfile: (patch: Partial<ApiProfile>, commit?: boolean) => void
  showToast: (message: string, type: 'success' | 'error') => void
}

export default function ForkApiSettings({ draft, activeProfile, locked, commitSettings, updateActiveProfile, showToast }: ForkApiSettingsProps) {
  useLanguage()
  const [apiProfileBase64Input, setApiProfileBase64Input] = useState('')
  const [showEndpointSettings, setShowEndpointSettings] = useState(false)
  const [endpointSettingsSelection, setEndpointSettingsSelection] = useState<'images' | 'custom'>('images')
  const [customEndpointPathInput, setCustomEndpointPathInput] = useState('tasks')
  const [showModelSettings, setShowModelSettings] = useState(false)
  const [checkedModels, setCheckedModels] = useState<string[]>([])
  const [customModelInput, setCustomModelInput] = useState('')
  const activeCustomProvider = draft.customProviders.find((provider) => provider.id === activeProfile.provider)
  const activeEndpoint = activeProfile.provider === CUSTOM_ASYNC_ENDPOINT_PROVIDER_ID || activeProfile.provider === LEGACY_FAST_AI_TASKS_PROVIDER_ID ? 'custom' : 'images'
  const providerLabel = activeProfile.provider === 'google'
    ? 'Google'
    : activeProfile.provider === 'xai'
      ? 'xAI'
      : activeProfile.provider === 'bytedance'
        ? t('forkApiSettings.providerByteDance')
        : t('forkApiSettings.providerOpenAiCompatible')
  const activeApiEndpointLabel = activeCustomProvider
    ? t('forkApiSettings.customApi', { path: activeCustomProvider.submit.path.replace(/^\/+/, '') })
    : activeProfile.apiMode === 'responses' ? 'Responses API (/v1/responses)' : 'Images API (/v1/images)'
  const getDefaultModelForMode = (apiMode: AppSettings['apiMode']) =>
    apiMode === 'responses' ? DEFAULT_RESPONSES_MODEL : DEFAULT_IMAGES_MODEL

  const handleApiProfileBase64Import = () => {
    if (locked) return
    try {
      const imported = readApiProfileJson(decodeBase64Text(apiProfileBase64Input))
      updateActiveProfile({ name: imported.name, baseUrl: imported.apiUrl, apiKey: imported.apiKey }, true)
      setApiProfileBase64Input('')
      showToast(t('forkApiSettings.apiConfigurationImported'), 'success')
    } catch (err) {
      showToast(t('forkApiSettings.importFailed', { reason: err instanceof Error ? err.message : String(err) }), 'error')
    }
  }

  const openEndpointSettings = () => {
    const savedEndpointPath = activeCustomProvider?.submit.path.replace(/\/generations\/?$/, '').replace(/^\/+|\/+$/g, '')
    setEndpointSettingsSelection(activeEndpoint)
    setCustomEndpointPathInput(savedEndpointPath || 'tasks')
    setShowEndpointSettings(true)
  }

  const openModelSettings = () => {
    // 已保存的模型勾选；全新配置时默认勾选 2.6 与 2
    const saved = splitModelList(activeProfile.model).filter(Boolean)
    const catalog = getCatalogForProvider(activeProfile.provider)
    const inCatalog = new Set(catalog.map((item) => item.id))
    const existingCustom = saved.filter((id) => !inCatalog.has(id))
    const checked = saved.length
      ? [...saved]
      : [...DEFAULT_CHECKED_MODELS]
    setCheckedModels(checked)
    setCustomModelInput(existingCustom.join(', '))
    setShowModelSettings(true)
  }

  const toggleCheckedModel = (id: string) => {
    setCheckedModels((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id])
  }

  const addCustomModels = () => {
    const additions = splitModelList(customModelInput).filter((id) => !checkedModels.includes(id))
    if (!additions.length) return
    setCheckedModels((prev) => [...prev, ...additions])
    setCustomModelInput('')
  }

  const applyCheckedModels = () => {
    const ordered = getCatalogForProvider(activeProfile.provider)
      .map((item) => item.id)
      .filter((id) => checkedModels.includes(id))
    const inCatalog = new Set(ordered)
    const extras = checkedModels.filter((id) => !inCatalog.has(id))
    // 上游会拒收旧代模型，勾选里出现这类 ID 时先剔除，避免保存后才在提交时被拦
    const dropped = [...ordered, ...extras].filter((id) => getUnsupportedModelReason(activeProfile, id, { customProvider: activeCustomProvider }))
    const next = [...ordered, ...extras].filter((id) => !dropped.includes(id))
    if (!next.length) {
      showToast(t('forkApiSettings.selectAtLeastOneModel'), 'error')
      return
    }
    const fallbackModel = activeProfile.provider === 'fal' ? DEFAULT_FAL_MODEL : getDefaultModelForMode(activeProfile.apiMode)
    // 保持当前选中的模型仍在新列表中，否则回落到列表首项（或默认模型）
    const models = splitModelList(activeProfile.model)
    const current = activeProfile.selectedModel ?? models[0]
    const keepSelected = current && next.includes(current) ? current : next[0] ?? fallbackModel
    updateActiveProfile({ model: next.join(', '), selectedModel: keepSelected }, true)
    setShowModelSettings(false)
    showToast(dropped.length
      ? t('forkApiSettings.selectedModelsWithRemoved', { count: next.length, removedCount: dropped.length })
      : t('forkApiSettings.modelsSelected', { count: next.length }), 'success')
  }

  const selectImagesEndpoint = () => {
    const nextProfile = { ...switchApiProfileProvider(activeProfile, 'openai'), apiMode: 'images' as const }
    commitSettings({
      ...draft,
      profiles: draft.profiles.map((profile) => profile.id === activeProfile.id ? nextProfile : profile),
    })
    setShowEndpointSettings(false)
  }

  const applyCustomEndpoint = () => {
    const endpointPath = customEndpointPathInput.trim().replace(/^\/+|\/+$/g, '')
    if (!endpointPath) {
      showToast(t('forkApiSettings.enterCustomEndpoint'), 'error')
      return
    }

    const customEndpointProvider = createCustomAsyncEndpointProvider(endpointPath)
    const existingProvider = draft.customProviders.find((provider) => provider.id === CUSTOM_ASYNC_ENDPOINT_PROVIDER_ID)
    const nextCustomProviders = existingProvider
      ? draft.customProviders.map((provider) => provider.id === CUSTOM_ASYNC_ENDPOINT_PROVIDER_ID ? customEndpointProvider : provider)
      : [...draft.customProviders, customEndpointProvider]
    const nextProfile = {
      ...switchApiProfileProvider(activeProfile, CUSTOM_ASYNC_ENDPOINT_PROVIDER_ID, customEndpointProvider),
      model: activeProfile.model,
      responseFormatB64Json: activeProfile.responseFormatB64Json,
      apiMode: 'images' as const,
      apiProxy: false,
    }
    commitSettings({
      ...draft,
      customProviders: nextCustomProviders,
      profiles: draft.profiles.map((profile) => profile.id === activeProfile.id ? nextProfile : profile),
    })
    setShowEndpointSettings(false)
  }

  const selectApiEndpoint = (endpoint: 'images' | 'tasks') => {
    if (endpoint === 'images') {
      selectImagesEndpoint()
      return
    }
    setEndpointSettingsSelection('custom')
  }


  useCloseOnEscape(showModelSettings || showEndpointSettings, () => {
    setShowModelSettings(false)
    setShowEndpointSettings(false)
  })

  return (
    <>
      <fieldset disabled={locked} className="space-y-4 disabled:opacity-60">
              <div className="block">
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <span className="block text-sm text-gray-600 dark:text-gray-300">{t('forkApiSettings.importApiConfiguration')}</span>
                </div>
                <div className="rounded-xl border border-gray-200/70 bg-gray-50/70 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
                  <div className="text-xs text-gray-500 dark:text-gray-500">{t('forkApiSettings.currentConfiguration')}</div>
                  <div className="mt-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100" title={activeProfile.name}>
                    {activeProfile.name}
                  </div>
                </div>
                <textarea
                  value={apiProfileBase64Input}
                  onChange={(e) => setApiProfileBase64Input(e.target.value)}
                  rows={4}
                  spellCheck={false}
                  placeholder={t('forkApiSettings.pasteRequestKey')}
                  className="mt-3 w-full resize-none rounded-xl border border-gray-200/70 bg-white/60 px-3 py-2.5 font-mono text-xs leading-relaxed text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-blue-300 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:placeholder:text-gray-600 dark:focus:border-blue-500/50"
                />
                <button
                  type="button"
                  onClick={handleApiProfileBase64Import}
                  className="mt-3 w-full rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
                >
                  {t('forkApiSettings.importConfiguration')}
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-gray-200/70 bg-gray-50/70 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs text-gray-500 dark:text-gray-500">{t('forkApiSettings.apiEndpoint')}</div>
                    <button
                      type="button"
                      onClick={openEndpointSettings}
                      className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-gray-200/80 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 shadow-sm transition-colors hover:bg-gray-50 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-gray-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
                    >
                      {t('forkApiSettings.settings')}
                    </button>
                  </div>
                  <div className="mt-1 break-all text-sm font-medium text-gray-800 dark:text-gray-100">
                    {activeApiEndpointLabel}
                  </div>
                </div>
                <div className="rounded-xl border border-gray-200/70 bg-gray-50/70 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs text-gray-500 dark:text-gray-500">{t('forkApiSettings.modelId')}</div>
                    <button
                      type="button"
                      onClick={openModelSettings}
                      className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-gray-200/80 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 shadow-sm transition-colors hover:bg-gray-50 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-gray-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
                    >
                      {t('forkApiSettings.settings')}
                    </button>
                  </div>
                  <div className="mt-1 break-all text-sm font-medium text-gray-800 dark:text-gray-100">{activeProfile.model || DEFAULT_IMAGES_MODEL}</div>
                </div>
              </div>


      </fieldset>
      {showEndpointSettings && createPortal(
          <div
            data-no-drag-select
            className="fixed inset-0 z-[110] flex items-center justify-center p-4"
            onClick={() => setShowEndpointSettings(false)}
          >
            <div className="absolute inset-0 bg-black/20 backdrop-blur-md animate-overlay-in dark:bg-black/40" />
            <div
              className="relative z-10 w-full max-w-sm rounded-3xl border border-white/50 bg-white/95 p-6 shadow-2xl ring-1 ring-black/5 animate-confirm-in dark:border-white/[0.08] dark:bg-gray-900/95 dark:ring-white/10"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-5 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-gray-800 dark:text-gray-100">{t('forkApiSettings.endpointDialogTitle')}</h3>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('forkApiSettings.endpointDialogDescription')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEndpointSettings(false)}
                  className="min-h-11 min-w-11 shrink-0 rounded-full p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:hover:bg-white/[0.06] dark:hover:text-gray-200"
                  aria-label={t('forkApiSettings.closeEndpointSettings')}
                >
                  <CloseIcon className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => selectApiEndpoint('images')}
                  className={`flex min-h-14 w-full cursor-pointer items-center justify-between rounded-2xl border px-4 py-3 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${endpointSettingsSelection === 'images' ? 'border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-400/40 dark:bg-blue-500/10 dark:text-blue-300' : 'border-gray-200/80 bg-gray-50/70 text-gray-700 hover:bg-gray-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:hover:bg-white/[0.06]'}`}
                >
                  <span>
                    <span className="block text-sm font-semibold">Images</span>
                    <span className="mt-0.5 block text-xs font-normal opacity-70">{t('forkApiSettings.defaultImagesEndpoint')}</span>
                  </span>
                  <span className={`h-4 w-4 rounded-full border-2 ${endpointSettingsSelection === 'images' ? 'border-blue-500 bg-blue-500 ring-4 ring-blue-500/10' : 'border-gray-300 dark:border-gray-600'}`} />
                </button>

                <div
                  role="radio"
                  aria-checked={endpointSettingsSelection === 'custom'}
                  tabIndex={0}
                  onClick={() => setEndpointSettingsSelection('custom')}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    setEndpointSettingsSelection('custom')
                  }}
                  className={`cursor-pointer rounded-2xl border px-4 py-3 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${endpointSettingsSelection === 'custom' ? 'border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-400/40 dark:bg-blue-500/10 dark:text-blue-300' : 'border-gray-200/80 bg-gray-50/70 text-gray-700 hover:bg-gray-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:hover:bg-white/[0.06]'}`}
                >
                  <div className="flex min-h-8 items-center justify-between gap-3">
                    <span>
                      <span className="block text-sm font-semibold">{t('forkApiSettings.custom')}</span>
                      <span className="mt-0.5 block text-xs font-normal opacity-70">{t('forkApiSettings.asyncTaskEndpoint')}</span>
                    </span>
                    <span className={`h-4 w-4 rounded-full border-2 ${endpointSettingsSelection === 'custom' ? 'border-blue-500 bg-blue-500 ring-4 ring-blue-500/10' : 'border-gray-300 dark:border-gray-600'}`} />
                  </div>

                  {endpointSettingsSelection === 'custom' && (
                    <label className="mt-3 block" onClick={(event) => event.stopPropagation()}>
                      <span className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">{t('forkApiSettings.relativeEndpoint')}</span>
                      <div className="flex items-center rounded-xl border border-blue-300/70 bg-white px-3 shadow-sm focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-blue-400/30 dark:bg-gray-900/70">
                        <input
                          value={customEndpointPathInput}
                          onChange={(event) => setCustomEndpointPathInput(event.target.value)}
                          placeholder="tasks"
                          autoFocus
                          className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-gray-800 outline-none placeholder:text-gray-400 dark:text-gray-100"
                        />
                      </div>
                    </label>
                  )}
                </div>
              </div>

              {endpointSettingsSelection === 'custom' && (
                <button
                  type="button"
                  onClick={applyCustomEndpoint}
                  className="mt-4 min-h-11 w-full cursor-pointer rounded-xl bg-blue-500 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:ring-offset-2 dark:focus:ring-offset-gray-900"
                >
                  {t('forkApiSettings.applyCustomEndpoint')}
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}

        {showModelSettings && createPortal(
          <div
            data-no-drag-select
            className="fixed inset-0 z-[110] flex items-center justify-center p-4"
            onClick={() => setShowModelSettings(false)}
          >
            <div className="absolute inset-0 bg-black/20 backdrop-blur-md animate-overlay-in dark:bg-black/40" />
            <div
              className="relative z-10 w-full max-w-sm rounded-3xl border border-white/50 bg-white/95 p-6 shadow-2xl ring-1 ring-black/5 animate-confirm-in dark:border-white/[0.08] dark:bg-gray-900/95 dark:ring-white/10"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-5 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-gray-800 dark:text-gray-100">{t('forkApiSettings.modelDialogTitle')}</h3>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('forkApiSettings.modelDialogDescription')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModelSettings(false)}
                  className="min-h-11 min-w-11 shrink-0 rounded-full p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:hover:bg-white/[0.06] dark:hover:text-gray-200"
                  aria-label={t('forkApiSettings.closeModelSettings')}
                >
                  <CloseIcon className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4" onClick={(event) => event.stopPropagation()}>
                <div>
                  <span className="mb-2 block text-xs font-medium text-gray-600 dark:text-gray-300">
                    {t('forkApiSettings.imageModels', { provider: providerLabel })}
                  </span>
                  <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-gray-200/70 bg-gray-50/70 p-2 dark:border-white/[0.08] dark:bg-white/[0.03]">
                    {getCatalogForProvider(activeProfile.provider).filter((item) => !getUnsupportedModelReason(activeProfile, item.id, { customProvider: activeCustomProvider })).map((item) => {
                      const checked = checkedModels.includes(item.id)
                      return (
                        <label
                          key={item.id}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors ${checked ? 'bg-blue-500/10' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCheckedModel(item.id)}
                            className="h-4 w-4 shrink-0 cursor-pointer rounded border-gray-300 accent-blue-500"
                          />
                          <span className="min-w-0 flex-1 truncate font-mono text-sm text-gray-800 dark:text-gray-100">{item.id}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">{t('forkApiSettings.customModelId')}</span>
                  <div className="flex items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center rounded-xl border border-blue-300/70 bg-white px-3 shadow-sm focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-blue-400/30 dark:bg-gray-900/70">
                      <input
                        value={customModelInput}
                        onChange={(event) => setCustomModelInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            addCustomModels()
                          }
                        }}
                        placeholder={t('forkApiSettings.enterModelIds')}
                        className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-gray-800 outline-none placeholder:text-gray-400 dark:text-gray-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={addCustomModels}
                      disabled={!customModelInput.trim()}
                      className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
                    >
                      {t('forkApiSettings.add')}
                    </button>
                  </div>
                  <div data-selectable-text className="mt-1.5 text-xs leading-relaxed text-gray-500 dark:text-gray-500">
                    {t('forkApiSettings.addModelHint')}
                  </div>
                </label>

                {checkedModels.length > 0 && (
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-gray-600 dark:text-gray-300">{t('forkApiSettings.selectedCount', { count: checkedModels.length })}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {checkedModels.map((id) => (
                        <span key={id} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-blue-500/10 py-1 pl-2.5 pr-1.5 text-xs text-gray-700 dark:text-gray-200">
                          <span className="truncate font-mono">{id}</span>
                          <button
                            type="button"
                            onClick={() => toggleCheckedModel(id)}
                            className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-400 transition hover:bg-blue-500/20 hover:text-gray-600 dark:hover:text-gray-200"
                            aria-label={t('forkApiSettings.removeModel', { model: id })}
                          >
                            <CloseIcon className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={applyCheckedModels}
                className="mt-4 min-h-11 w-full cursor-pointer rounded-xl bg-blue-500 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:ring-offset-2 dark:focus:ring-offset-gray-900"
              >
                {t('forkApiSettings.confirm')}
              </button>
            </div>
          </div>,
          document.body,
        )}


    </>
  )
}
