import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMessage, UiPressArgument } from 'claude-code'

import type { YankItem } from '../types'

const PANE = 'msg-yank'
const TITLE = 'Copy message  ↑↓/jk move · Enter copy · Esc close'
const WINDOW = 200
const PREVIEW_LINES = 5

// 패널을 열 때 찍어 둔 메시지 스냅샷. 필드가 바뀌면 shape 태그를 올린다.
const items = atom({ plugin: 'msg-yank', key: 'items' } as const, [], {
  shape: 'items-1',
})
const focused = atom({ plugin: 'msg-yank', key: 'focused' } as const, '', {
  shape: 'focused-1',
})

const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g
const FENCE = /^\s*(```|~~~)/

const keyOf = (item: YankItem) => `m${item.n}`

/** 사람이 고를 만한 메시지만 남기고 복사할 원문을 정리한다. */
export function toItems(messages: SessionMessage[]): YankItem[] {
  const out: YankItem[] = []
  for (const m of messages) {
    const text = m.role === 'user' ? m.text.replace(REMINDER, '').trim() : m.text.trim()
    if (text === '') continue
    if (m.role === 'user' && /^<(local-command|command-name|command-message)/.test(text)) continue
    out.push({ n: out.length + 1, role: m.role, text })
  }
  return out
}

/** markdown 기호를 걷어낸 한 줄. */
function plain(line: string): string {
  return line
    .replace(/^\s*(#{1,6}\s+|>\s*|[-*+]\s+(\[[ x]\]\s+)?|\d+[.)]\s+)/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 처음 나오는 의미 있는 줄(코드 펜스, 표 구분선 제외)을 width에 맞춰 줄인다. */
export function preview(text: string, width: number): string {
  const line =
    text
      .split('\n')
      .filter(l => !FENCE.test(l) && !/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(l))
      .map(plain)
      .find(l => l !== '') ?? ''
  return clip(line, width)
}

function clip(line: string, width: number): string {
  const room = Math.max(8, width)
  return line.length > room ? line.slice(0, room - 1) + '…' : line
}

export function codeBlocks(text: string): number {
  return Math.floor(text.split('\n').filter(l => FENCE.test(l)).length / 2)
}

export function size(n: number): string {
  return n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`
}

/** 현재 포커스 key에서 delta만큼 떨어진 행의 key. 양 끝에서는 멈춘다. */
export function step(list: YankItem[], current: string, delta: number): string | undefined {
  if (list.length === 0) return undefined
  const at = list.findIndex(item => keyOf(item) === current)
  const from = at === -1 ? list.length - 1 : at
  const to = Math.min(list.length - 1, Math.max(0, from + delta))
  return keyOf(list[to]!)
}

/** 포커스를 delta만큼 옮긴다. 옮길 행이 없으면 false. */
async function moveFocus($: EngineInterface, delta: number): Promise<boolean> {
  const target = step(await read($, items), await read($, focused), delta)
  if (target === undefined) return false
  await $.ui.focus({ requestId: PANE, key: target })
  return true
}

async function openPicker($: EngineInterface): Promise<void> {
  const got = await $.session.messages({ last: WINDOW })
  const list = 'deny' in got ? [] : toItems(got)
  await update($, items, () => list)
  const last = list.at(-1)
  await update($, focused, () => (last ? keyOf(last) : ''))
  await $.ui.open({ id: PANE, title: TITLE, focus: true, closeOnEscape: true })
  if (last) void $.ui.scroll({ in: PANE, to: { key: keyOf(last) } }).catch(() => undefined)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'yank',
      description: 'Pick a message of this session and copy it',
    })
    return next(e)
  })

  on('command.run', { command: 'yank' }, async $ => {
    await openPicker($)
    return {}
  })

  // vim처럼 j/k로도 위아래 행에 포커스를 옮긴다.
  on('ui.key', { component: 'Pane', requestId: PANE, key: 'j' }, async ($, e, next) =>
    e.ctrl || e.meta || !(await moveFocus($, 1)) ? next(e) : {},
  )
  on('ui.key', { component: 'Pane', requestId: PANE, key: 'k' }, async ($, e, next) =>
    e.ctrl || e.meta || !(await moveFocus($, -1)) ? next(e) : {},
  )

  // 포커스가 움직이면 미리보기를 갱신하고, 그 행이 늘 보이게 한다.
  on('ui.focus', { requestId: PANE }, async ($, e, next) => {
    const moved = await next(e)
    const element = e.element
    if (element !== undefined && element.startsWith('m')) {
      await update($, focused, () => element)
      void $.ui.scroll({ in: PANE, to: { key: element } }).catch(() => undefined)
    }
    return moved
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const list = await read($, items)
    const current = await read($, focused)
    const cols = e.props.bodyColumns ?? 80

    if (list.length === 0) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No messages to copy yet.</Text>
        </Box>
      )
    }

    const copy = (item: YankItem) => async (press: UiPressArgument) => {
      const res = await $.ui.copy({ text: item.text, surface: press.surface })
      if (res.isCopied) {
        $.ui.toast(`Copied #${item.n} · ${item.text.length.toLocaleString()} chars`)
        await $.ui.close({ id: PANE })
      } else {
        $.ui.toast(`Copy failed: ${res.reason}`)
      }
    }

    const rows = list.flatMap((item, i) => {
      const isUser = item.role === 'user'
      const code = codeBlocks(item.text)
      const meta = `${code > 0 ? ` ‹/›${code > 1 ? code : ''}` : ''}  ${size(item.text.length)}`
      const head = isUser ? `#${String(item.n).padStart(3)}  You     ` : `#${String(item.n).padStart(3)}    └ Claude `
      const room = cols - head.length - meta.length - 3
      const row = (
        <Button key={keyOf(item)} plain autoFocus={i === list.length - 1 ? true : undefined} onPress={copy(item)}>
          <Text dimColor>{head.slice(0, 5)}</Text>
          {isUser ? (
            <Text bold>{head.slice(5)}</Text>
          ) : (
            <Text color="claude">{head.slice(5)}</Text>
          )}
          {isUser ? <Text bold>{preview(item.text, room)}</Text> : preview(item.text, room)}
          <Text dimColor>{meta}</Text>
        </Button>
      )
      // 새 턴(내 메시지)마다 빈 줄로 구분한다.
      return isUser && i > 0 ? [<Text> </Text>, row] : [row]
    })

    const sel = list.find(item => keyOf(item) === current) ?? list.at(-1)!
    const body = sel.text.split('\n').filter(l => l.trim() !== '')
    const code = codeBlocks(sel.text)

    return (
      <Box flexDirection="column">
        <Box overflowY="scroll" flexDirection="column">
          {rows}
        </Box>
        <Box flexDirection="column" borderStyle="round" borderDimColor paddingX={1}>
          <Text>
            <Text bold>{`#${sel.n} ${sel.role === 'user' ? 'You' : 'Claude'}`}</Text>
            <Text dimColor>
              {` · ${sel.text.length.toLocaleString()} chars · ${body.length} lines${code > 0 ? ` · ${code} code block${code > 1 ? 's' : ''}` : ''}`}
            </Text>
          </Text>
          {body.slice(0, PREVIEW_LINES).map(line => (
            <Text dimColor={FENCE.test(line)}>
              {clip(line.replace(/\t/g, '  '), cols - 4)}
            </Text>
          ))}
          {body.length > PREVIEW_LINES && <Text dimColor>{`… +${body.length - PREVIEW_LINES} lines`}</Text>}
        </Box>
      </Box>
    )
  })
}
