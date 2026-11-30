---
layout: post
title: "화면을 그린 다음에 할 일 - React useEffect의 의존성 배열 3가지와 정리(clean-up) 함수"
date: 2026-11-30 09:50:00 +0900
categories: [React]
tags: [react, useeffect, hooks, cleanup, lifecycle]
mermaid: true
---

## 들어가며 (Situation)

지금까지의 실습([props]({{ site.baseurl }}{% post_url 2026-11-30-react-props-children %}), [state]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %}), [이벤트]({{ site.baseurl }}{% post_url 2026-11-30-react-event-controlled-input %}), [목록]({{ site.baseurl }}{% post_url 2026-11-30-react-list-rendering-key %}))은 모두 "사용자가 무언가를 하면 state를 바꾼다"였습니다. 그런데 화면이 처음 나타날 때 **서버에서 데이터를 받아 오거나**, 1초마다 시계를 갱신하는 일처럼 사용자의 행동 없이 해야 하는 작업이 있습니다. 이번 실습(`05_useEffect.jsx`)은 그런 작업을 등록하는 `useEffect`를 다룹니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. 설명은 React 공식 문서를 기준으로 했고, 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다.

## 문제 상황 (Task)

```jsx
// 예시 코드 — 하면 안 되는 패턴
function MenuList() {
    const [menus, setMenus] = useState([]);

    fetch('/menu/list').then(res => res.json()).then(setMenus);   // 렌더링 중에 요청

    return <ul>...</ul>;
}
```

컴포넌트 함수 본문에서 바로 API를 호출하면, 응답이 와서 `setMenus` → 리렌더링 → 함수 재실행 → 다시 `fetch` → … 가 **무한히 반복**됩니다. 컴포넌트 함수는 [화면을 계산하는 곳]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %})이지 외부 작업을 하는 곳이 아니기 때문입니다.

- 렌더링과 상관없는 작업(API 호출, 타이머)은 어디에 써야 할까요?
- "처음 한 번만", "이 값이 바뀔 때만" 실행하려면?
- 시작한 타이머는 언제 멈춰야 할까요?

## 해결 과정 (Action)

### 1. useEffect: 화면이 그려진 "이후"에 실행

> useEffect : 컴포넌트가 화면에 그려진 "이후"에 실행할 작업을 등록한다. (데이터 요청(Backend API 호출), 타이머 시작 등) — 수업 주석

```javascript
useEffect(() => { 실행할 코드 }, [의존성 배열]);
```

`useEffect`에 넘긴 함수는 렌더링 **도중**이 아니라, React가 [화면을 실제 DOM에 반영한 뒤]({{ site.baseurl }}{% post_url 2026-11-24-react-virtual-dom-createelement %}) 실행됩니다. 수업 주석의 설명이 이유를 잘 보여 줍니다.

> API 호출은 비동기 작업으로 이루어지며, 작업이 언제 마무리될 지를 알 수 없다. 따라서 사용자 화면에 드러나게 되는 컴포넌트를 먼저 띄워주고, API 응답이 도달하는 대로 컴포넌트에 데이터를 끼워 넣게 된다.

[비동기 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-async-timer-event-loop %})에서 "응답을 기다리느라 화면이 멈추면 안 된다"고 정리한 것을 React에서 구현하는 방법입니다.

```mermaid
sequenceDiagram
    participant R as React
    participant C as 컴포넌트
    participant D as 화면(DOM)
    participant E as effect
    R->>C: 렌더링 (함수 실행)
    C-->>R: 엘리먼트 반환
    R->>D: DOM 반영 (사용자가 화면을 봄)
    R->>E: 그 다음에 effect 실행 (API 호출, 타이머 시작)
    E->>R: 응답 도착 → setState
    R->>C: 리렌더링 → 데이터가 채워진 화면
```

### 2. 의존성 배열 3가지

수업에서는 세 가지 형태를 한 컴포넌트에 모두 넣고, 버튼 클릭과 입력을 하며 콘솔을 비교했습니다.

```jsx
function EffectTest() {
    const [count, setCount] = useState(0);
    const [text, setText] = useState('');

    // 1. 의존성 배열 없음
    useEffect(() => {
        console.log("[의존성 배열 없음.] 렌더링 이후에 시작");
    });

    // 2. 빈 배열
    useEffect(() => {
        console.log("[빈 배열.] 마운트 시 1번만 실행된다.");
    }, []);

    // 3. [count]
    useEffect(() => {
        console.log("[count] 관리하는 count 가 바뀔 때만 실행된다.");
    }, [count]);

    console.log("EffectTest 컴포넌트 렌더링!");

    return (
        <>
            <h2>count: {count}</h2>
            <button onClick={() => setCount(count + 1)}>+ 1</button>
            <input value={text} onChange={e => setText(e.target.value)} placeholder="입력해서 콘솔 확인"/>
        </>
    );
}
```

콘솔 결과를 상황별로 정리하면 다음과 같습니다.

| 상황 | ① 배열 없음 | ② `[]` | ③ `[count]` |
|------|:----------:|:------:|:----------:|
| 처음 화면에 나타남 (마운트) | 실행 | 실행 | 실행 |
| `+ 1` 클릭 (count 변경) | 실행 | — | 실행 |
| 입력창에 타이핑 (text 변경) | 실행 | — | — |

| 형태 | 실행 시점 | 쓰는 경우 |
|------|----------|----------|
| `useEffect(fn)` | **매 렌더링 후** | 거의 쓰지 않음 (수업 주석: "state가 변경되면 리렌더링될 때마다 실행되는" 문제) |
| `useEffect(fn, [])` | **마운트 후 한 번** | 화면이 처음 열릴 때 목록 조회 등 **대부분의 API 호출** |
| `useEffect(fn, [a, b])` | 마운트 후 + **a나 b가 바뀌었을 때** | 검색어·페이지 번호·선택한 id가 바뀔 때마다 다시 조회 |

React는 렌더링이 끝날 때마다 의존성 배열의 각 값을 **이전 렌더링의 값과 비교(`Object.is`)**해서 하나라도 다르면 effect를 실행합니다. 빈 배열은 비교할 값이 없으므로 처음 한 번만 실행되고, 배열을 생략하면 비교 없이 매번 실행됩니다.

```mermaid
flowchart TD
    R[렌더링 완료] --> Q{의존성 배열}
    Q -->|생략| A[항상 실행]
    Q -->|"[]"| B{첫 렌더링?}
    B -->|예| A
    B -->|아니오| N[건너뜀]
    Q -->|"[count]"| C{count 가 이전과 다른가?}
    C -->|예| A
    C -->|아니오| N
```

**의존성 배열에 무엇을 넣을까?** effect 안에서 **읽는 state·props**는 모두 넣는 것이 원칙입니다. 넣지 않으면 effect가 옛날 값을 계속 쓰게 됩니다. 반대로 effect 안에서 **바꾸는 state**를 넣으면 "바꿈 → 재실행 → 또 바꿈"의 무한 반복이 생길 수 있습니다. 수업 주석의 "조심해야 할 것?"이 이 부분입니다.

### 3. 정리(clean-up) 함수: 시작한 것은 끝내야 한다

> effect에서 함수를 return 하면, 컴포넌트가 사라질 때(언마운트) 또는 effect가 다시 실행되기 직전에 실행된다. 타이머처럼 effect에서 시작한 작업은 정리 함수에서 종료해야 한다. (안 하면 계속 동작한다) — 수업 주석

실습은 1초마다 현재 시간을 보여 주는 `Timer`와, 이를 보였다 숨기는 토글 버튼입니다.

```jsx
export default function Effect() {
    const [isShow, setIsShow] = useState(false);

    return (
        <>
            <button onClick={() => setIsShow(!isShow)}>타이머 토글</button>
            {isShow && <Timer/>}
        </>
    );
}
```

`{isShow && <Timer/>}`는 [조건부 렌더링]({{ site.baseurl }}{% post_url 2026-11-24-react-jsx-fragment %})입니다. `isShow`가 `true`면 `Timer`가 화면에 나타나고(**마운트**), `false`가 되면 사라집니다(**언마운트**).

```jsx
// 예시 코드 — 수업 TODO 4 의 완성 형태
function Timer() {
    // 처음 한 번만 계산 (지연 초기화)
    const [time, setTime] = useState(() => new Date().toLocaleTimeString());

    useEffect(() => {
        const id = setInterval(() => {
            console.log('tick');
            setTime(new Date().toLocaleTimeString());
        }, 1000);

        return () => {
            clearInterval(id);      // 정리 함수 : 사라질 때 타이머 종료
        };
    }, []);

    return <h2>현재 시간: {time}</h2>;
}
```

| 단계 | 일어나는 일 |
|------|-----------|
| 토글 ON (마운트) | 렌더링 → effect 실행 → `setInterval` 시작, 1초마다 `tick` |
| 토글 OFF (언마운트) | React가 정리 함수 실행 → `clearInterval`, `tick` 멈춤 |
| 정리 함수가 **없다면** | 화면에서 사라져도 타이머는 계속 돌며 `tick`이 찍힘 |

수업 TODO는 정리 함수 없이 먼저 토글해 보고 "숨긴 뒤에도 tick이 계속 찍히는 것"을 확인하게 했습니다. 컴포넌트는 사라졌지만 [브라우저에 맡긴 타이머]({{ site.baseurl }}{% post_url 2026-11-20-javascript-async-timer-event-loop %})는 React와 무관하게 계속 돌기 때문입니다. 토글을 여러 번 하면 타이머가 하나씩 더 쌓여 메모리와 CPU를 낭비합니다(메모리 누수).

```mermaid
sequenceDiagram
    participant U as 사용자
    participant T as Timer 컴포넌트
    participant B as 브라우저 타이머
    U->>T: 토글 ON (마운트)
    T->>B: setInterval 시작 (effect)
    B-->>T: 1초마다 tick → setTime
    U->>T: 토글 OFF (언마운트)
    T->>B: 정리 함수 → clearInterval
    Note over B: 정리 함수가 없으면 여기서도 계속 tick
```

정리 함수는 언마운트 때만이 아니라, 의존성 배열의 값이 바뀌어 **effect가 다시 실행되기 직전**에도 실행됩니다. "이전 effect가 벌인 일을 정리하고 새 effect를 시작"하는 순서입니다. 이 성질은 [다음 글]({{ site.baseurl }}{% post_url 2026-11-30-react-fetch-pokemon %})의 포켓몬 도감에서 이전 요청 결과를 무시하는 데 쓰입니다.

| effect에서 시작한 일 | 정리 함수에서 할 일 |
|---------------------|------------------|
| `setInterval` / `setTimeout` | `clearInterval` / `clearTimeout` |
| `addEventListener` | `removeEventListener` |
| API 요청 | 응답 무시 표시(`ignore = true`) 또는 요청 취소 |

**지연 초기화: `useState(() => 값)`**

`Timer`의 `useState(() => new Date().toLocaleTimeString())`는 초기값 대신 **함수**를 넘겼습니다. [state 글]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %})에서 정리했듯 초기값은 처음 한 번만 쓰이는데, `useState(new Date()...)`처럼 값을 넘기면 그 계산은 리렌더링 때마다 실행되고 버려집니다. 함수를 넘기면 React가 **처음 한 번만** 호출합니다.

### 4. 생명주기로 보면

```mermaid
flowchart LR
    M["마운트<br/>(화면에 나타남)"] -->|"effect 실행"| U["업데이트<br/>(state/props 변경 → 리렌더링)"]
    U -->|"의존성 변경 시<br/>정리 → effect 재실행"| U
    U --> X["언마운트<br/>(화면에서 사라짐)"]
    X -->|정리 함수 실행| E[끝]
```

[Servlet 생명주기 글]({{ site.baseurl }}{% post_url 2026-10-21-servlet-lifecycle-init-service-destroy %})의 `init()` → `service()` → `destroy()`와 비교해 볼 수 있습니다. 컴포넌트가 나타날 때 시작하고(effect), 사라질 때 정리(clean-up)합니다. `destroy()`에서 자원을 반납했듯, 정리 함수에서 타이머와 리스너를 반납합니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 렌더링과 무관한 외부 작업(API 호출, 타이머)은 컴포넌트 본문이 아니라 `useEffect`에 등록하며, 화면이 DOM에 반영된 뒤 실행됩니다.
- 의존성 배열이 없으면 매 렌더링 후, `[]`이면 마운트 때 한 번, `[값]`이면 마운트와 그 값이 바뀔 때 실행됩니다. 대부분의 API 호출은 `[]`, 조건에 따라 다시 조회할 때는 `[값]`을 씁니다.
- effect에서 읽는 state·props는 의존성 배열에 넣고, effect에서 바꾸는 state를 넣을 때는 무한 반복에 주의합니다.
- effect가 반환한 정리 함수는 언마운트 때와 effect 재실행 직전에 실행되며, 타이머·리스너처럼 시작한 작업을 여기서 종료하지 않으면 계속 동작합니다.
- 초기값 계산은 `useState(() => 계산)`으로 처음 한 번만 하게 할 수 있습니다.

## 더 학습하면 좋은 개념

- **StrictMode에서 effect가 두 번 실행되는 이유** — 개발 모드에서 마운트 → 정리 → 다시 마운트를 일부러 실행해, 정리 함수를 빠뜨린 실수를 찾게 해 줍니다.
- **You Might Not Need an Effect** — 계산으로 끝나는 일이나 이벤트로 처리할 일을 effect에 넣지 않는 기준입니다.
- **`useRef`** — 리렌더링 없이 값을 보관하거나 DOM 요소에 접근하는 Hook입니다(타이머 id 보관 등).
- **커스텀 Hook** — `useInterval`, `useFetch`처럼 effect 로직을 재사용 가능한 함수로 묶는 방법입니다.

## 참고 자료

- [React - Synchronizing with Effects](https://react.dev/learn/synchronizing-with-effects)
- [React - useEffect](https://react.dev/reference/react/useEffect)
- [React - Lifecycle of Reactive Effects](https://react.dev/learn/lifecycle-of-reactive-effects)
- [React - You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect)
- [React - useState (Avoiding recreating the initial state)](https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state)
- [MDN - setInterval()](https://developer.mozilla.org/en-US/docs/Web/API/Window/setInterval)
