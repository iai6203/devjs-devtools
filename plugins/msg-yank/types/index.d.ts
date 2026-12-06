export type YankItem = {
  /** 1부터 시작하는 표시 번호 (오래된 메시지가 1) */
  n: number
  role: 'user' | 'assistant'
  /** 복사할 markdown 원문 */
  text: string
}

declare module 'claude-code' {
  interface PluginState {
    'msg-yank': {
      items: Shaped<YankItem[]>
      /** 포커스가 놓인 행의 key (`m12`), 없으면 '' */
      focused: Shaped<string>
    }
  }
}
