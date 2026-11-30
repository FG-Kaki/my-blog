---
layout: post
title: "화면이 열리면 데이터를 받아 그리기 - useEffect + fetch 패턴과 포켓몬 도감, 늦게 도착한 응답 막기"
date: 2026-11-30 10:00:00 +0900
categories: [React]
tags: [react, useeffect, fetch, async-await, race-condition]
mermaid: true
---

## 들어가며 (Situation)

[useEffect 글]({{ site.baseurl }}{% post_url 2026-11-30-react-useeffect-dependency-cleanup %})에서 "API 호출은 화면을 그린 뒤 effect에서 한다"고 정리했습니다. 이번 실습은 실제로 외부 API를 호출해 목록을 그리는 **회원 목록**(`06_fetch.jsx`)과, 지금까지 배운 것을 모두 쓰는 종합 실습 **포켓몬 도감**(`07_pokemon.jsx`)입니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. 설명은 React 공식 문서와 MDN을 기준으로 했고, 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다. 테스트 API로 JSONPlaceholder와 PokeAPI를 사용했습니다.

## 문제 상황 (Task)

- 화면이 열릴 때 서버에서 목록을 받아 그리는 "가장 많이 쓰는 패턴"은 어떻게 생겼을까요?
- [fetch 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})의 `async`/`await`를 `useEffect`에 그대로 쓸 수 있을까요?
- 응답이 오기 전까지 화면에는 무엇을 보여 줄까요?
- 버튼을 빠르게 연속으로 누르면 응답이 뒤죽박죽 도착하는데, 엉뚱한 데이터가 화면에 남지 않게 하려면?

## 해결 과정 (Action)

### 1. 데이터 불러오기 3단계

> 1. 데이터를 담을 state를 빈 값으로 만든다. `useState([])`
> 2. 마운트 시 한 번만 API를 호출한다. `useEffect(() => {...}, [])`
> 3. 응답이 오면 state에 저장한다. → 리렌더링되며 목록이 그려진다.
> — 수업 주석

```jsx
import { useEffect, useState } from 'react';

function UserList() {

    const [users, setUsers] = useState([]);          // 1. 빈 배열로 시작

    useEffect(() => {                                 // 2. 마운트 시 한 번
        async function loadUsers() {
            const res = await fetch("https://jsonplaceholder.typicode.com/users");
            const json = await res.json();
            setUsers(json);                           // 3. state 에 저장 → 리렌더링
        }
        loadUsers();
    }, []);

    if (users.length === 0) return <h3>불러오는 중...</h3>;

    return (
        <div>
            {users.map(user => <UserCard key={user.id} user={user}/>)}
        </div>
    );
}
```

```mermaid
sequenceDiagram
    participant C as UserList
    participant R as React
    participant API as JSONPlaceholder
    R->>C: 1차 렌더링 (users = [])
    C-->>R: "불러오는 중..."
    R->>R: 화면 반영 후 effect 실행
    R->>API: fetch /users
    Note over C: 사용자는 "불러오는 중..." 을 보고 있음
    API-->>R: 10명의 회원 JSON
    R->>C: setUsers(json) → 2차 렌더링
    C-->>R: UserCard 10개
```

한 컴포넌트에 [지금까지 배운 것]({{ site.baseurl }}{% post_url 2026-11-30-react-props-children %})이 모두 들어 있습니다.

| 개념 | 이 코드에서 |
|------|-----------|
| state | `users` — 받아온 데이터 |
| useEffect `[]` | 마운트 시 한 번 요청 |
| async/await | `fetch` → `res.json()` 두 번 기다림 |
| 조건부 렌더링 | 데이터가 없으면 "불러오는 중..." |
| 반복 렌더링 + key | `users.map(...)`, `key={user.id}` |
| props | `UserCard`에 회원 한 명(`user`)을 전달 |

**왜 빈 배열 `[]`로 시작할까?** 첫 렌더링은 응답이 오기 **전**에 일어납니다. 초기값을 `undefined`로 두면 `users.map`에서 오류가 나지만, 빈 배열이면 `map` 결과가 빈 배열이라 안전합니다. 수업 코드는 여기에 `users.length === 0`일 때 로딩 문구를 먼저 반환하는 **이른 반환(early return)**을 썼습니다.

### 2. useEffect 콜백은 async로 만들 수 없다

```jsx
// 예시 코드 — 하면 안 되는 패턴
useEffect(async () => {
    const res = await fetch(url);
    ...
}, []);
```

> useEffect의 콜백 자체는 async로 만들 수 없으므로(정리 함수만 반환할 수 있다) 안에 async 함수를 만들어 호출한다. — 수업 주석

[fetch 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})에서 정리했듯 `async` 함수는 **항상 Promise를 반환**합니다. 그런데 [effect 함수의 반환값]({{ site.baseurl }}{% post_url 2026-11-30-react-useeffect-dependency-cleanup %})은 정리 함수(또는 없음)여야 합니다. Promise를 반환하면 React가 정리 함수로 쓸 수 없고 경고를 띄웁니다. 그래서 effect 안에 `async function loadUsers()`를 따로 만들고 바로 호출합니다.

**의존성 배열을 빼면?**

> 의존성 배열을 빼면 state 변경 → 리렌더링 → effect 실행 → 다시 요청... 이 무한 반복된다. — 수업 주석

`setUsers`가 리렌더링을 일으키고, 배열이 없는 effect는 렌더링마다 실행되므로 요청이 끝없이 반복됩니다. 개발자 도구의 네트워크 탭에 같은 요청이 계속 쌓이고, 실제 서버라면 부하가 됩니다.

### 3. 받은 데이터를 자식에게: UserCard

```jsx
function UserCard({user}) {
    return (
        <div style={% raw %}{{display: 'inline-block', width: 300, margin: 10, padding: 10, background: 'powderblue'}}{% endraw %}>
            <h4>{user.name}</h4>
            <p>
                email: {user.email}<br/>
                phone: {user.phone}<br/>
                city: {user.address.city}
            </p>
        </div>
    );
}
```

`UserList`는 **데이터를 가져오는 일**, `UserCard`는 **회원 한 명을 그리는 일**만 합니다. 수업 주석의 표현대로 "UserList 컴포넌트는 API 호출 후, 1명의 유저 정보를 렌더링하는 자식 컴포넌트에게 API 정보를 주는 역할"입니다. [미니 프로젝트]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})에서 Service는 흐름을, Entity는 자기 규칙을 맡았던 것처럼 역할을 나눴습니다. `user.address.city`처럼 응답 JSON의 중첩 객체도 그대로 꺼내 씁니다.

### 4. 종합: 포켓몬 도감

```jsx
export default function Pokemon() {

    const [id, setId] = useState(1);
    const [pokemon, setPokemon] = useState(null);

    // id 가 변경될 때마다 API 를 새롭게 호출 → 의존성 배열에 id
    useEffect(() => {
        async function loadPokemon() {
            const res = await fetch(`https://pokeapi.co/api/v2/pokemon/${id}`);
            const json = await res.json();
            setPokemon(json);
        }
        loadPokemon();
    }, [id]);

    return (
        <>
            <h1>포켓몬 도감</h1>
            <button onClick={() => setId(prev => prev - 1)} disabled={id === 1}>이전</button>
            <span> No.{id} </span>
            <button onClick={() => setId(prev => prev + 1)}>다음</button>

            {pokemon?.id === id ? <PokemonCard pokemon={pokemon}/> : <h3>불러오는 중...</h3>}
        </>
    );
}
```

```jsx
function PokemonCard({pokemon}) {
    return (
        <div>
            <h2>{pokemon.name}</h2>
            <img src={pokemon.sprites.front_default} alt={pokemon.name}/>
            <p>키: {pokemon.height / 10}m / 몸무게: {pokemon.weight / 10}kg</p>
            <p>
                타입: {pokemon.types.map(t => <span key={t.type.name}>{t.type.name}</span>)}
            </p>
        </div>
    );
}
```

수업 주석이 정리한 대로 지금까지 배운 것을 모두 씁니다.

| 개념 | 포켓몬 도감에서 |
|------|---------------|
| state | 현재 번호 `id`, 받아온 데이터 `pokemon` |
| event | 이전/다음 버튼 → `setId(prev => prev ± 1)` |
| useEffect `[id]` | **id가 바뀔 때마다** 다시 요청 |
| props | 받아온 데이터를 `PokemonCard`에 전달 |
| 반복 렌더링 | 타입 목록 `pokemon.types.map(...)`, key는 타입 이름 |

회원 목록은 `[]`(처음 한 번)였지만 포켓몬은 `[id]`입니다. "이전/다음 버튼을 누를 때마다 해당 id의 포켓몬을 불러와야 한다 → id가 바뀔 때마다 API를 새로 호출해야 한다 → 의존성 배열에 id를 넣는다"는 수업 주석의 사고 흐름이 [의존성 배열의 3번째 형태]({{ site.baseurl }}{% post_url 2026-11-30-react-useeffect-dependency-cleanup %})를 쓰는 기준입니다.

화면 쪽의 작은 장치들도 있습니다.

- `disabled={id === 1}`: 1번에서는 "이전" 버튼을 비활성화합니다. `id`가 0이 되는 요청을 화면에서 막습니다.
- `setId(prev => prev + 1)`: [업데이트 함수]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %})로 이전 값을 기준으로 바꿉니다.
- `pokemon.height / 10`: PokeAPI는 키를 데시미터(dm), 몸무게를 헥토그램(hg) 단위로 주므로 10으로 나눠 m, kg로 바꿨습니다.

**`pokemon?.id === id`: 옵셔널 체이닝**

`?.`는 **옵셔널 체이닝**입니다. `pokemon`이 `null`이면 오류 대신 `undefined`를 반환합니다. 처음에는 `pokemon`이 `null`이라 `pokemon.id`를 바로 읽으면 오류가 나기 때문입니다.

이 조건은 두 가지를 한 번에 확인합니다.

| 상황 | `pokemon?.id === id` | 화면 |
|------|---------------------|------|
| 첫 요청 전 (`pokemon = null`) | `undefined === 1` → false | 불러오는 중 |
| 다음 클릭 직후 (`id = 2`, 아직 1번 데이터) | `1 === 2` → false | 불러오는 중 |
| 2번 응답 도착 | `2 === 2` → true | 2번 포켓몬 |

버튼을 누른 직후 잠깐 **이전 포켓몬이 새 번호와 함께 보이는** 어긋남을 막습니다.

### 5. 빠르게 누르면: 늦게 도착한 응답 문제

> 버튼을 빠르게 누르면 이전 요청의 응답이 나중에 도착해 화면을 덮어쓸 수 있다. — 수업 주석

"다음"을 빠르게 두 번 눌러 2번과 3번을 연달아 요청했다고 해 봅시다. 네트워크 상황에 따라 **3번 응답이 먼저, 2번 응답이 나중에** 올 수 있습니다.

```mermaid
sequenceDiagram
    participant U as 사용자
    participant C as Pokemon
    participant API as PokeAPI
    U->>C: 다음 (id=2)
    C->>API: 요청 A: /pokemon/2
    U->>C: 다음 (id=3)
    C->>API: 요청 B: /pokemon/3
    API-->>C: B 응답 (3번) → setPokemon(3번)
    API-->>C: A 응답 (2번) 늦게 도착 → setPokemon(2번) 덮어씀
    Note over C: id=3 인데 pokemon=2번 → 계속 "불러오는 중..."
```

현재 코드는 `pokemon?.id === id` 덕분에 **틀린 포켓몬을 보여 주지는 않지만**, 늦게 온 2번 응답이 3번 데이터를 덮어써서 id=3인 채로 "불러오는 중..."이 계속 보이게 됩니다. 이렇게 비동기 작업의 **완료 순서**에 따라 결과가 달라지는 문제를 **경쟁 상태(race condition)**라고 합니다.

수업 주석이 제시한 해결책은 [정리 함수]({{ site.baseurl }}{% post_url 2026-11-30-react-useeffect-dependency-cleanup %})를 이용하는 것입니다.

```jsx
// 예시 코드 — 수업 TODO 4 의 완성 형태 (React 공식 문서의 패턴)
useEffect(() => {
    let ignore = false;

    async function loadPokemon() {
        const res = await fetch(`https://pokeapi.co/api/v2/pokemon/${id}`);
        const json = await res.json();
        if (!ignore) {               // 이 effect 가 아직 유효할 때만 반영
            setPokemon(json);
        }
    }
    loadPokemon();

    return () => {
        ignore = true;               // id 가 바뀌어 다음 effect 가 실행되기 직전에 호출
    };
}, [id]);
```

| 시점 | 일어나는 일 |
|------|-----------|
| id=2 effect 실행 | `ignore = false`(A용) 만들고 요청 A |
| id=3으로 변경 | A용 정리 함수 실행 → **A의 `ignore = true`** → 새 effect, `ignore = false`(B용), 요청 B |
| B 응답 도착 | B의 `ignore`는 false → `setPokemon(3번)` ✓ |
| A 응답 늦게 도착 | A의 `ignore`는 true → **무시** ✓ |

effect가 실행될 때마다 **자기만의 `ignore` 변수**가 만들어지고, 정리 함수는 자기 effect의 `ignore`만 `true`로 바꿉니다. 정리 함수가 "effect가 다시 실행되기 직전"에 호출되는 성질 덕분에, 새 요청이 시작되는 순간 이전 요청은 "이제 결과가 필요 없다"고 표시됩니다. 함수가 자신이 만들어진 환경의 변수를 기억하는 **클로저** 덕분에 가능한 방식입니다. 요청 자체를 취소하려면 `AbortController`를 쓸 수 있습니다.

### 6. 실무에서 더 챙길 것

수업 코드는 정상 응답을 기준으로 작성되어 있습니다. 실제로는 아래도 고려해야 합니다(코드와 공식 문서를 근거로 정리했고, 직접 재현하지는 않았습니다).

| 상황 | 현재 코드 | 대응 |
|------|----------|------|
| 서버가 404·500 응답 | `fetch`는 실패로 보지 않음 → 에러 JSON을 데이터로 저장 | `if (!res.ok) throw ...` ([fetch 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})) |
| 네트워크 오류 | 처리 없음 → 계속 "불러오는 중..." | `try-catch` + `error` state로 오류 화면 |
| 회원이 0명인 정상 응답 | `length === 0`이라 계속 "불러오는 중..." | `loading` state를 따로 두기 |
| 존재하지 않는 포켓몬 번호 | 404 | 마지막 번호 제한 또는 오류 표시 |

```jsx
// 예시 코드 — loading / error state 를 둔 형태
const [users, setUsers] = useState([]);
const [loading, setLoading] = useState(true);
const [error, setError] = useState(null);

useEffect(() => {
    async function loadUsers() {
        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`요청 실패 : ${res.status}`);
            setUsers(await res.json());
        } catch (e) {
            setError(e);
        } finally {
            setLoading(false);
        }
    }
    loadUsers();
}, []);

if (loading) return <h3>불러오는 중...</h3>;
if (error) return <h3>오류가 발생했습니다.</h3>;
```

수업 주석에서 언급한 **axios**는 4xx·5xx 응답을 자동으로 에러로 처리하고, 응답 본문을 `res.json()` 없이 `res.data`로 바로 주기 때문에 실무에서 많이 쓰입니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 데이터 불러오기의 기본 패턴은 "빈 state → `useEffect(..., [])`에서 요청 → 응답을 state에 저장 → 리렌더링"이며, 응답 전에는 로딩 문구를 보여 줍니다.
- `useEffect` 콜백은 정리 함수만 반환할 수 있어 `async`로 만들 수 없으므로, 안에 async 함수를 만들어 호출합니다. 의존성 배열을 빼면 요청이 무한 반복됩니다.
- 데이터를 가져오는 컴포넌트와 그리는 컴포넌트(props로 전달)를 나눕니다.
- 조건에 따라 다시 요청해야 하면 의존성 배열에 그 값(`[id]`)을 넣습니다. `?.`로 아직 없는 데이터를 안전하게 읽습니다.
- 연속 요청에서 늦게 도착한 응답이 최신 데이터를 덮어쓰는 경쟁 상태는, effect마다 `ignore` 변수를 두고 정리 함수에서 `true`로 바꿔 막습니다.
- 실무에서는 `res.ok` 확인, `loading`·`error` state를 함께 둡니다.

## 더 학습하면 좋은 개념

- **TanStack Query(React Query)** — 로딩·에러·캐싱·재요청·경쟁 상태 처리를 대신해 주는 데이터 요청 라이브러리입니다. 실무에서는 effect로 직접 fetch하기보다 이런 도구를 많이 씁니다.
- **`AbortController`** — 무시하는 대신 진행 중인 요청을 실제로 취소하는 방법입니다.
- **클로저(Closure)** — `ignore` 패턴이 동작하는 이유입니다.
- **CORS와 Vite 프록시** — 이 앱에서 Spring 백엔드 API를 호출할 때 만나게 되는 문제입니다.
- **Next.js의 서버 데이터 요청** — 다음 수업 주제인 Next.js에서는 서버 컴포넌트에서 데이터를 받아 오는 방식이 따로 있습니다.

## 참고 자료

- [React - Synchronizing with Effects (Fetching data)](https://react.dev/learn/synchronizing-with-effects#fetching-data)
- [React - useEffect (Fetching data with Effects)](https://react.dev/reference/react/useEffect#fetching-data-with-effects)
- [React - You Might Not Need an Effect (Fetching data)](https://react.dev/learn/you-might-not-need-an-effect#fetching-data)
- [MDN - Optional chaining (?.)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining)
- [MDN - Response.ok](https://developer.mozilla.org/en-US/docs/Web/API/Response/ok)
- [MDN - AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController)
- [JSONPlaceholder](https://jsonplaceholder.typicode.com/)
- [PokeAPI](https://pokeapi.co/)
