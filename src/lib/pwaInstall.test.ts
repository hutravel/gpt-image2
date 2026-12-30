// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest'
import { promptPwaInstall } from './pwaInstall'
import { useStore } from '../store'

function dispatchBeforeInstallPrompt(prompt: () => Promise<void>) {
  const event = Object.assign(new Event('beforeinstallprompt'), {
    prompt,
    userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
  })
  window.dispatchEvent(event)
}

afterEach(() => {
  useStore.setState({ confirmDialog: null })
  vi.restoreAllMocks()
})

it('没有浏览器安装提示时，弹出与顶栏一致的安装说明', async () => {
  await promptPwaInstall()
  expect(useStore.getState().confirmDialog?.title).toBe('安装为应用')
})

it('收到 beforeinstallprompt 后触发浏览器安装提示', async () => {
  const prompt = vi.fn().mockResolvedValue(undefined)
  dispatchBeforeInstallPrompt(prompt)
  await promptPwaInstall()
  expect(prompt).toHaveBeenCalledOnce()
})
