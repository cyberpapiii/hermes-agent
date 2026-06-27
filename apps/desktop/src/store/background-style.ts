import { atom } from 'nanostores'

import { persistString, storedString } from '@/lib/storage'

export type BackgroundStyle = 'textured' | 'solid'

const KEY = 'hermes.desktop.backgroundStyle.v1'

function normalize(value: string | null): BackgroundStyle {
  return value === 'textured' ? 'textured' : 'solid'
}

export const $backgroundStyle = atom<BackgroundStyle>(typeof window === 'undefined' ? 'solid' : normalize(storedString(KEY)))

export function setBackgroundStyle(style: BackgroundStyle): void {
  $backgroundStyle.set(style)
}

if (typeof window !== 'undefined') {
  $backgroundStyle.subscribe(style => persistString(KEY, style))
}
