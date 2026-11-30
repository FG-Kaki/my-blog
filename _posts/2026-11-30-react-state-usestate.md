---
layout: post
title: "let을 바꿨는데 화면이 안 바뀐다 - React state와 useState, 리렌더링, setCount를 세 번 불러도 1만 오르는 이유"
date: 2026-11-30 09:20:00 +0900
categories: [React]
tags: [react, state, usestate, rerender, hooks]
mermaid: true
---

## 들어가며 (Situation)

[props 글]({{ site.baseurl }}{% post_url 2026-11-30-react-props-children %})에서 부모가 주는 읽기 전용 값을 정리했습니다. 이번 실습(`02_state.jsx`)은 컴포넌트가 **스스로 바꿀 수 있는 값**, state를 다룹니다. 버튼을 누르면 숫자가 올라가는 카운터를 만들면서, "값을 바꾸면 왜 화면이 바뀌는가"를 확인했습니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. 설명은 React 공식 문서를 기준으로 했고, 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다.

## 문제 상황 (Task)

수업은 일부러 일반 변수로 먼저 만들어 봤습니다.

```jsx
function Counter() {
    console.log('렌더링!');

    let count = 0;

    const onClickPlusOne = () => {
        count = count + 1;
        console.log(`count: ${count}`);   // 1, 2, 3 ... 증가
    };

    return (
        <>
            <h1>count : {count}</h1>        {/* 계속 0 */}
            <button onClick={onClickPlusOne}>+ 1</button>
        </>
    );
}
```

버튼을 누르면 콘솔의 `count`는 1, 2, 3으로 올라가는데 화면은 **계속 0**입니다. `렌더링!`도 처음 한 번만 찍힙니다.

- 값은 바뀌었는데 왜 화면은 그대로일까요?
- React가 "값이 바뀌었으니 다시 그려야 한다"는 것을 어떻게 알게 할까요?

## 해결 과정 (Action)

### 1. 왜 let으로는 안 될까

[createElement 글]({{ site.baseurl }}{% post_url 2026-11-24-react-virtual-dom-createelement %})에서 정리한 것처럼 React 컴포넌트는 **엘리먼트를 반환하는 함수**이고, 화면은 이 함수가 반환한 엘리먼트로 그려집니다. 화면을 바꾸려면 React가 **함수를 다시 호출해 새 엘리먼트를 받아야** 합니다.

`let count`를 바꾸는 것은 JavaScript 변수 하나를 바꿀 뿐, React는 그 사실을 모릅니다. 그래서 함수를 다시 호출하지 않고, 화면은 처음 그린 0에서 멈춥니다. 설령 다른 이유로 함수가 다시 호출되더라도 `let count = 0;` 줄이 다시 실행되어 0으로 돌아갑니다. 함수의 지역 변수는 호출이 끝나면 사라지기 때문입니다.

| 문제 | 원인 |
|------|------|
| 화면이 안 바뀜 | React가 변경을 몰라서 컴포넌트를 다시 실행하지 않음 |
| 다시 실행돼도 0 | 지역 변수는 함수 호출마다 새로 만들어짐 |

필요한 것은 두 가지입니다. **호출 사이에도 값을 기억하는 저장소**, 그리고 **값이 바뀌면 React에게 알리는 방법**입니다.

### 2. useState: 기억하는 값 + 바꾸는 함수

```jsx
import { useState } from 'react';

function Counter() {
    console.log('렌더링!');      // state 가 바뀔 때마다 출력

    const [count, setCount] = useState(0);

    const onClickPlusOne = () => {
        setCount(count + 1);
        console.log(`count: ${count}`);
    };

    return (
        <>
            <h1>count : {count}</h1>
            <button onClick={onClickPlusOne}>+ 1</button>
            <button onClick={() => setCount(0)}>초기화</button>
        </>
    );
}
```

> `const [값, setter함수] = useState(초기값);` — 수업 주석의 기본 문법

| 부분 | 의미 |
|------|------|
| `useState(0)` | 초기값 0인 state를 만든다 |
| `count` | 현재 state 값 (읽기용) |
| `setCount` | state를 바꾸는 **유일한 방법**. 호출하면 리렌더링을 예약 |
| `[count, setCount]` | `useState`가 반환한 배열을 [배열 구조 분해]({{ site.baseurl }}{% post_url 2026-11-18-javascript-spread-destructuring-copy %})로 받음 |

이제 버튼을 누르면 화면이 1, 2, 3으로 바뀌고, 콘솔에 `렌더링!`이 클릭마다 찍힙니다.

```mermaid
sequenceDiagram
    participant U as 사용자
    participant C as Counter()
    participant R as React
    R->>C: 1회차 호출 (count = 0)
    C-->>R: <h1>count : 0</h1>
    U->>C: + 1 클릭 → setCount(1)
    C->>R: "count 를 1로 바꿔 줘"
    R->>R: state 저장소의 값 1로 갱신
    R->>C: 2회차 호출 (리렌더링, count = 1)
    C-->>R: <h1>count : 1</h1>
    R->>R: 이전 엘리먼트와 비교 → 숫자만 다름 → DOM 수정
```

`useState`가 돌려주는 값은 함수의 지역 변수처럼 보이지만, 실제로는 **React가 컴포넌트 바깥에 보관**합니다. 함수가 다시 호출될 때 `useState(0)`의 `0`은 무시되고(초기값은 처음 한 번만 사용), 저장된 최신 값이 반환됩니다. 그리고 `setCount`를 부르면 React가 값을 바꾸고 컴포넌트를 **다시 실행(리렌더링)**합니다. [가상 DOM 비교]({{ site.baseurl }}{% post_url 2026-11-24-react-virtual-dom-createelement %})가 실제로 일어나는 순간입니다.

| 비교 | 일반 변수 (`let`) | state (`useState`) |
|------|------------------|-------------------|
| 값 보관 | 함수 호출마다 새로 생성 | React가 호출 사이에 보관 |
| 바꾸는 법 | `count = count + 1` | `setCount(count + 1)` |
| 바꾸면 | 화면 그대로 | 리렌더링 → 화면 갱신 |
| 쓰는 곳 | 화면과 무관한 계산용 | **화면에 보이는 바뀌는 값** |

[props]({{ site.baseurl }}{% post_url 2026-11-30-react-props-children %})와도 구분됩니다. props는 부모가 주는 **읽기 전용** 값, state는 컴포넌트가 **스스로 관리하고 바꾸는** 값입니다.

### 3. setCount 직후의 count는 아직 옛날 값이다

```jsx
const onClickPlusOne = () => {
    setCount(count + 1);
    console.log(`count: ${count}`);   // 화면은 1인데 콘솔은 0
};
```

처음 클릭했을 때 화면은 1이 되지만 콘솔에는 `count: 0`이 찍힙니다. `setCount`는 값을 **즉시** 바꾸지 않습니다. "다음 렌더링에서는 이 값으로 해 달라"고 **예약**할 뿐입니다. 지금 실행 중인 이벤트 핸들러 안의 `count`는 이번 렌더링 때 받은 값(0)으로 고정되어 있습니다.

React 공식 문서는 이를 **스냅샷**에 비유합니다. 각 렌더링은 그 시점의 state 값을 찍어 둔 사진과 같고, 그 렌더링에서 만든 이벤트 핸들러는 그 사진 속 값을 봅니다. 바뀐 값은 다음 렌더링(다음 사진)에서 보입니다.

### 4. setCount(count + 1)을 세 번 부르면?

```jsx
// 예시 코드 — 수업 TODO 2 의 첫 단계
const onClickPlusThree = () => {
    setCount(count + 1);
    setCount(count + 1);
    setCount(count + 1);
};
```

3이 오를 것 같지만 **1만** 오릅니다. count가 0일 때 세 줄은 모두 `setCount(0 + 1)`, 즉 "1로 바꿔 줘"를 세 번 말한 것과 같습니다.

> setter를 호출해도 state는 즉시 바뀌지 않고, 이벤트 핸들러가 끝난 뒤 한 번에 반영된다. 그래서 setCount(count + 1)을 세 번 호출해도 1만 증가한다. — 수업 주석

React는 한 이벤트 핸들러 안의 state 변경을 모아 두었다가 **핸들러가 끝난 뒤 한 번에** 처리합니다(일괄 처리, batching). 리렌더링도 세 번이 아니라 한 번만 일어납니다. 덕분에 여러 state를 바꿔도 불필요하게 여러 번 다시 그리지 않습니다.

### 5. 이전 값을 기준으로: setCount(prev => prev + 1)

```jsx
const onClickPlusThree = () => {
    // 이전 state 를 전달 받아 +1 씩 더해주는 함수 호출
    setCount(prev => prev + 1);
    setCount(prev => prev + 1);
    setCount(prev => prev + 1);
};
```

setter에 **값** 대신 **함수**를 넘기면, React는 대기열에 쌓인 순서대로 그 함수에 **직전 결과**를 넣어 계산합니다. 이것을 **업데이트 함수**라고 합니다.

| 대기열 | `prev` | 결과 |
|--------|--------|------|
| `prev => prev + 1` | 0 | 1 |
| `prev => prev + 1` | 1 | 2 |
| `prev => prev + 1` | 2 | 3 |

```mermaid
flowchart LR
    subgraph byValue ["setCount(count + 1) × 3"]
        A1["1로"] --> A2["1로"] --> A3["1로"] --> AR["결과 1"]
    end
    subgraph byFunc ["setCount(prev => prev + 1) × 3"]
        B1["0→1"] --> B2["1→2"] --> B3["2→3"] --> BR["결과 3"]
    end
```

| 쓰는 법 | 의미 | 쓰는 경우 |
|--------|------|----------|
| `setCount(5)` | "5로 바꿔" | 이전 값과 무관하게 정해진 값 (초기화 `setCount(0)`) |
| `setCount(count + 1)` | "이번 렌더링 값 + 1로 바꿔" | 한 번만 바꿀 때 |
| `setCount(prev => prev + 1)` | "직전 결과 + 1로 바꿔" | **이전 값을 기준으로 여러 번** 바꾸거나, 비동기 콜백 안에서 바꿀 때 |

`prev`라는 이름은 관례이고 아무 이름이나 써도 됩니다. 이전 값을 기준으로 계산하는 변경은 업데이트 함수를 쓰는 습관이 안전합니다. [포켓몬 도감]({{ site.baseurl }}{% post_url 2026-11-30-react-fetch-pokemon %})의 이전/다음 버튼도 `setId(prev => prev + 1)`로 작성했습니다.

### 6. 초기화와 이벤트 연결

```jsx
<button onClick={() => setCount(0)}>초기화</button>
```

`onClick={setCount(0)}`이라고 쓰면 **화면을 그리는 도중에** `setCount(0)`이 실행되고, 그게 또 리렌더링을 일으켜 무한 반복 오류가 납니다. 실행할 코드는 `() => setCount(0)`처럼 **함수로 감싸서** 넘깁니다. [이벤트 글]({{ site.baseurl }}{% post_url 2026-11-18-javascript-event-handler-form-event %})에서 "등록할 때는 `fn()`이 아니라 `fn`을 넘긴다"고 정리했던 것과 같은 원리입니다.

### 7. Hook 사용 규칙

`useState`처럼 `use`로 시작하는 React 함수를 **Hook**이라고 합니다. 공식 문서가 정한 규칙이 있습니다.

- 컴포넌트 함수(또는 다른 Hook)의 **최상위**에서만 호출합니다. `if`, `for`, 중첩 함수 안에서 호출하지 않습니다.
- React는 Hook을 **호출 순서**로 구분합니다. 조건에 따라 호출 순서가 바뀌면 어느 state가 어느 것인지 뒤섞입니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 일반 변수를 바꿔도 React는 모르기 때문에 화면이 바뀌지 않고, 지역 변수는 호출마다 초기화됩니다.
- `const [값, setter] = useState(초기값)`으로 만든 state는 React가 렌더링 사이에 보관하며, setter를 호출하면 컴포넌트가 다시 실행되어 화면이 갱신됩니다.
- setter는 값을 즉시 바꾸지 않고 다음 렌더링을 예약합니다. 현재 핸들러 안의 state는 이번 렌더링의 스냅샷 값입니다.
- 한 핸들러 안의 변경은 모아서 한 번에 처리되므로 `setCount(count + 1)` 세 번은 1만 올리고, `setCount(prev => prev + 1)` 업데이트 함수는 직전 결과를 이어받아 3을 올립니다.
- 이벤트에는 `() => setCount(0)`처럼 함수를 넘기고, Hook은 컴포넌트 최상위에서만 호출합니다.

## 더 학습하면 좋은 개념

- **객체·배열 state** — state에 객체나 배열을 담을 때 원본을 수정하지 않고 새로 만들어야 하는 이유입니다. [이벤트 글]({{ site.baseurl }}{% post_url 2026-11-30-react-event-controlled-input %})과 [반복 렌더링 글]({{ site.baseurl }}{% post_url 2026-11-30-react-list-rendering-key %})에서 이어집니다.
- **지연 초기화(`useState(() => 계산)`)** — 초기값 계산이 무거울 때 처음 한 번만 계산하는 방법입니다. [useEffect 글]({{ site.baseurl }}{% post_url 2026-11-30-react-useeffect-dependency-cleanup %})의 타이머에서 나옵니다.
- **`useReducer`** — state 변경 로직이 복잡할 때 한곳에 모으는 Hook입니다.
- **StrictMode의 이중 렌더링** — 개발 모드에서 컴포넌트를 두 번 호출해 실수를 찾아 주는 기능입니다.

## 참고 자료

- [React - State: A Component's Memory](https://react.dev/learn/state-a-components-memory)
- [React - Render and Commit](https://react.dev/learn/render-and-commit)
- [React - State as a Snapshot](https://react.dev/learn/state-as-a-snapshot)
- [React - Queueing a Series of State Updates](https://react.dev/learn/queueing-a-series-of-state-updates)
- [React - useState](https://react.dev/reference/react/useState)
- [React - Rules of Hooks](https://react.dev/reference/rules/rules-of-hooks)
