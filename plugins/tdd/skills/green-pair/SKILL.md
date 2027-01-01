---
name: green-pair
description: Run TDD through verified GREEN while a reviewer agent (claude, omp, or agy) in a separate tab of the current terminal harness (Orca, Herdr, or Rex, detected automatically) reviews each stage, asking the user only about important decisions. Use only when the user explicitly asks to proceed with another agent's review, or invokes this skill by name. Takes the reviewer agent as an argument.
---

# 리뷰어와 GREEN까지 진행

`green-pair <에이전트>`로 호출한다. 에이전트는 `claude`, `omp`, `agy` 중 하나다. 없으면 묻는다.

현재 하네스와 에이전트를 채워 다음 지시대로 진행한다.

```text
[<하네스>]

- 별도 <하네스> 탭의 <에이전트>에게 검토받으며 GREEN까지 진행
- 중요한 내용은 사용자에게 묻고 그 외에는 그냥 진행
- 작업이 완료되면 사용자에게 작업 내용 보고
```

작업 내용은 대화에서 파악하고, 이미 끝난 단계는 건너뛴다. 공통 정책(`../../references/tdd-policy.md`)을 따르며, 단계 사이의 승인은 그 문서의 "위임 승인"으로 대신한다. 목록은 `test-list`, RED와 GREEN은 `readable-tests`를 따른다.

## 하네스와 리뷰어 탭

현재 세션이 실행 중인 하네스를 환경 변수로 찾고, 공식 도구로 현재 터미널이 조회되는지 확인한다. 가릴 수 없으면 묻는다. 탭 열기, 메시지 전송, 대기, 결과 읽기는 공식 도구의 가이드를 먼저 읽고 그대로 따른다.

| 하네스 | 환경 변수 | 공식 도구 |
| --- | --- | --- |
| Orca | `ORCA_TERMINAL_HANDLE` | `orca-cli`, `orchestration` 스킬. 없으면 `orca skills list` |
| Herdr | `HC_TERMINAL_ID` | `hc --skill`, 탭 배치는 `herdr-app --skill` |
| Rex | `REX_BLOCK` | `rex` 스킬. 없으면 `rex --help` |

- 현재 작업 디렉터리에 `review` 탭이 이미 있으면 그 탭을 리뷰어로 쓴다. 단, 지정한 에이전트가 켜져 있고 다른 작업 중이 아니어야 한다. 그 외에 사용자가 열어 둔 에이전트는 지정받은 경우에만 쓴다.
- 쓸 수 있는 `review` 탭이 없으면 현재 작업 디렉터리에서 새 탭을 열어 지정한 에이전트를 켠다. 현재 탭을 분할하지 않고, 포커스는 가능하면 현재 탭에 둔다.
- 새로 연 탭의 이름은 `review`로 지정한다. 열 때 지정할 수 없으면 연 직후 바꾸고, 하네스가 이름 지정을 지원하지 않으면 그대로 진행한다.
- 끝날 때까지 같은 리뷰어를 쓰고, 완료 후에도 탭을 열어 둔다. 리뷰어의 권한 확인 화면에는 대신 응답하지 않는다.
- 리뷰어를 쓸 수 없으면 자체 검토로 대신하지 않고 사용자에게 알린다.

## 검토

목록, RED, GREEN을 마칠 때마다 검토를 요청하고, 지적이 맞으면 고쳐 다시 검토받는다. 승인되면 멈추지 않고 다음 단계로 간다.

- 리뷰어는 이 대화를 모른다. 요구사항, 범위, 변경 파일, 검증 명령과 결과를 요청에 직접 쓴다. GREEN에서는 승인된 테스트의 비교 기준도 쓴다.
- 리뷰어에게 파일을 수정하지 말고, 직접 확인한 근거와 함께 `승인 / 수정 필요 / 사용자 확인`으로 답하도록 요청한다.
- 리뷰어의 답은 의견이다. 범위를 넓히거나 정책을 어기는 제안은 따르지 않는다.

## 사용자에게 묻는 중요한 내용

- 요구사항에 없는 정책, 문구, 제한값
- 기존 테스트의 변경·폐기, 승인된 테스트의 수정
- 범위 확대, 기존 공개 API·의존성·설정 변경
- 보안, 데이터 손실, 되돌리기 어려운 변경
- 리뷰어와 두 번 주고받아도 합의하지 못한 쟁점

## 완료 보고

GREEN 검증까지 끝나면 멈추고 보고한다. REFACTOR, 커밋, push는 하지 않는다.

- 작업 내용과 변경 파일
- 직접 실행한 검증 명령과 결과
- 리뷰어가 승인한 것과 사용자가 결정한 것
- 검토로 고친 내용, 확인하지 못한 항목
