---
layout: post
title: "입력창의 값을 state가 쥐고 있다 - React 이벤트 처리와 제어 컴포넌트, 객체 state 하나로 폼 관리하기"
date: 2026-11-30 09:30:00 +0900
categories: [React]
tags: [react, event, controlled-component, form, state]
mermaid: true
---

## 들어가며 (Situation)

[state 글]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %})에서 버튼 클릭으로 숫자 state를 바꿨습니다. 이번 실습(`03_event.jsx`)은 **입력창**의 값을 state로 관리하는 회원가입 폼입니다. [JavaScript 폼 이벤트 글]({{ site.baseurl }}{% post_url 2026-11-18-javascript-event-handler-form-event %})에서 `$form.username.value`로 직접 읽고 쓰던 것을 React 방식으로 바꿔 봤습니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. 설명은 React 공식 문서와 MDN을 기준으로 했고, 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다.

## 문제 상황 (Task)

- React에서 이벤트는 어떻게 연결할까요? HTML의 `onclick`과 무엇이 다를까요?
- 입력창의 값은 DOM에 있는데, React의 state와 어떻게 맞출까요?
- 입력칸이 이름, 이메일, 전화번호… 여러 개면 state와 핸들러를 칸마다 만들어야 할까요?
- "초기화" 버튼을 누르면 입력창까지 비우려면?

## 해결 과정 (Action)

### 1. React 이벤트 처리 규칙

수업 주석에 정리된 규칙은 세 가지입니다.

| 규칙 | HTML / DOM | React |
|------|-----------|-------|
| 이름은 카멜 표기 | `onclick`, `onchange` | `onClick`, `onChange` |
| 넘기는 것 | 코드 **문자열** `onclick="save()"` | **함수** `onClick={save}` |
| 연결 대상 | 요소 | **DOM 요소**(`button`, `input` 등)에만 |

세 번째 규칙은 놓치기 쉽습니다.

```jsx
// 예시 코드
<MyButton onClick={save}/>      // 컴포넌트에 준 onClick 은 이벤트가 아니라 그냥 props
```

```jsx
// 예시 코드 — 컴포넌트 안에서 실제 DOM 요소에 다시 연결해야 동작
function MyButton({ onClick }) {
    return <button onClick={onClick}>저장</button>;
}
```

컴포넌트 태그에 쓴 `onClick`은 [props]({{ site.baseurl }}{% post_url 2026-11-30-react-props-children %})로 전달될 뿐입니다. 클릭을 실제로 받는 것은 브라우저의 DOM 요소이므로, 컴포넌트 안의 `<button>`에 다시 연결해야 합니다.

핸들러가 받는 이벤트 객체(`e`)는 [JavaScript 이벤트 객체]({{ site.baseurl }}{% post_url 2026-11-18-javascript-event-handler-form-event %})와 거의 같은 모양이라 `e.target`, `e.target.value`, `e.preventDefault()`를 그대로 씁니다(React가 브라우저 차이를 맞춘 합성 이벤트로 감싸서 넘깁니다).

### 2. 객체 state 하나로 폼 관리

```jsx
import { useState } from 'react';

function SignupForm() {

    // form = {username : "", email : ""} 공백으로 초기값 세팅
    // setForm() : form 값을 수정하기 위한 유일한 소통의 길
    const [form, setForm] = useState({
        username: '',
        email: ''
    });
    ...
}
```

입력칸마다 `useState`를 따로 만들 수도 있지만(`const [username, setUsername] = ...`), 칸이 많아지면 state와 핸들러가 칸 수만큼 늘어납니다. 수업 코드는 폼 전체를 **객체 state 하나**로 묶었습니다. Spring에서 폼 값을 [`@ModelAttribute` DTO 하나]({{ site.baseurl }}{% post_url 2026-10-28-spring-mvc-handler-method-parameters %})로 받던 것과 같은 발상입니다.

### 3. 핸들러 하나로 모든 칸 처리: `[e.target.name]`

```jsx
const onChangeHandler = e => {
    setForm({
        ...form,                              // 기존 값 복사
        [e.target.name] : e.target.value      // 이벤트가 난 input 의 name 에 해당하는 값만 변경
    });
};

<input name="username" placeholder="이름" value={form.username} onChange={onChangeHandler}/>
<input name="email" placeholder="이메일" value={form.email} onChange={onChangeHandler}/>
```

두 입력칸이 **같은 핸들러**를 씁니다. 어느 칸에서 입력이 일어났는지는 `e.target.name`으로 구분합니다.

**`[e.target.name]`: 계산된 프로퍼티 이름**

> 프로퍼티 키에 []를 씌우게 되면 값이 곧 key가 된다. — 수업 주석

```javascript
// 예시 코드
const key = 'username';

const a = { key : '홍길동' };     // { key: '홍길동' }        ← 글자 그대로 'key'
const b = { [key] : '홍길동' };   // { username: '홍길동' }   ← 변수 key 의 값이 키가 됨
```

객체 리터럴의 키를 `[ ]`로 감싸면 그 안의 **표현식을 계산한 결과**가 키 이름이 됩니다(ES2015의 계산된 프로퍼티 이름). 이름칸에서 입력하면 `{ username: 입력값 }`, 이메일칸에서 입력하면 `{ email: 입력값 }`이 됩니다. 그래서 입력칸의 `name` 속성과 state 객체의 키 이름을 **똑같이** 맞춰야 합니다.

**`...form`을 빼면?**

> 기존 값을 스프레드 문법으로 복사하지 않으면 form에 묶여 있는 다른 값을 수정하면 기존 값이 초기화된다. — 수업 주석

```javascript
// 예시 코드 — ...form 을 빼고 이메일칸에 'a' 입력
setForm({ email: 'a' });
// form = { email: 'a' }   ← username 키가 통째로 사라짐
```

setter에 넘긴 객체가 state **전체를 교체**합니다. 기존 값과 합쳐 주지 않습니다. 그래서 [스프레드 문법]({{ site.baseurl }}{% post_url 2026-11-18-javascript-spread-destructuring-copy %})으로 기존 값을 복사한 뒤, 바뀐 키 하나만 덮어씁니다. 같은 키가 뒤에 오면 앞의 값을 덮어쓰므로 `...form`이 앞, 바뀐 값이 뒤에 와야 합니다.

**왜 `form.username = 값`으로 직접 바꾸면 안 될까?**

```javascript
// 예시 코드 — 하면 안 되는 패턴
form.username = e.target.value;
setForm(form);              // 같은 객체 → React 가 변경 없음으로 판단해 리렌더링 생략 가능
```

React는 이전 state와 새 state가 **같은 객체인지(`Object.is`)**로 변경 여부를 판단합니다. 원본 객체를 직접 수정해서 다시 넘기면 참조가 같으므로 "바뀐 게 없다"고 보고 다시 그리지 않을 수 있습니다. [스프레드 글]({{ site.baseurl }}{% post_url 2026-11-18-javascript-spread-destructuring-copy %})에서 "원본을 바꾸지 않고 새 객체를 만드는 방식이 React에서 기본"이라고 했던 이유입니다.

```mermaid
flowchart LR
    I["이메일칸에 'a' 입력"] --> H["onChangeHandler(e)<br/>e.target.name = 'email'"]
    H --> N["새 객체 생성<br/>{ ...form, email: 'a' }"]
    N --> S["setForm(새 객체)"]
    S --> R["리렌더링<br/>value={form.email} = 'a'"]
```

### 4. 제어 컴포넌트: value를 state에 묶기

```jsx
<input name="username" value={form.username} onChange={onChangeHandler}/>
```

`value={form.username}`을 연결한 입력창을 **제어 컴포넌트(controlled component)**라고 합니다. 입력창에 무엇이 보일지를 **state가 결정**합니다.

| 구분 | 비제어 (value 없음) | 제어 (`value={state}`) |
|------|------------------|----------------------|
| 화면에 보이는 값의 주인 | DOM (브라우저) | **React state** |
| 값 읽기 | DOM에서 직접 (`e.target.value`, ref) | state에서 (`form.username`) |
| 코드로 값 바꾸기 | DOM 직접 조작 | `setForm(...)` |
| 화면과 데이터 | 어긋날 수 있음 | 항상 같음 |

수업 TODO 순서가 이 차이를 보여 줬습니다. `onChange`만 연결했을 때는 입력이 state에 들어가고 아래 `<p>`에도 표시됐지만, "초기화" 버튼을 누르면 state만 비워지고 **입력창의 글자는 그대로** 남았습니다. 입력창이 state를 보고 있지 않았기 때문입니다. `value`까지 연결하자 초기화가 입력창까지 비웠습니다.

```jsx
const onResetHandler = () => {
    setForm({username : '', email : ''});
};
```

```mermaid
sequenceDiagram
    participant U as 사용자
    participant In as input (value=form.username)
    participant S as form state
    U->>In: '홍' 입력
    In->>S: onChange → setForm({...form, username: '홍'})
    S->>In: 리렌더링 → value = '홍' 표시
    U->>S: 초기화 클릭 → setForm({username: '', ...})
    S->>In: 리렌더링 → value = '' (입력창 비워짐)
```

제어 컴포넌트에서 `value`만 연결하고 `onChange`를 빼면, 사용자가 타이핑해도 state가 바뀌지 않으니 입력창이 **아무것도 입력되지 않는** 것처럼 보입니다(React가 경고도 띄웁니다). `value`와 `onChange`는 항상 함께 씁니다.

**JavaScript 폼 처리와 비교**

| 하고 싶은 일 | JavaScript DOM ([폼 이벤트 글]({{ site.baseurl }}{% post_url 2026-11-18-javascript-event-handler-form-event %})) | React 제어 컴포넌트 |
|-------------|----------------------|--------------------|
| 입력값 읽기 | `$form.username.value` | `form.username` |
| 입력값 바꾸기 | `$username.value = '김코틀린'` | `setForm({...form, username: '김코틀린'})` |
| 입력할 때마다 반응 | `addEventListener('input', ...)` | `onChange={...}` |
| 입력값 화면에 표시 | `span.textContent = ...` 직접 | `{form.username}` 선언만 |

> React의 `onChange`는 이름과 달리 DOM의 `change`(포커스를 잃을 때)가 아니라 `input` 이벤트처럼 **한 글자 입력할 때마다** 발생합니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- React 이벤트는 카멜 표기(`onClick`)로, 문자열이 아닌 함수를 넘기며, DOM 요소에만 연결됩니다. 컴포넌트에 준 `onClick`은 props일 뿐입니다.
- 입력값이 여러 개면 객체 state 하나와 핸들러 하나로 관리하고, `[e.target.name]`(계산된 프로퍼티 이름)으로 바뀐 칸만 갱신합니다.
- setter는 state를 통째로 교체하므로 `...form`으로 기존 값을 복사해야 하고, 원본 객체를 직접 수정하면 안 됩니다.
- `value={state}`와 `onChange`를 함께 연결한 제어 컴포넌트는 화면과 state가 항상 같아, 초기화처럼 코드로 입력값을 바꿀 수 있습니다.
- React의 `onChange`는 입력할 때마다 발생합니다.

## 더 학습하면 좋은 개념

- **폼 제출(`onSubmit`, `e.preventDefault()`)** — `<form>`으로 감싸고 Enter 제출을 처리하면서 페이지 새로고침을 막는 방법입니다.
- **체크박스·select의 제어 컴포넌트** — `checked`, `value`를 state로 연결하는 방법입니다.
- **입력 검증과 에러 메시지 state** — 화면 검증 후 서버 검증까지 이어지는 흐름입니다.
- **비제어 컴포넌트와 `useRef`** — 값을 state에 두지 않고 필요할 때만 DOM에서 읽는 방식입니다.
- **React Hook Form** — 큰 폼을 다룰 때 많이 쓰는 라이브러리입니다.

## 참고 자료

- [React - Responding to Events](https://react.dev/learn/responding-to-events)
- [React - Updating Objects in State](https://react.dev/learn/updating-objects-in-state)
- [React - input (Controlling an input with a state variable)](https://react.dev/reference/react-dom/components/input)
- [React - Sharing State Between Components (controlled/uncontrolled)](https://react.dev/learn/sharing-state-between-components)
- [MDN - Object initializer: Computed property names](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Object_initializer#computed_property_names)
