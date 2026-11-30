---
layout: post
title: "실행 전에 타입 오류를 잡는 JavaScript - TypeScript 시작과 기본 타입, any와 unknown (Java와 비교)"
date: 2026-11-30 10:10:00 +0900
categories: [TypeScript]
tags: [typescript, javascript, java, static-typing, tsc]
mermaid: true
---

## 들어가며 (Situation)

React 수업을 마치고 Next.js 수업(`13_Next`)이 시작됐습니다. 그 첫 단계가 **TypeScript**입니다(`01_typescript`). [JavaScript 첫 글]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-runtime-variable-object %})에서 "JavaScript는 실행해 보기 전에는 타입을 확신할 수 없고, 이 단점 때문에 TypeScript가 많이 쓰인다"고 정리했는데, 이번에 그 TypeScript를 직접 다뤘습니다.

이 글은 TypeScript를 쓰는 이유와 기본 타입을, [다음 글]({{ site.baseurl }}{% post_url 2026-11-30-typescript-alias-union-generic %})은 타입 별칭·유니온·제네릭을 다룹니다. Java와 비교하며 정리했습니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. 실습 프로젝트는 TypeScript 7.0.2를 사용했고, 글의 컴파일 에러 메시지와 실행 결과는 같은 버전의 `tsc`와 `tsx`로 직접 실행해 확인했습니다. 설명은 TypeScript 공식 핸드북을 기준으로 했습니다.

## 문제 상황 (Task)

```javascript
function js(a, b) {
    return a + b;
}
console.log(js(10, '20'));   // 1020
```

숫자 덧셈을 의도한 함수에 문자열 `'20'`이 들어가자 `30`이 아니라 `"1020"`이 나왔습니다. 오류도 나지 않습니다. 실제로 실행해 보면 `js 방식의 문제 : 1020`이 출력됩니다.

- 이런 실수를 실행하기 **전에** 알 수는 없을까요?
- Java처럼 변수·매개변수·반환값에 타입을 정하면서도 JavaScript로 실행하려면?

## 해결 과정 (Action)

### 1. TypeScript란: 타입 문법을 더한 JavaScript

> TypeScript란? JavaScript에 "타입" 문법을 추가한 언어이다. 브라우저와 node.js는 해당 언어를 이해하지 못하기 때문에 tsc(typescript compiler)를 통해서 TS → JS로 번역 후 사용하게 된다. — 수업 주석

```typescript
// 변수 : 자료형
// function 함수명() : 반환타입 {}
function ts(a: number, b: number): number {
    return a + b;
}

console.log(ts(10, 20));       // 30
// console.log(ts(10, '20'));  // 컴파일 에러
```

```text
error TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

같은 실수를 TypeScript는 **코드를 실행하기 전에** 막습니다. 편집기에서도 빨간 줄로 바로 표시됩니다.

```mermaid
flowchart LR
    A["hello.ts<br/>(타입 포함)"] -->|"tsc 컴파일<br/>타입 검사"| B{오류?}
    B -->|있음| E["컴파일 에러<br/>(실행 전에 발견)"]
    B -->|없음| C["hello.js<br/>(타입이 지워진 JS)"]
    C --> D["Node.js / 브라우저 실행"]
```

[JavaScript와 Java 비교 글]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-runtime-variable-object %})의 그림과 겹쳐 보면 TypeScript의 위치가 분명해집니다.

| 비교 | Java | JavaScript | TypeScript |
|------|------|-----------|-----------|
| 타입 검사 시점 | 컴파일 (`javac`) | 실행 중 | **컴파일 (`tsc`)** |
| 컴파일 결과 | 바이트코드 (`.class`) | (컴파일 없음) | **JavaScript (`.js`)** |
| 실행 | JVM | JS 엔진 | JS 엔진 (변환된 JS) |
| 실행 시 타입 정보 | 남아 있음 | — | **지워짐** |

TypeScript는 Java처럼 실행 전에 타입을 검사하지만, 결과물은 결국 평범한 JavaScript입니다. 컴파일하면 타입 표기가 **모두 지워집니다.** 그래서 타입 검사는 컴파일 단계의 안전장치이고, 실행 중에는 아무 역할도 하지 않습니다(이 점이 아래 `any`, `unknown`에서 중요해집니다).

수업 주석이 정리한 사용 이유는 두 가지입니다.

- 실행하기 전 **컴파일 시점에서 오류를 발생**시킬 수 있다.
- 협업 시 **다른 사람이 작성한 코드의 문맥을 이해하기 쉬워진다.** 함수 선언만 봐도 무엇을 넣고 무엇을 받는지 알 수 있습니다.

### 2. 프로젝트 설정: tsconfig.json

```json
{
  "compilerOptions": {
    "target": "es2022",          // 변환 결과 JS 의 문법 버전
    "module": "nodenext",        // 모듈 방식 (import / export) - Node.js 기준
    "moduleDetection": "force",  // 모든 파일을 독립된 모듈로 취급
    "rootDir": "./",             // .ts 원본 위치
    "outDir": "./dist",          // tsc 실행 시 .js 결과물 위치
    "strict": true,              // 엄격한 타입 검사 - 항상 켜고 사용
    "types": ["node"],           // @types/node 의 타입(console, process 등) 사용
    "skipLibCheck": true         // node_modules 내부 타입 파일 검사 생략
  },
  "exclude": ["node_modules", "dist"]
}
```

| 옵션 | 의미 | Java로 비유하면 |
|------|------|----------------|
| `target` | 어떤 버전의 JS로 변환할지 | `javac --release 21` |
| `outDir` | 변환 결과 위치 | `build/classes` |
| `strict` | 엄격 검사 묶음 (`null` 체크, 암묵적 `any` 금지 등) | 컴파일러 경고를 에러로 |
| `moduleDetection: force` | 파일마다 독립 범위 | 파일마다 별도 클래스 |

`moduleDetection: "force"` 덕분에 실습 폴더의 여러 파일에서 `type User`를 각각 선언해도 이름이 충돌하지 않습니다. `strict`는 수업 주석대로 **항상 켜고** 씁니다. 꺼 두면 아래의 `null` 검사 같은 중요한 검사가 빠집니다.

```bash
npx tsc            # 전체 .ts 를 검사하고 dist/ 에 .js 생성
npx tsx 파일.ts     # 변환 + 실행을 한 번에 (학습·개발용)
```

실습 프로젝트는 `typescript`(tsc)와 `tsx`(TS 파일을 바로 실행하는 도구)를 개발 의존성으로 설치했습니다. 참고로 `tsx`는 실행만 하고 **타입 검사는 하지 않으므로**, 타입 오류 확인은 `tsc`나 편집기로 합니다.

### 3. 타입 주석과 타입 추론

```typescript
let name: string = 'kim';   // 타입 주석 : 변수명 뒤에 ": 타입"
let age = 20;               // 타입 추론 : 초기값을 보고 number 로 지정

// age = 'a';               // 에러 — age 는 이미 number
```

| 방식 | 문법 | 설명 |
|------|------|------|
| 타입 주석 | `let name: string = ...` | 개발자가 직접 타입을 적음 |
| 타입 추론 | `let age = 20` | TS가 초기값으로 타입을 정함 |

```java
// 예시 코드 — Java
String name = "kim";
var age = 20;        // Java 10+ 의 지역 변수 타입 추론
```

Java가 `타입 변수명` 순서라면 TypeScript는 `변수명: 타입` 순서입니다. 추론은 Java의 `var`와 같은 개념으로, 추론된 뒤에는 **타입이 고정**됩니다. `let age = 20` 뒤에 `age = 'a'`를 하면 "Type 'string' is not assignable to type 'number'." 에러가 납니다. [JavaScript의 `let`]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-runtime-variable-object %})처럼 아무 값이나 들어가지 않습니다.

초기값이 있으면 추론에 맡기고, 함수 매개변수나 초기값 없는 변수처럼 추론할 근거가 없는 곳에 주석을 다는 것이 일반적입니다.

### 4. 배열과 튜플

```typescript
let scores: number[] = [10, 20, 30];          // 가장 많이 쓰는 형태
let scores2: Array<number> = [10, 20, 30];    // 제네릭 형태

// 튜플 : 길이와 각 위치의 타입이 고정된 배열
let person: [string, number] = ['kim', 20];
// let p: [string, number] = ['kim', 20, 3];  // 에러 — 2개만 허용
```

| 타입 | 의미 | Java 대응 |
|------|------|----------|
| `number[]` / `Array<number>` | 숫자만 담는 배열 | `int[]`, `List<Integer>` |
| `[string, number]` | 0번은 문자열, 1번은 숫자, 길이 2 | (없음, 보통 record로 표현) |

[JavaScript 배열]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-function-arrow-higher-order %})은 아무 타입이나 섞을 수 있었지만, `number[]`에는 숫자만 들어갑니다. 튜플은 [React의 `useState`]({{ site.baseurl }}{% post_url 2026-11-30-react-state-usestate %})가 반환하는 `[값, setter]`처럼 "위치마다 의미가 다른 짧은 배열"을 표현할 때 쓰입니다.

### 5. 객체 타입: readonly와 선택 속성

```typescript
let menu: {
    readonly id: number,    // 읽기 전용
    name: string,
    email?: string          // 선택 속성 (있어도 되고 없어도 됨)
} = { id: 1, name: 'kim' };

// menu.id = 2;           // 에러 — 읽기 전용
// menu.price = 2000;     // 에러 — 정의하지 않은 속성
```

```text
error TS2540: Cannot assign to 'id' because it is a read-only property.
error TS2339: Property 'price' does not exist on type '{ readonly id: number; name: string; email?: string | undefined; }'.
```

| 표기 | 의미 | Java 대응 |
|------|------|----------|
| `readonly id: number` | 처음 값 이후 수정 불가 | `final` 필드 |
| `email?: string` | 없어도 됨 (`string | undefined`) | `null`일 수 있는 필드, `Optional` |
| 정의 안 한 속성 추가 | 에러 | 클래스에 없는 필드 접근 불가 |

[JavaScript 객체]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-runtime-variable-object %})는 실행 중에 아무 프로퍼티나 추가할 수 있어 `Map`에 가까웠습니다. TypeScript의 객체 타입은 **정해진 모양만 허용**해서 Java 클래스의 필드 정의에 가까워집니다. 에러 메시지에 `email?: string | undefined`로 표시되는 것처럼, 선택 속성은 "값이 없을 수도 있다(`undefined`)"는 뜻이 타입에 포함됩니다.

`readonly`는 [`const`·`final`]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-runtime-variable-object %})처럼 **컴파일 단계에서만** 재할당을 막습니다. 컴파일된 JS에는 `readonly`가 남지 않습니다.

### 6. 함수 타입

```typescript
function add(a: number, b: number): string {
    return "a + b 의 결과 : " + (a + b);
}

const multiply = (a: number, b: number): void => console.log(a * b);
```

| 위치 | TypeScript | Java |
|------|-----------|------|
| 매개변수 | `a: number` | `int a` |
| 반환 타입 | `): string {` (괄호 뒤) | `String add(...)` (이름 앞) |
| 반환값 없음 | `void` | `void` |
| 화살표 함수 | `(a: number): void => ...` | 람다는 함수형 인터페이스로 타입 지정 |

반환 타입도 추론되지만, 함수는 "무엇을 돌려주기로 약속했는지"가 중요한 문서 역할을 하므로 명시하는 경우가 많습니다. 반환 타입을 `string`으로 적었는데 숫자를 반환하면 함수 **안에서** 에러가 납니다. 호출하는 쪽이 아니라 약속을 어긴 곳에서 바로 잡히는 것이 장점입니다.

### 7. any와 unknown: 타입을 모를 때

**any: 타입 검사를 포기**

```typescript
let test: any = 'hi';
test = 20;                        // 무엇이든 가능
console.log(test.toUpperCase());  // 컴파일 OK → 실행 시 에러
```

```text
TypeError: test.toUpperCase is not a function
```

> any : 타입 검사를 포기한다. 즉 어떤 값이든 들어갈 수 있다. TS를 사용하는 이유를 포기한다. → js처럼 동작하게 — 수업 주석

`any`로 선언하면 TypeScript가 그 변수에 대해 **아무것도 검사하지 않습니다.** 숫자에 `toUpperCase()`를 호출해도 컴파일이 통과하고, 실제로 실행해 보면 [JavaScript 때와 똑같은]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-runtime-variable-object %}) 런타임 에러가 납니다. 앞서 말했듯 실행 중에는 타입 정보가 없기 때문에, 컴파일 단계에서 놓친 오류는 실행 중에 그대로 터집니다.

**unknown: 무엇이든 받되, 쓰기 전에 확인**

```typescript
let test2: unknown = 'hi';
test2 = 20;

// test2.toUpperCase();   // 에러 — 'test2' is of type 'unknown'.

if (typeof test2 === 'string') {
    // 이 블록 안에서는 test2 가 string 이 확실하다
    console.log(test2.toUpperCase());
}
```

> unknown : 어떤 값이든 들어갈 수 있지만, 사용 전 타입을 확인해야 한다. 안전한 any라고 보면 좋다. 외부 API 응답, json() 파싱 등의 결과처럼 타입을 미리 판단할 수 없는 경우에 any 대신 작성한다. — 수업 주석

`unknown`도 아무 값이나 담을 수 있지만, **타입을 확인하기 전에는 사용할 수 없습니다.** `typeof test2 === 'string'` 검사를 통과한 `if` 블록 안에서는 TypeScript가 `test2`를 `string`으로 좁혀서 다룹니다. 이를 **타입 좁히기(narrowing)**라고 합니다.

| 비교 | `any` | `unknown` |
|------|-------|-----------|
| 아무 값이나 대입 | O | O |
| 바로 메서드 호출·속성 접근 | O (검사 안 함) | **X (컴파일 에러)** |
| 사용 방법 | 그냥 사용 | `typeof`, `instanceof` 등으로 확인 후 |
| 안전성 | JS와 같음 | 확인을 강제 |
| Java로 비유 | (대응 없음, 검사 자체를 끔) | `Object`를 받아 `instanceof`로 확인 후 캐스팅 |

```java
// 예시 코드 — Java 에서 unknown 과 비슷한 흐름
Object value = "hi";
if (value instanceof String s) {      // Java 16+ 패턴 매칭
    System.out.println(s.toUpperCase());
}
```

[React fetch 글]({{ site.baseurl }}{% post_url 2026-11-30-react-fetch-pokemon %})의 `await res.json()` 결과처럼 **외부에서 들어오는 데이터**는 실제로 어떤 모양인지 코드가 보장할 수 없습니다. 이런 값에 `any`를 쓰면 TypeScript의 보호를 잃으므로, `unknown`으로 받고 확인한 뒤 쓰는 것이 안전합니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- TypeScript는 JavaScript에 타입 문법을 더한 언어로, `tsc`가 실행 전에 타입을 검사하고 타입을 지운 JavaScript로 변환합니다. 실행 중에는 타입 정보가 없습니다.
- `tsconfig.json`에서 변환 버전·출력 위치·검사 수준을 정하며, `strict`는 항상 켭니다. `tsx`는 실행만 하고 타입 검사는 하지 않습니다.
- `변수: 타입`(주석)으로 지정하거나 초기값으로 추론하며, 추론된 타입은 고정됩니다(Java의 `var`와 같음).
- 배열은 `number[]`, 위치별 타입이 고정된 짧은 배열은 튜플 `[string, number]`로 씁니다.
- 객체 타입은 정해진 모양만 허용하며, `readonly`(Java `final`)와 선택 속성 `?`를 쓸 수 있습니다.
- 함수는 매개변수와 반환 타입을 명시합니다(반환 타입은 괄호 뒤).
- `any`는 검사를 포기해 런타임 에러를 그대로 남기고, `unknown`은 타입 확인(좁히기)을 강제해 외부 데이터에 안전합니다.

## 더 학습하면 좋은 개념

- **`interface`** — 객체 모양을 정의하는 또 다른 방법으로, `type`과의 차이가 자주 비교됩니다.
- **타입 좁히기(Narrowing) 심화** — `in`, `instanceof`, 판별 유니온 등 `typeof` 외의 좁히기 방법입니다.
- **`strict` 하위 옵션** — `strictNullChecks`, `noImplicitAny` 등 각 옵션이 무엇을 검사하는지입니다.
- **런타임 검증 라이브러리(Zod 등)** — 실행 중에는 타입이 없다는 한계를 보완해, API 응답을 실제로 검사하는 방법입니다.
- **TypeScript 7 (네이티브 컴파일러)** — 실습에서 쓴 7.x 버전이 이전 버전과 무엇이 달라졌는지입니다.

## 참고 자료

- [TypeScript Handbook - The Basics](https://www.typescriptlang.org/docs/handbook/2/basic-types.html)
- [TypeScript Handbook - Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
- [TypeScript Handbook - Object Types](https://www.typescriptlang.org/docs/handbook/2/objects.html)
- [TypeScript Handbook - Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [TypeScript - TSConfig Reference](https://www.typescriptlang.org/tsconfig/)
- [TypeScript Handbook - Tuple Types](https://www.typescriptlang.org/docs/handbook/2/objects.html#tuple-types)
- [tsx (GitHub)](https://github.com/privatenumber/tsx)
