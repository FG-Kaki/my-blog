---
layout: post
title: "타입에 이름 붙이고, 합치고, 매개변수로 받기 - TypeScript 타입 별칭, 유니온과 null, 인터섹션, 제네릭 (Java DTO·Optional·제네릭과 비교)"
date: 2026-11-30 10:20:00 +0900
categories: [TypeScript]
tags: [typescript, type-alias, union, generic, java]
mermaid: true
---

## 들어가며 (Situation)

[TypeScript 첫 글]({{ site.baseurl }}{% post_url 2026-11-30-typescript-intro-basic-types %})에서 기본 타입과 객체 타입을 정리했습니다. 이번 글은 `01_typescript`의 나머지 실습인 **타입 별칭(type alias)**, **유니온(`|`)**, **인터섹션(`&`)**, **제네릭(`<T>`)**입니다. 넷 모두 Java에 비슷한 개념이 있어서 비교하며 정리했습니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. TypeScript 7.0.2의 `tsc`로 에러 메시지를 직접 확인했고, 설명은 TypeScript 공식 핸드북을 기준으로 했습니다. 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했고, 예제의 개인 정보는 가상의 값으로 바꿨습니다.

## 문제 상황 (Task)

앞 글의 객체 타입은 변수를 선언할 때마다 모양을 적었습니다.

```typescript
// 예시 코드
let user1: { id: number, name: string, age: number } = { ... };
let user2: { id: number, name: string, age: number } = { ... };
function save(user: { id: number, name: string, age: number }) { ... }
```

> 같은 구조를 여러 곳에서 사용할 때 반복 작성해야 하고, 구조가 변경되면 모든 곳을 찾아서 수정해야 한다. — 수업 주석

- 객체 모양을 한 번 정의하고 이름으로 재사용하려면?
- "로그인한 사용자이거나, 아무도 없거나"처럼 **둘 중 하나**인 값은?
- 두 타입의 속성을 **모두** 가진 타입은?
- 어떤 타입이 들어올지 모르는 함수(예: 목록의 첫 번째 요소 반환)를 타입 안전하게 만들려면?

## 해결 과정 (Action)

### 1. 타입 별칭: 객체 모양에 이름 붙이기

```typescript
type User = {
    id: number,
    name: string,
    age: number
}

const user1: User = { id: 1, name: 'kim', age: 20 };
const user2: User = { id: 2, name: 'lee', age: 40 };
```

> 여러 곳에서 사용될 수 있는 구조를 미리 type으로 선언을 해둔 뒤, 사용되는 변수에 별칭으로 타입 주석을 작성한다. == Java에서의 DTO 같은 역할 — 수업 주석

`type 이름 = 타입`으로 타입에 이름을 붙입니다. 구조가 바뀌면 `type User` 한 곳만 고치면 되고, 그 타입을 쓰는 모든 곳이 컴파일 단계에서 다시 검사됩니다.

```java
// 예시 코드 — Java 에서 같은 역할
public record UserDTO(int id, String name, int age) {}

UserDTO user1 = new UserDTO(1, "kim", 20);
```

| 비교 | Java DTO (class / record) | TypeScript `type` |
|------|--------------------------|-------------------|
| 정의 | 클래스 | 타입에 붙인 이름 |
| 객체 생성 | `new UserDTO(...)` | 객체 리터럴 `{ ... }`을 그대로 |
| 실행 중 존재 | 클래스로 남음 (`instanceof` 가능) | **사라짐** (컴파일 후 없음) |
| 호환 기준 | **이름** (같은 필드여도 다른 클래스면 다른 타입) | **모양** (속성이 맞으면 같은 타입) |

마지막 두 줄이 Java와 가장 다른 점입니다. TypeScript의 `type`은 [앞 글]({{ site.baseurl }}{% post_url 2026-11-30-typescript-intro-basic-types %})에서 정리한 대로 컴파일 후 지워지므로, 실행 중에 `user instanceof User` 같은 검사를 할 수 없습니다. 그리고 TypeScript는 이름이 아니라 **모양(구조)**으로 타입을 비교합니다. 다른 곳에서 정의한 `type Member = { id: number, name: string, age: number }`도 `User`와 모양이 같으면 서로 바꿔 쓸 수 있습니다(구조적 타이핑).

[React props]({{ site.baseurl }}{% post_url 2026-11-30-react-props-children %})의 모양도 이렇게 정의할 수 있습니다.

```typescript
// 예시 코드 — 다음 단계(Next.js)에서 자주 보게 될 형태
type ProfileProps = { name: string, age: number };

function Profile({ name, age }: ProfileProps) { ... }
```

### 2. 유니온(`|`): A 이거나 B

```typescript
let id: string | number | boolean;
id = 1;
id = 'user01';
id = true;
```

> A | B : "A 이거나 B"인 타입을 허용한다. — 수업 주석

`|`로 여러 타입을 나열하면 그중 **하나**이면 됩니다. Java에는 같은 문법이 없어서, 보통 공통 상위 타입(`Object`)을 쓰거나 오버로딩으로 나눕니다. 실무에서 유니온은 정해진 값만 허용할 때도 많이 씁니다.

```typescript
// 예시 코드 — 리터럴 유니온 (Java 의 enum 과 비슷한 쓰임)
type OrderStatus = 'WAITING' | 'COOKING' | 'DONE';
let status: OrderStatus = 'COOKING';
// status = 'CANCEL';   // 에러 — 세 값 중 하나만
```

[JPA 글의 `@Enumerated` MemberRole]({{ site.baseurl }}{% post_url 2026-11-03-jpa-entity-mapping-column-enum-identity %})처럼 "정해진 값만 허용"을 문자열 몇 개로 간단히 표현합니다.

### 3. 유니온과 null: 값이 없을 수도 있다

> 많이 쓰이는 구조 : null과 union. 값이 없을 수도 있는 경우에 사용된다. — 수업 주석

```typescript
type User = { id: number, name: string };

// 로그인이 되어 있으면 이름 출력, 안 되어 있으면 로그인 안내
function printUserName(user: User | null): void {

    if (user === null) {
        console.log('로그인 해주세요~');
        return;
    }

    console.log(`${user.name} 님 환영합니다~`);
}

let loginUser: User | null = null;
printUserName(loginUser);                    // 로그인 해주세요~
loginUser = { id: 1, name: 'kim' };
printUserName(loginUser);                    // kim 님 환영합니다~
```

`User | null`은 "User이거나 null"입니다. 이 타입의 값에서 `null` 확인 없이 `user.name`을 바로 읽으면 컴파일 에러가 납니다.

```typescript
// 예시 코드
function f(user: User | null) {
    return user.name;   // error TS18047: 'user' is possibly 'null'.
}
```

`if (user === null) return;` 다음 줄부터는 TypeScript가 `user`를 `User`로 **좁혀서** 다루므로 `user.name`을 안전하게 쓸 수 있습니다. [앞 글의 `unknown`]({{ site.baseurl }}{% post_url 2026-11-30-typescript-intro-basic-types %})과 같은 타입 좁히기입니다. 이 검사는 `tsconfig.json`의 `strict`(그중 `strictNullChecks`)가 켜져 있을 때 동작합니다.

**Java의 null 처리와 비교**

```java
// 예시 코드 — Java
String printUserName(User user) {
    return user.getName();    // user 가 null 이면 실행 중 NullPointerException
}

Optional<User> findUser(...) { ... }   // "없을 수 있음"을 타입으로 드러내는 방법
```

| 비교 | Java | TypeScript (`strict`) |
|------|------|-----------------------|
| null이 들어갈 수 있는 변수 | 모든 참조 타입 (`User`도 null 가능) | **`| null`을 적은 타입만** |
| null 확인 누락 | 실행 중 `NullPointerException` | **컴파일 에러** |
| "없을 수 있음" 표현 | `Optional<User>` | `User | null` (또는 `User | undefined`, `?`) |

Java에서는 모든 참조 변수가 null일 수 있어 NPE를 실행 중에 만나지만, TypeScript는 null 가능성을 **타입에 적은 경우에만** 허용하고 확인을 강제합니다. [Spring Data JPA 글]({{ site.baseurl }}{% post_url 2026-11-04-spring-data-jpa-query-method-native-query %})에서 `findById`가 `Optional`을 반환해 "없으면 어떻게 할지"를 정하게 했던 것과 같은 목적을, 언어 차원에서 해결한 셈입니다.

```mermaid
flowchart TD
    U["user: User | null"] --> Q{"user === null ?"}
    Q -->|예| L["로그인 안내 후 return"]
    Q -->|아니오| N["여기부터 user: User<br/>(좁혀짐)"]
    N --> P["user.name 사용 가능"]
```

### 4. 인터섹션(`&`): A 이면서 B

```typescript
type Person = {
    name: string,
    age: number
}

type Student = {
    school: string,
    salary: number
}

type StudentPerson = Person & Student;

const sp: StudentPerson =
    { name: "홍길동", age: 20, school: "OO대", salary: 300000 };
```

> A & B : "A 이면서 동시에 B"인 타입을 의미한다. 여러 타입을 하나로 합쳐서, 모든 타입의 속성을 전부 가진 새로운 타입을 만들 때 사용된다. — 수업 주석

`StudentPerson`은 `Person`의 속성과 `Student`의 속성을 **모두** 가져야 합니다. 하나라도 빠지면 에러입니다.

| 연산 | 의미 | 값이 가져야 하는 것 |
|------|------|------------------|
| `A | B` (유니온) | A **또는** B | A의 모양이나 B의 모양 중 하나 |
| `A & B` (인터섹션) | A **그리고** B | A와 B의 속성 **전부** |

이름은 "합집합/교집합"인데 속성 개수로 보면 반대처럼 느껴질 수 있습니다. 타입을 "그 조건을 만족하는 **값들의 집합**"으로 보면 맞아떨어집니다. `Person & Student`를 만족하는 값은 두 조건을 모두 만족해야 하므로 집합은 좁아지고(교집합), 대신 갖춰야 할 속성은 많아집니다.

```java
// 예시 코드 — Java 에서 비슷한 표현
interface Person { String name(); int age(); }
interface Student { String school(); int salary(); }
record StudentPerson(String name, int age, String school, int salary)
        implements Person, Student {}
```

Java라면 인터페이스 두 개를 구현하는 클래스를 새로 정의해야 하지만, TypeScript는 `&` 한 줄로 타입을 조합합니다.

### 5. 제네릭: 타입을 매개변수로

```typescript
function test<T>(value: T): T {
    return value;
}

const num = test<number>(10);     // 타입을 명시 → T = number
const str = test('kim');          // 타입 추론 → T = string
```

> 함수 호출 시 전달되는 값에 따라 T가 결정이 된다. — 수업 주석

`<T>`는 **타입 매개변수**입니다. 함수를 정의할 때는 어떤 타입인지 정하지 않고, **호출할 때** 정합니다. 명시(`test<number>`)할 수도 있고, 넘긴 값으로 추론하게 할 수도 있습니다.

**왜 `any`를 쓰지 않을까?**

```typescript
// 예시 코드
function testAny(value: any): any { return value; }

const a = testAny('kim');   // a 의 타입 : any → 이후 검사 없음
const b = test('kim');      // b 의 타입 : string → 이후에도 검사됨
```

`any`로 받으면 무엇이든 받을 수는 있지만, 반환값도 `any`가 되어 **타입 정보를 잃습니다.** 제네릭은 "들어온 타입 그대로 나간다"는 관계를 유지하므로, 반환값이 `string`이라는 것을 TypeScript가 계속 압니다.

**목록과 함께 쓰기**

```typescript
type Member = {
    id: number,
    name: string
}

// Java 에서의 List<MemberDTO> 와 같은 의미
const memberList: Member[] = [
    { id: 1, name: 'kim' },
    { id: 2, name: 'lee' }
];

function getFirst<T>(list: T[]): T {
    return list[0];
}

console.log(getFirst<Member>(memberList));   // { id: 1, name: 'kim' }
```

`getFirst`는 어떤 타입의 배열이든 받아서 **그 타입의 요소 하나**를 돌려줍니다. `Member[]`를 넘기면 `Member`를, `number[]`를 넘기면 `number`를 반환한다고 TypeScript가 압니다.

**Java 제네릭과 비교**

```java
// 예시 코드 — Java
static <T> T getFirst(List<T> list) {
    return list.get(0);
}

List<MemberDTO> memberList = List.of(new MemberDTO(1, "kim"), new MemberDTO(2, "lee"));
MemberDTO first = getFirst(memberList);
```

| 비교 | Java | TypeScript |
|------|------|-----------|
| 제네릭 메서드 선언 | `static <T> T getFirst(List<T> list)` | `function getFirst<T>(list: T[]): T` |
| 타입 매개변수 위치 | 반환 타입 앞 | 함수 이름 뒤 |
| 리스트 타입 | `List<MemberDTO>` | `Member[]` (또는 `Array<Member>`) |
| 호출 시 타입 | 대부분 추론 | 추론 또는 `getFirst<Member>(...)` |
| 실행 중 타입 정보 | 지워짐 (type erasure) | 지워짐 |

[Java 제네릭 글]({{ site.baseurl }}{% post_url 2026-10-07-java-generic-basic-raw-type-wrapper %})에서 정리한 "타입을 매개변수화해 하나의 코드로 여러 타입을 안전하게 다룬다"는 개념이 그대로 같습니다. 둘 다 컴파일 단계에서만 타입을 검사하고 실행 중에는 지워진다는 점도 같습니다.

`useState<User | null>(null)`처럼 React Hook에도 제네릭을 쓰고, `Promise<Member[]>`처럼 비동기 결과의 타입을 표현할 때도 씁니다. TypeScript로 작성한 React·Next.js 코드에서 가장 자주 보게 될 문법입니다.

### 6. 네 가지 한눈에 보기

| 문법 | 의미 | 대표 용도 | Java에서 비슷한 것 |
|------|------|----------|-----------------|
| `type X = {...}` | 타입에 이름 | DTO, props 모양 | DTO 클래스, record |
| `A | B` | A 또는 B | `User | null`, 리터럴 유니온 | `Optional`, `enum` |
| `A & B` | A 그리고 B | 타입 조합 | 여러 인터페이스 구현 |
| `<T>` | 타입 매개변수 | 재사용 함수, 컬렉션 | 제네릭 |

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- `type 이름 = {...}`로 객체 모양에 이름을 붙여 재사용합니다. Java DTO와 비슷하지만 컴파일 후 사라지고, 이름이 아니라 모양으로 호환됩니다.
- 유니온 `A | B`는 둘 중 하나를 허용하며, `User | null`처럼 "값이 없을 수 있음"을 표현합니다. `strict`에서는 null 확인 없이 쓰면 컴파일 에러가 나고, 확인 후에는 타입이 좁혀집니다(Java의 NPE를 컴파일 단계로 앞당김).
- 인터섹션 `A & B`는 두 타입의 속성을 모두 가진 타입을 만듭니다.
- 제네릭 `<T>`는 호출할 때 타입이 정해지는 타입 매개변수로, `any`와 달리 입력과 출력의 타입 관계를 유지합니다. Java 제네릭과 개념이 같습니다.

## 더 학습하면 좋은 개념

- **`interface`와 `type`의 차이** — 확장(`extends`) 방식과 선언 병합 등, 둘 중 무엇을 쓸지의 기준입니다.
- **판별 유니온(Discriminated Union)** — `{ status: 'success', data } | { status: 'error', message }`처럼 공통 필드로 구분하는 패턴으로, API 응답 처리에 많이 쓰입니다.
- **제네릭 제약(`<T extends ...>`)** — [Java의 `<T extends ...>`]({{ site.baseurl }}{% post_url 2026-10-07-java-generic-bounded-wildcard %})처럼 들어올 수 있는 타입을 제한하는 방법입니다.
- **유틸리티 타입(`Partial`, `Pick`, `Omit`)** — 기존 타입에서 일부 속성만 고르거나 선택 속성으로 바꾸는 내장 제네릭 타입입니다.
- **React + TypeScript** — props 타입, `useState<T>`, 이벤트 타입을 지정하는 방법으로, Next.js 수업에서 이어집니다.

## 참고 자료

- [TypeScript Handbook - Everyday Types (Type Aliases, Union Types)](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
- [TypeScript Handbook - Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [TypeScript Handbook - Object Types (Intersection Types)](https://www.typescriptlang.org/docs/handbook/2/objects.html#intersection-types)
- [TypeScript Handbook - Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
- [TypeScript Handbook - Type Compatibility](https://www.typescriptlang.org/docs/handbook/type-compatibility.html)
- [TypeScript - strictNullChecks](https://www.typescriptlang.org/tsconfig/#strictNullChecks)
- [Oracle - Generic Methods (The Java Tutorials)](https://docs.oracle.com/javase/tutorial/java/generics/methods.html)
