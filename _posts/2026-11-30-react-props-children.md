---
layout: post
title: "같은 컴포넌트에 다른 데이터 넣기 - React props와 children, 매개변수 구조 분해"
date: 2026-11-30 09:10:00 +0900
categories: [React]
tags: [react, props, children, component, destructuring]
mermaid: true
---

## 들어가며 (Situation)

[React 기초 시리즈]({{ site.baseurl }}{% post_url 2026-11-24-react-virtual-dom-createelement %})에서 컴포넌트를 만들고, 조합하고, 파일로 나누고, 라우터로 연결했습니다. 이번 실습 프로젝트(`data-fetch-app-skeleton`)는 React의 마지막 파트로, **컴포넌트가 데이터를 다루는 방법**을 다룹니다. 라우터와 메뉴는 미리 만들어져 있고, 수업에서는 `src/chap`의 파일들을 채웠습니다.

| 순서 | 주제 | 글 |
|------|------|-----|
| 01 | props, children | 이 글 |
| 02 | state (`useState`) | [state 글]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %}) |
| 03 | 이벤트, 제어 컴포넌트 | [이벤트 글]({{ site.baseurl }}{% post_url 2026-11-30-react-event-controlled-input %}) |
| 04 | 반복 렌더링, key | [반복 렌더링 글]({{ site.baseurl }}{% post_url 2026-11-30-react-list-rendering-key %}) |
| 05 | `useEffect` | [useEffect 글]({{ site.baseurl }}{% post_url 2026-11-30-react-useeffect-dependency-cleanup %}) |
| 06~07 | 데이터 요청, 포켓몬 도감 | [fetch 글]({{ site.baseurl }}{% post_url 2026-11-30-react-fetch-pokemon %}) |

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. 설명은 React 공식 문서(react.dev)를 기준으로 했고, 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다. 예제의 실명은 가상의 이름으로 바꿨습니다.

## 문제 상황 (Task)

[컴포넌트 조합 글]({{ site.baseurl }}{% post_url 2026-11-24-react-function-component-composition %})의 `Main` 컴포넌트는 바깥의 `user` 객체를 직접 읽었습니다.

```jsx
const user = { name : "홍길동", age : 20 };

function Main() {
    return <h3>이름 : {user.name}</h3>;   // 항상 홍길동만
}
```

- 다른 사람의 정보를 보여 주려면 컴포넌트를 하나 더 만들어야 할까요?
- 같은 모양의 카드를 데이터만 바꿔 여러 번 쓰려면?
- 테두리 박스처럼 "안에 무엇이 들어갈지 모르는" 컴포넌트는 어떻게 만들까요?

## 해결 과정 (Action)

### 1. props: 부모가 자식에게 주는 값

> props : 부모 컴포넌트가 자식 컴포넌트에게 전달하는 값이다. `<Title name="홍길동"/>` — 수업 주석

```jsx
/* 1. props 기본 */
function Title(props) {
    console.log(props);   // { name: '홍길동' }
    return <h1>안녕하세요 {props.name}님 반갑습니다.</h1>;
}

export default function Props() {
    return (
        <>
            <Title name="홍길동"/>
            <Title name="Raccoon"/>
        </>
    );
}
```

```text
안녕하세요 홍길동님 반갑습니다.
안녕하세요 Raccoon님 반갑습니다.
```

컴포넌트 태그에 HTML 속성처럼 값을 적으면, React는 그 속성들을 **객체 하나(props)**로 묶어 컴포넌트 함수의 **첫 번째 매개변수**로 넘깁니다. 콘솔에 찍어 보면 `{ name: '홍길동' }`이 들어 있습니다. 같은 `Title`이 받은 값에 따라 다른 화면을 그립니다.

```mermaid
flowchart LR
    P["Props (부모)"] -->|"name='홍길동'"| T1["Title<br/>props = {name: '홍길동'}"]
    P -->|"name='Raccoon'"| T2["Title<br/>props = {name: 'Raccoon'}"]
```

[createElement 글]({{ site.baseurl }}{% post_url 2026-11-24-react-virtual-dom-createelement %})의 관점으로 보면 이렇습니다.

```javascript
// 예시 코드 — JSX 가 변환된 모습
<Title name="홍길동"/>
// → React.createElement(Title, { name: "홍길동" })
// → React 가 Title({ name: "홍길동" }) 로 호출
```

`createElement`의 두 번째 인자(props 객체)가 그대로 컴포넌트 함수의 인자가 됩니다. 수업 주석의 표현대로 "`<Title/>`은 실제로 `function Title(name) {}`이라는 함수"이고, props는 그 함수의 **매개변수**입니다.

**Java와 비교하면**

```java
// 예시 코드
String title(String name) {
    return "안녕하세요 " + name + "님 반갑습니다.";
}
title("홍길동");
title("Raccoon");
```

| 비교 | Java 메서드 | React 컴포넌트 |
|------|------------|---------------|
| 정의 | `String title(String name)` | `function Title(props)` |
| 호출 | `title("홍길동")` | `<Title name="홍길동"/>` |
| 인자 전달 | 위치(순서)로 | **이름**(속성 이름)으로, 객체 하나에 묶여서 |
| 반환 | 값 | 엘리먼트 |

[Thymeleaf의 매개변수 fragment]({{ site.baseurl }}{% post_url 2026-10-30-thymeleaf-conditional-each-fragment %})(`~{common/aside :: asideFragment('a', 'b')}`)와도 같은 역할입니다.

### 2. 문자열이 아닌 값은 `{ }`로

```jsx
<Profile name="홍길동" age={20}/>
```

| 쓰는 법 | 전달되는 값 | 타입 |
|--------|-----------|------|
| `age="20"` | `'20'` | 문자열 |
| `age={20}` | `20` | 숫자 |
| `items={[1, 2, 3]}` | 배열 | 배열 |
| `user={user}` | 객체 | 객체 |
| `onClick={handleClick}` | 함수 | 함수 |
| `isActive` (값 없이) | `true` | 불리언 |

따옴표로 감싸면 무엇이든 **문자열**입니다. 숫자·배열·객체·함수는 [JSX 글]({{ site.baseurl }}{% post_url 2026-11-24-react-jsx-fragment %})에서 본 `{ }`(JavaScript 표현식)로 넘겨야 원래 타입 그대로 전달됩니다. `age="20"`으로 넘긴 뒤 `age + 1`을 하면 `"201"`이 되는 [동적 타입]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-runtime-variable-object %})의 함정이 그대로 생깁니다.

### 3. 매개변수에서 바로 구조 분해 (가장 많이 쓰는 형태)

```jsx
/* 2. 매개변수에서 구조 분해 할당 */
function Profile({name, age}) {
    return <h3>{name}님은 {age}살입니다.</h3>;
}
```

`props.name`, `props.age`처럼 매번 `props.`를 붙이는 대신, 매개변수 자리에서 필요한 키만 꺼냈습니다. [구조 분해 할당 글]({{ site.baseurl }}{% post_url 2026-11-18-javascript-spread-destructuring-copy %})의 객체 구조 분해를 함수 매개변수에 쓴 것입니다.

```javascript
// 예시 코드 — 아래 세 가지는 같은 뜻
function Profile(props) { const name = props.name; const age = props.age; ... }
function Profile(props) { const { name, age } = props; ... }
function Profile({ name, age }) { ... }
```

수업 주석의 설명처럼 "구조 분해 할당은 객체 내부의 키값을 통해 바로 변수이자 값으로 사용할 수 있게 만드는 JS 문법"입니다. 컴포넌트가 **어떤 props를 받는지 첫 줄만 보면 알 수 있어서** 실무에서 가장 많이 쓰는 형태입니다.

기본값도 줄 수 있습니다.

```jsx
// 예시 코드
function Profile({ name, age = 0 }) { ... }   // age 를 안 넘기면 0
```

### 4. props는 읽기 전용

> props는 읽기 전용이다. 자식 컴포넌트에서 수정하지 않는다. — 수업 주석

```jsx
// 예시 코드 — 하면 안 되는 패턴
function Profile(props) {
    props.age = props.age + 1;   // ✗ 받은 props 를 수정
    return <h3>{props.age}</h3>;
}
```

props는 부모의 데이터입니다. 자식이 바꾸면 같은 값을 쓰는 다른 곳과 어긋나고, React가 "같은 props면 같은 화면"이라고 가정하는 규칙도 깨집니다. 값이 바뀌어야 한다면 그 값의 **주인(부모)**이 바꾸고 새 props를 내려 줘야 합니다. 컴포넌트 **자신이** 바꿀 수 있는 값은 [다음 글]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %})의 **state**입니다.

```mermaid
flowchart TD
    P["부모 (데이터의 주인)"] -->|"props (읽기 전용)"| C1[자식 A]
    P -->|props| C2[자식 B]
    C1 -.->|"직접 수정 ✗"| P
```

데이터는 **부모 → 자식 한 방향**으로만 흐릅니다. Java로 비유하면 메서드에 넘긴 객체를 메서드 안에서 함부로 바꾸지 않는 것, 또는 [DTO를 불변으로 다루는 것]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})과 같은 원칙입니다.

### 5. children: 태그 사이에 넣은 내용

```jsx
/* 3. children */
function Box({children}) {
    return (
        <div style={% raw %}{{border: '1px solid orangered', padding: 10, margin: 5}}{% endraw %}>
            {children}
        </div>
    );
}

<Box>텍스트 노드</Box>
<Box><Profile name="강감찬" age={30}/></Box>
```

> 컴포넌트 태그 사이에 작성한 내용은 `props.children`으로 전달된다. — 수업 주석

`<Box>여기</Box>`의 "여기" 부분은 별도 이름 없이 `children`이라는 props로 들어옵니다. 문자열이든 다른 컴포넌트든 상관없습니다. `Box`는 안에 무엇이 들어올지 모르는 채로 **테두리만 책임**집니다.

```mermaid
flowchart LR
    A["Box 태그 사이에 텍스트"] --> B["Box<br/>children = '텍스트 노드'"]
    C["Box 태그 사이에 Profile"] --> D["Box<br/>children = Profile 엘리먼트"]
```

| 방식 | 넘기는 법 | 받는 법 | 쓰는 경우 |
|------|----------|--------|----------|
| 일반 props | `<Box title="공지"/>` | `{title}` | 정해진 데이터 |
| children | `<Box>내용</Box>` | `{children}` | 감싸는 틀(카드, 모달, 레이아웃) |

`style`의 `padding: 10`처럼 단위 없이 숫자를 넘기면 React가 `px`로 처리합니다(`10px`).

### 6. 정리: 전체 실습 코드

```jsx
export default function Props() {
    return (
        <>
            <Title name="홍길동"/>
            <Title name="Raccoon"/>

            <Profile name="홍길동" age={20}/>

            <Box>텍스트 노드</Box>
            <Box><Profile name="강감찬" age={30}/></Box>
        </>
    );
}
```

`Props` 컴포넌트는 `Title`, `Profile`, `Box`에게 값을 주는 **부모**입니다. 수업 주석처럼 "프론트는 컴포넌트들의 집합이고, 컴포넌트는 부모·자식·형제 관계로 구성되며, 부모와 자식 사이에서는 props로 값을 전달"합니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- props는 부모가 자식 컴포넌트에 넘기는 값으로, 태그의 속성들이 객체 하나로 묶여 함수의 첫 번째 매개변수가 됩니다.
- 따옴표 값은 문자열이고, 숫자·배열·객체·함수는 `{ }`로 넘겨야 원래 타입이 유지됩니다.
- 매개변수에서 `{ name, age }`로 구조 분해하면 컴포넌트가 받는 값이 첫 줄에 드러나며, 기본값도 줄 수 있습니다.
- props는 읽기 전용이고 데이터는 부모 → 자식 한 방향으로 흐릅니다. 컴포넌트가 스스로 바꿀 값은 state로 관리합니다.
- 태그 사이 내용은 `children`으로 전달되어, 감싸는 틀 역할의 컴포넌트를 만들 수 있습니다.

## 더 학습하면 좋은 개념

- **props 전개(`{...props}`)** — [스프레드 문법]({{ site.baseurl }}{% post_url 2026-11-18-javascript-spread-destructuring-copy %})으로 받은 props를 그대로 자식에게 넘기는 방법입니다.
- **Prop drilling과 Context** — 깊은 자식까지 props를 여러 단계 넘겨야 하는 문제와, 이를 해결하는 `useContext`입니다.
- **함수를 props로 넘기기** — 자식이 부모의 state를 바꾸게 하는 방법(상태 끌어올리기)입니다.
- **TypeScript로 props 타입 정의** — [TypeScript 글]({{ site.baseurl }}{% post_url 2026-11-30-typescript-intro-basic-types %})의 객체 타입으로 props의 모양을 컴파일 단계에서 검사하는 방법입니다.

## 참고 자료

- [React - Passing Props to a Component](https://react.dev/learn/passing-props-to-a-component)
- [React - Keeping Components Pure](https://react.dev/learn/keeping-components-pure)
- [React - Sharing State Between Components](https://react.dev/learn/sharing-state-between-components)
- [MDN - Destructuring (함수 매개변수)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Destructuring)
