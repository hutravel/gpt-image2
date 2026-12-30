import { isIOS } from './platform'
import { t } from './i18n'
import { useStore } from '../store'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installedByEvent = false
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function isPwaInstalled() {
  if (installedByEvent) return true
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

export function subscribePwaInstall(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    installedByEvent = true
    notify()
  })
}

/** 与顶栏「安装为应用」一致的安装行为：有浏览器安装提示则触发，否则弹出对应平台的手动安装说明 */
export async function promptPwaInstall() {
  const promptEvent = deferredPrompt
  if (promptEvent) {
    deferredPrompt = null
    notify()
    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      if (choice.outcome === 'accepted') {
        installedByEvent = true
        notify()
      }
    } catch {
      // 浏览器取消或事件失效时保持现状
    }
    return
  }
  useStore.getState().setConfirmDialog({
    title: t('header.installApp'),
    message: isIOS ? t('header.inSafariTapShareAtTheBottom') : t('header.chooseAddToHomeScreenOrInstall'),
    showCancel: false,
    confirmText: t('common.gotIt'),
    icon: 'info',
    action: () => {},
  })
}
