import { expect, test } from 'claude-code/testing'
import type { SessionMessage } from 'claude-code'

import { codeBlocks, preview, size, step } from '../hooks/register.js'

const PANE = {
  plugin: 'msg-yank',
  component: 'Pane',
  requestId: 'msg-yank',
  surface: 'terminal',
  props: {
    title: 'Copy message',
    isFocused: true,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const MESSAGES: SessionMessage[] = [
  { role: 'user', text: '첫 질문\n<system-reminder>숨김</system-reminder>', toolUses: [] },
  { role: 'assistant', text: '', toolUses: [] },
  { role: 'user', text: '', toolUses: [], toolResults: [] },
  { role: 'user', text: '<command-name>/copy</command-name>', toolUses: [] },
  { role: 'assistant', text: '## 답변\n\n```ts\nconst a = 1\n```', toolUses: [] },
]

test('/yank 로 패널을 열고, Enter 로 고른 메시지 원문을 복사한다', async ($, on) => {
  const opened: unknown[] = []
  const copied: string[] = []
  const closed: string[] = []
  on('session.messages', () => ({ value: MESSAGES }))
  on('ui.open', (_, e) => (opened.push(e), { value: { isPlaced: true } }))
  on('ui.scroll', () => ({}))
  on('ui.copy', (_, e) => (copied.push(e.text), { value: { isCopied: true } }))
  on('ui.close', (_, e) => (closed.push(e.id), { value: undefined }))
  await $.command.run({
    command: 'yank',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  })
  expect(opened.length).toBe(1)

  const ui = await $.ui.mount(PANE)
  // 빈 메시지와 명령 기록은 빠지고 두 개만 남는다
  // 내 메시지는 턴 머리, Claude 응답은 들여 쓰고 markdown 기호를 걷어 낸 미리보기와 코드블록 표시를 붙인다
  expect((await ui.find({ type: 'Button', key: 'm1' }))?.text).toMatch(/^#  1 +You +첫 질문 +4$/)
  expect((await ui.find({ type: 'Button', key: 'm2' }))?.text).toMatch(/^#  2 +└ Claude 답변 ‹\/› +28$/)
  // 아래 미리보기 칸은 포커스된(가장 최근) 메시지를 보여준다
  expect((await ui.find({ type: 'Text', text: /^#2 Claude/ })) === undefined).toBe(false)
  expect((await ui.find({ type: 'Text', text: /1 code block$/ })) === undefined).toBe(false)
  expect(await ui.find({ type: 'Button', key: 'm3' })).toBeUndefined()

  await ui.press({ key: 'm2' })
  expect(copied).toEqual(['## 답변\n\n```ts\nconst a = 1\n```'])
  expect(closed).toEqual(['msg-yank'])

  await ui.press({ key: 'm1' })
  expect(copied[1]).toBe('첫 질문')
  await ui.unmount()
})

test('메시지가 없으면 안내 문구를 보여준다', async $ => {
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text' }))?.text).toBe('No messages to copy yet.')
  await ui.unmount()
})

test('미리보기는 markdown 기호와 코드 펜스를 걷어낸 첫 의미 있는 줄이다', async () => {
  expect(preview('```ts\ncode\n```', 40)).toBe('code')
  expect(preview('\n\n## **제목** 입니다\n본문', 40)).toBe('제목 입니다')
  expect(preview('- [x] [링크](http://a) 확인', 40)).toBe('링크 확인')
  expect(preview('a'.repeat(30), 10)).toBe('a'.repeat(9) + '…')
  expect(codeBlocks('```\na\n```\n```\nb\n```')).toBe(2)
  expect(size(1840)).toBe('1.8k')
})

test('j/k 이동은 다음/이전 행으로 가고 양 끝에서 멈춘다', () => {
  const list = [1, 2, 3].map(n => ({ n, role: 'user' as const, text: `m${n}` }))
  expect(step(list, 'm2', 1)).toBe('m3')
  expect(step(list, 'm2', -1)).toBe('m1')
  expect(step(list, 'm3', 1)).toBe('m3')
  expect(step(list, 'm1', -1)).toBe('m1')
  // 기록된 포커스가 없으면 가장 최근 행에서 출발한다
  expect(step(list, '', -1)).toBe('m2')
  expect(step([], 'm1', 1)).toBeUndefined()
})
