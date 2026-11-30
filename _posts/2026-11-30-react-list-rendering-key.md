---
layout: post
title: "목록을 그리고, 추가하고, 지우기 - React 반복 렌더링(map)과 key, 배열 state를 바꾸는 법"
date: 2026-11-30 09:40:00 +0900
categories: [React]
tags: [react, map, key, list, immutability]
mermaid: true
---

## 들어가며 (Situation)

[이벤트 글]({{ site.baseurl }}{% post_url 2026-11-30-react-event-controlled-input %})에서 객체 state를 다뤘습니다. 이번 실습(`04_iteration.jsx`)은 **배열 state**입니다. 이름 목록을 화면에 그리고, 입력창으로 이름을 추가하고, 더블 클릭으로 지우는 기능을 만들었습니다. 서버에서 받은 메뉴 목록, 게시글 목록처럼 실무 화면의 대부분이 "목록"이라 가장 자주 쓰는 패턴입니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. 설명은 React 공식 문서를 기준으로 했고, 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다.

## 문제 상황 (Task)

- JSX에는 `for` 문을 쓸 수 없는데([JSX 글]({{ site.baseurl }}{% post_url 2026-11-24-react-jsx-fragment %})), 배열을 어떻게 `<li>` 여러 개로 그릴까요?
- 목록에 항목을 추가하거나 삭제하면 React는 어느 항목이 바뀐 것인지 어떻게 알까요?
- 배열 state에 `push`로 추가하면 왜 화면이 안 바뀔 수 있을까요?

## 해결 과정 (Action)

### 1. map으로 배열을 엘리먼트 배열로

```jsx
const [names, setNames] = useState([
    {id: 1, name: '홍길동'},
    {id: 2, name: '유관순'},
    {id: 3, name: '이순신'}
]);

return (
    <ul>
        {names.map(name =>
            <li key={name.id}>{name.id} 번 {name.name}</li>
        )}
    </ul>
);
```

```html
<ul>
    <li>1 번 홍길동</li>
    <li>2 번 유관순</li>
    <li>3 번 이순신</li>
</ul>
```

> 배열.map()으로 데이터 배열을 엘리먼트 배열로 바꿔서 렌더링한다. — 수업 주석

[고차 함수 글]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-function-arrow-higher-order %})의 `map`은 배열의 각 요소를 변환한 **새 배열**을 반환했습니다. 여기서는 객체를 `<li>` 엘리먼트로 변환해 엘리먼트 배열을 만듭니다. [JSX 글]({{ site.baseurl }}{% post_url 2026-11-24-react-jsx-fragment %})에서 정리했듯 `{ }` 안에 엘리먼트 배열을 넣으면 React가 순서대로 모두 그립니다. JSX에서 `for` 대신 `map`을 쓰는 이유는 `map`이 **값(배열)을 반환하는 표현식**이기 때문입니다.

[Thymeleaf의 `th:each`]({{ site.baseurl }}{% post_url 2026-10-30-thymeleaf-conditional-each-fragment %})와 같은 역할입니다.

| 비교 | Thymeleaf | React |
|------|-----------|-------|
| 반복 문법 | `<li th:each="name : ${names}" th:text="${name.name}">` | `{names.map(name => <li>{name.name}</li>)}` |
| 별도 문법 | 템플릿 전용 속성 | JavaScript 배열 메서드 그대로 |

### 2. key: 항목마다 붙이는 이름표

수업은 TODO 1에서 일부러 `key` 없이 먼저 작성했습니다. 화면은 정상으로 나오지만 콘솔에 "Each child in a list should have a unique "key" prop." 경고가 뜹니다.

> key : 리액트가 목록에서 어떤 항목이 추가/삭제되었는지 구분하기 위한 식별자이다. 형제 요소 사이에서 고유해야 한다. — 수업 주석

**왜 필요할까?** state가 바뀌면 React는 [이전 엘리먼트와 새 엘리먼트를 비교]({{ site.baseurl }}{% post_url 2026-11-24-react-virtual-dom-createelement %})해 바뀐 부분만 DOM에 반영합니다. 목록에서 가운데 항목 하나가 지워졌을 때, `key`가 없으면 React는 **위치(순서)**로만 비교할 수 있습니다.

```mermaid
flowchart LR
    subgraph before [이전]
        A1["0: 홍길동"]
        A2["1: 유관순"]
        A3["2: 이순신"]
    end
    subgraph after [유관순 삭제 후]
        B1["0: 홍길동"]
        B2["1: 이순신"]
    end
    A2 -.->|"위치로 비교하면<br/>'1번 자리 내용이 바뀜'"| B2
    A3 -.->|"'2번 자리가 사라짐'"| X[삭제]
```

위치로 비교하면 "1번 자리의 글자를 이순신으로 바꾸고, 2번 자리를 지운다"고 판단합니다. 결과 화면은 맞지만, 각 `<li>`가 입력값이나 포커스 같은 자기 상태를 갖고 있다면 엉뚱한 항목에 남습니다. `key`가 있으면 React는 "**key 2(유관순)가 사라졌다**"고 정확히 판단하고 그 `<li>` 하나만 지웁니다.

**key로 무엇을 쓸까?**

| 후보 | 적합 | 이유 |
|------|:----:|------|
| DB의 PK (`id`) | **O** | 항목마다 고유하고, 순서가 바뀌어도 그대로 |
| 배열 index (`map((n, i) => ... key={i})`) | X | 추가·삭제·정렬 시 같은 항목의 index가 바뀜 |
| `Math.random()` | X | 렌더링마다 바뀌어 매번 전부 새로 만듦 |
| 이름 같은 내용 | △ | 중복될 수 있음 ("홍길동"이 둘이면 충돌) |

> DB 데이터라면 pk값을 사용한다. index는 항목이 추가/삭제되면 바뀌므로 쓰지 않는 것이 좋다. — 수업 주석

[JPA 엔티티]({{ site.baseurl }}{% post_url 2026-11-03-jpa-entity-mapping-column-enum-identity %})의 `@Id`가 행을 구분하듯, React의 `key`는 목록 항목을 구분합니다. 서버에서 받은 데이터라면 그 PK를 그대로 쓰면 됩니다. `key`는 형제 사이에서만 고유하면 되고, 컴포넌트 안에서 `props.key`로 읽을 수는 없습니다(React 전용 표시).

### 3. 추가: 새 배열을 만들어 넘긴다

```jsx
const [inputText, setInputText] = useState('');
const [nextId, setNextId] = useState(4);

const onClickHandler = () => {
    // 기존 객체 배열 복사 후, {id : 4, name : 입력값} 객체를 배열에 추가
    setNames([ ...names, {id : nextId, name : inputText} ]);
    // 다음 추가 시에 id 가 4가 되면 안되기 때문에 + 1
    setNextId(nextId + 1);
    // 추가 완료 시 input 태그 내부에 값을 초기화
    setInputText('');
};

<input value={inputText} onChange={e => setInputText(e.target.value)}/>
<button onClick={onClickHandler}>추가</button>
```

`[...names, 새항목]`은 기존 배열을 [스프레드]({{ site.baseurl }}{% post_url 2026-11-18-javascript-spread-destructuring-copy %})로 펼치고 끝에 새 객체를 붙인 **새 배열**입니다. 새 항목의 `id`는 `nextId` state로 관리해 4, 5, 6… 겹치지 않게 했습니다. DB의 `AUTO_INCREMENT`([IDENTITY 전략]({{ site.baseurl }}{% post_url 2026-11-03-jpa-entity-mapping-column-enum-identity %}))를 화면에서 흉내 낸 것입니다. 입력창은 [제어 컴포넌트]({{ site.baseurl }}{% post_url 2026-11-30-react-event-controlled-input %})라서 `setInputText('')`로 비울 수 있습니다.

**왜 push를 쓰면 안 될까?**

```javascript
// 예시 코드 — 하면 안 되는 패턴
names.push({id: nextId, name: inputText});
setNames(names);      // 같은 배열 참조 → React 가 "변경 없음"으로 판단할 수 있음
```

`push`는 **원본 배열을 직접 수정**합니다. 그 배열을 다시 setter에 넘기면 이전 state와 **같은 참조**라서, React는 [객체 state 때와 마찬가지로]({{ site.baseurl }}{% post_url 2026-11-30-react-event-controlled-input %}) 바뀐 게 없다고 보고 리렌더링을 건너뛸 수 있습니다.

### 4. 삭제: filter로 남길 것만

```jsx
const onRemove = id => {
    // 전달 받은 id 를 가지지 않은 객체들로만 새로운 배열을 구성
    setNames(names.filter(name => name.id !== id));
};

{names.map(name =>
    <li key={name.id} onDoubleClick={() => onRemove(name.id)}>
        {name.id} 번 {name.name}
    </li>
)}
```

`filter`는 조건이 `true`인 요소만 모은 **새 배열**을 반환하므로, "이 id만 빼고 전부"가 삭제가 됩니다. `splice`는 원본을 수정하므로 쓰지 않습니다.

각 `<li>`의 핸들러는 `() => onRemove(name.id)`처럼 **화살표 함수로 감싸서** 자기 `id`를 넘깁니다. `onDoubleClick={onRemove(name.id)}`로 쓰면 화면을 그리는 순간 모든 항목이 삭제 함수를 실행해 버립니다. 수업 주석대로 "더블 클릭한 li를 삭제하려면 해당 li를 식별할 수 있는 유일한 값을 전달"해야 하고, 그 값이 `key`로 쓴 것과 같은 `id`입니다.

### 5. 배열 state 변경 정리

> state 배열 변경 : 원본 배열을 수정(push, splice)하지 않고, 새 배열을 만들어 setter에 전달한다. — 수업 주석

| 하고 싶은 일 | 원본 수정 (✗) | 새 배열 (○) |
|-------------|--------------|------------|
| 끝에 추가 | `push` | `[...arr, item]` |
| 앞에 추가 | `unshift` | `[item, ...arr]` |
| 삭제 | `splice` | `arr.filter(x => x.id !== id)` |
| 항목 수정 | `arr[i].name = ...` | `arr.map(x => x.id === id ? {...x, name} : x)` |
| 정렬 | `sort` (원본 변경) | `[...arr].sort(...)` 또는 `toSorted()` |

[고차 함수 글]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-function-arrow-higher-order %})에서 "`map`과 `filter`는 원본을 바꾸지 않고 새 배열을 반환한다"고 정리했던 성질이 React에서 핵심이 됩니다. Java Stream의 `filter().toList()`가 원본 리스트를 건드리지 않는 것과 같습니다.

```mermaid
flowchart TD
    E{이벤트} -->|추가 클릭| A["[...names, 새항목]"]
    E -->|더블 클릭| F["names.filter(id 다른 것)"]
    A --> S["setNames(새 배열)"]
    F --> S
    S --> R["리렌더링 → map 으로 다시 그림<br/>key 로 바뀐 li 만 DOM 반영"]
```

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- JSX에서 목록은 `배열.map(x => <li>...</li>)`로 엘리먼트 배열을 만들어 그립니다(Thymeleaf `th:each` 역할).
- `key`는 React가 목록의 어떤 항목이 추가·삭제됐는지 구분하는 이름표이며, 형제 사이에서 고유해야 합니다. DB PK 같은 안정적인 값을 쓰고 index·난수는 피합니다.
- 배열 state는 원본을 수정(`push`, `splice`)하지 않고 `[...arr, item]`, `filter`, `map`으로 새 배열을 만들어 setter에 넘깁니다.
- 목록 항목별 핸들러는 `() => onRemove(item.id)`처럼 함수로 감싸 자기 식별값을 넘깁니다.

## 더 학습하면 좋은 개념

- **목록 항목을 컴포넌트로 분리** — `<li>`를 `NameItem` 컴포넌트로 빼고, 삭제 함수를 props로 넘기는 방법입니다.
- **key로 컴포넌트 초기화하기** — key가 바뀌면 React가 컴포넌트를 새로 만든다는 성질을 이용하는 패턴입니다.
- **`toSorted`, `toSpliced`, `with`** — 원본을 바꾸지 않는 최신 배열 메서드입니다.
- **Immer** — 중첩된 객체·배열 state를 원본 수정처럼 쓰면서도 불변성을 지켜 주는 라이브러리입니다.

## 참고 자료

- [React - Rendering Lists](https://react.dev/learn/rendering-lists)
- [React - Updating Arrays in State](https://react.dev/learn/updating-arrays-in-state)
- [React - Preserving and Resetting State](https://react.dev/learn/preserving-and-resetting-state)
- [MDN - Array.prototype.map()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map)
- [MDN - Array.prototype.filter()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/filter)
