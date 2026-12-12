import { describe, expect, it } from 'vitest'
import {
  completionExtension,
  languageExtension,
} from '../../../../../packages/ui/utils/codeEditorExtensions'

describe('codeEditorExtensions', () => {
  it('languageExtension retourne une extension non vide pour JS et TS, vide sinon', () => {
    expect(languageExtension('javascript')).toBeTruthy()
    expect(languageExtension('typescript')).toBeTruthy()
    expect(languageExtension(null)).toEqual([])
  })

  it('completionExtension retourne une extension pour JS et TS, vide pour null', () => {
    expect(completionExtension('javascript')).toBeTruthy()
    expect(completionExtension(null)).toEqual([])
  })
})
