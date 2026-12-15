---
layout: post
title: "URI는 명사, 메서드는 동사 - 티켓 예매로 배우는 REST API 설계와 상태 코드 고르기 (404·409·500의 차이)"
date: 2026-12-15 09:10:00 +0900
categories: [Spring]
tags: [rest-api, http, status-code, spring-boot, api-design]
mermaid: true
---

## 들어가며 (Situation)

[React 데이터 요청 글]({{ site.baseurl }}{% post_url 2026-11-30-react-fetch-pokemon %})에서 프론트는 `fetch`로 외부 API를 호출하고 JSON을 받아 화면을 그렸습니다. 이번 수업(`14_RestAPI/module01-rest-api`)은 반대편, 그 **API를 만드는 백엔드**입니다. 공연 티켓 예매를 예제로 예매 목록·상세·예매하기·좌석 변경·예매 취소 API를 만들었습니다.

이 주제는 3편으로 정리합니다.

1. REST 설계 원칙과 상태 코드 고르기 (이 글)
2. [ResponseEntity와 공통 응답 템플릿으로 CRUD 구현하기]({{ site.baseurl }}{% post_url 2026-12-15-spring-responseentity-crud %})
3. [Swagger(springdoc)로 API 명세서 만들기]({{ site.baseurl }}{% post_url 2026-12-15-springdoc-swagger-api-docs %})

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2를 사용했고, HTTP 메서드와 상태 코드 설명은 HTTP 표준 문서(RFC 9110)와 MDN을 기준으로 했습니다. 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다.

## 문제 상황 (Task)

지금까지의 Spring MVC 컨트롤러는 주소에 동사가 들어가 있었습니다.

```text
GET  /menu/list           메뉴 목록
GET  /menu/regist         등록 화면
POST /menu/regist         등록 처리
POST /menu/modify         수정 처리
POST /menu/delete         삭제 처리
```

화면(HTML)을 돌려주는 서버에서는 문제가 없었습니다. 하지만 프론트엔드(React)와 모바일 앱이 **데이터만** 주고받는 API라면 이런 질문이 생깁니다.

- 주소를 사람마다 `/getReservation`, `/doReserve`, `/cancelReservation`처럼 제각각 지으면, 다른 개발자가 주소를 보고 무슨 일을 하는지 예측할 수 있을까요?
- 요청이 실패했을 때 무조건 500을 보내면 프론트는 사용자에게 무엇을 보여 줘야 할까요?
- "없는 예매 번호"와 "이미 팔린 좌석"은 둘 다 실패인데, 같은 신호로 알려도 될까요?

## 해결 과정 (Action)

### 1. REST: 자원은 URI로, 행위는 HTTP 메서드로

**REST**(Representational State Transfer)는 웹의 원래 방식대로 API를 설계하자는 원칙입니다. 핵심은 하나입니다.

> URI는 '무엇을(자원, 명사)', HTTP 메서드는 '어떻게(행위, 동사)' — 수업 주석

```text
✗  GET  /getReservation?no=1
✗  POST /doReserve
✗  POST /cancelReservation

○  GET    /entity/reservations/1
○  POST   /entity/reservations
○  DELETE /entity/reservations/1
```

URI에는 **자원(reservations, 예매들)**만 적고, 그 자원에 무엇을 할지는 **HTTP 메서드**가 말합니다. HTTP에는 이미 "가져와(GET)", "만들어(POST)", "바꿔(PUT)", "지워(DELETE)"라는 동사가 있으므로, URI에 동사를 또 쓸 필요가 없습니다.

수업에서 설계한 예매 API는 다음과 같습니다.

| 하고 싶은 일 | 메서드 | URI | 성공 시 | 실패 시 |
|-------------|--------|-----|--------|--------|
| 예매 목록 | `GET` | `/entity/reservations` | 200 OK | |
| 예매 상세 | `GET` | `/entity/reservations/{no}` | 200 OK | 404 Not Found |
| 예매하기 | `POST` | `/entity/reservations` | 201 Created + Location | 409 Conflict (이미 팔린 좌석) |
| 좌석 변경 | `PUT` | `/entity/reservations/{no}` | 200 OK | 404, 409 |
| 예매 취소 | `DELETE` | `/entity/reservations/{no}` | 204 No Content | 404 Not Found |

URI는 두 종류뿐입니다. **모음**(`/reservations`)과 **모음 안의 하나**(`/reservations/{no}`). 다섯 가지 기능이 메서드로만 구분됩니다.

```mermaid
flowchart LR
    subgraph collection ["/entity/reservations (모음)"]
        G1[GET → 목록]
        P1[POST → 새로 만들기]
    end
    subgraph item ["/entity/reservations/{no} (하나)"]
        G2[GET → 1건 조회]
        U2[PUT → 바꾸기]
        D2[DELETE → 지우기]
    end
```

**URI 짓는 규칙**

| 규칙 | 좋은 예 | 나쁜 예 |
|------|--------|--------|
| 자원은 **명사**, 모음은 **복수형** | `/reservations` | `/getReservation`, `/reservation-list` |
| 특정 자원은 경로에 식별자 | `/reservations/1` | `/reservations?no=1` (조회 조건이 아니라 식별자) |
| 동사는 메서드로 | `DELETE /reservations/1` | `POST /reservations/1/cancel` |
| 소문자, 단어 구분은 하이픈 | `/seat-maps` | `/seatMaps` |
| 검색·필터·정렬은 쿼리 스트링 | `/reservations?seat=A-1` | `/reservations/seat/A-1/search` |

[Spring MVC 요청 매핑 글]({{ site.baseurl }}{% post_url 2026-10-28-spring-mvc-request-mapping %})에서 쓴 `@GetMapping`, `@PostMapping`, `@PathVariable`이 그대로 쓰이고, 거기에 `@PutMapping`, `@DeleteMapping`이 더해졌습니다. [React Router 글]({{ site.baseurl }}{% post_url 2026-11-24-react-css-module-router %})의 `useParams`가 받던 `/menu/:menuCode`와도 같은 모양입니다.

### 2. HTTP 메서드의 성질: 안전과 멱등

| 메서드 | 의미 | 바디 | 안전 | 멱등 |
|--------|------|------|:---:|:---:|
| `GET` | 조회 | 보통 없음 | O | O |
| `POST` | 생성 (모음에 새 항목 추가) | 있음 | X | X |
| `PUT` | **전체** 교체 | 있음 | X | O |
| `PATCH` | **일부** 수정 | 있음 | X | X(보장 안 됨) |
| `DELETE` | 삭제 | 보통 없음 | X | O |

- **안전(safe)**: 서버의 데이터를 바꾸지 않는다. `GET`은 몇 번을 호출해도 예매 내역이 바뀌지 않습니다.
- **멱등(idempotent)**: 같은 요청을 여러 번 보내도 **결과 상태가 한 번 보낸 것과 같다**.

멱등은 네트워크가 끊겨 응답을 못 받았을 때 **다시 보내도 되는지**를 알려 줍니다.

| 요청을 두 번 보내면 | 결과 |
|-------------------|------|
| `PUT /reservations/1` (좌석 A-3으로) | 두 번째도 A-3. 상태가 같음 → 재전송 안전 |
| `DELETE /reservations/1` | 첫 번째에 삭제, 두 번째는 404지만 **서버 상태**는 "1번 없음"으로 같음 |
| `POST /reservations` | 예매가 **두 건** 생김 → 함부로 재전송하면 안 됨 |

수업 코드의 주석도 이 구분을 짚습니다.

> PUT은 자원 '전체'를 보낸 값으로 바꾼다. (일부 필드만 바꿀 때는 PATCH를 쓴다) — 수업 주석

[미니 프로젝트]({{ site.baseurl }}{% post_url 2026-11-04-spring-mvc-method-validation-responsebody-exception %})에서 PRG 패턴으로 POST 재전송(새로고침 시 중복 등록)을 막았던 이유가, POST가 멱등이 아니기 때문이었습니다.

> HTML `<form>`은 `GET`, `POST`만 보낼 수 있어서 지금까지 수정·삭제도 `POST /menu/modify`처럼 만들었습니다. API는 `fetch`나 앱이 호출하므로 `PUT`, `DELETE`를 그대로 쓸 수 있습니다.

### 3. 상태 코드: 프론트가 보여 줄 화면을 정하는 신호

> 상태 코드는 프론트가 '어떤 화면을 보여줄지' 결정하는 신호다. — 수업 주석

응답의 첫 줄에 오는 세 자리 숫자가 **상태 코드**입니다. 첫 자리가 범주를 나타냅니다.

| 범주 | 의미 | 이번 실습에서 |
|------|------|-------------|
| 2xx | 성공 | 200, 201, 204 |
| 3xx | 다른 곳으로 이동 | (redirect) |
| 4xx | **요청한 쪽**의 문제 | 404, 409 |
| 5xx | **서버** 쪽의 문제 | 500 |

**성공도 세 가지로 나눈다**

| 코드 | 의미 | 쓰는 곳 | 바디 |
|------|------|--------|------|
| **200 OK** | 성공, 결과를 돌려준다 | 조회, 수정 | 결과 데이터 |
| **201 Created** | 성공, **새 자원을 만들었다** | 생성(POST) | 없어도 됨. **`Location` 헤더**에 새 자원 주소 |
| **204 No Content** | 성공, **돌려줄 내용은 없다** | 삭제, 바디 없는 수정 | 없음 |

> 수정 성공은 200 OK (또는 바디가 없다면 204 No Content). 201 Created는 "새로운 자원이 생겼다"는 뜻이므로 수정에는 쓰지 않는다. — 수업 주석

201의 `Location` 헤더는 "방금 만든 예매는 `/entity/reservations/5`에 있다"는 뜻입니다. 프론트는 이 주소로 바로 예매 내역을 조회하거나 '예매 완료' 화면으로 이동할 수 있습니다.

### 4. 실패의 이유마다 다른 코드: 404 vs 409 vs 500

수업에서 가장 강조한 부분입니다. 두 가지 시나리오가 나옵니다.

**시나리오 1: 없는 예매 번호를 조회하면 500이 와요**

> [웹 개발자의 버그 제보] "없는 예매 번호(999)로 조회했더니 500이 와요. 서버가 고장 난 건가요?" — 수업 주석

```java
// 예시 코드 — 문제가 됐던 예전 방식
ReservationDTO found = reservations.stream()
        .filter(r -> r.getNo() == reservationNo)
        .toList()
        .get(0);       // 999번이면 빈 리스트 → IndexOutOfBoundsException
```

찾는 예매가 없으면 빈 리스트에서 `get(0)`을 하다가 예외가 터지고, Spring은 처리되지 않은 예외에 **500 Internal Server Error**를 보냅니다. 프론트는 500을 받으면 "서버 점검 중입니다. 잠시 후 다시 시도해 주세요"를 띄웁니다. 하지만 서버는 멀쩡하고, 진짜 상황은 "그런 예매 내역은 없어요"입니다. 이때 보내야 할 코드는 **404 Not Found**입니다.

**시나리오 2: 20시 정각, 수만 명이 A-1 좌석을 누른다**

> 20시 정각, A-1 좌석을 수만 명이 동시에 누른다. 성공하는 사람은 단 한 명이다. 나머지 사람에게는 어떤 상태 코드를 보내야 할까? — 수업 주석

| 보낸 코드 | 프론트의 반응 | 맞나? |
|----------|-------------|------|
| 500 Internal Server Error | "서버 점검 중입니다" | ✗ 서버는 멀쩡하다. 거짓말이다 |
| 404 Not Found | "없는 좌석입니다" | ✗ 좌석은 분명히 있다 |
| **409 Conflict** | "이미 선택된 좌석입니다" + 좌석 배치도 새로고침 | ○ |

> 409 Conflict는 "요청 자체는 올바르지만, 지금 서버의 상태와 충돌해서 처리할 수 없다"는 뜻이다. 같은 '실패'라도 이유마다 상태 코드가 달라야, 프론트가 사용자에게 맞는 안내를 띄울 수 있다. — 수업 주석

```mermaid
flowchart TD
    R[요청 실패] --> Q1{누구 잘못?}
    Q1 -->|서버 내부 오류<br/>예상 못한 예외| C500["500<br/>'잠시 후 다시 시도'"]
    Q1 -->|요청 쪽| Q2{무엇이 문제?}
    Q2 -->|요청 값 형식이 틀림| C400["400 Bad Request<br/>'입력값을 확인하세요'"]
    Q2 -->|대상이 없음| C404["404 Not Found<br/>'존재하지 않는 예매'"]
    Q2 -->|요청은 맞지만<br/>현재 상태와 충돌| C409["409 Conflict<br/>'이미 선택된 좌석'"]
```

| 코드 | 의미 | 예매 API에서 | 프론트가 할 일 |
|------|------|-------------|--------------|
| 400 Bad Request | 요청 형식·값이 잘못됨 | 좌석 번호 누락 등 | 입력 폼에 오류 표시 |
| 404 Not Found | 대상 자원이 없음 | 없는 예매 번호 | "존재하지 않는 예매" 안내 |
| 409 Conflict | 현재 상태와 충돌 | 이미 팔린 좌석 | "이미 선택된 좌석" + 배치도 새로고침 |
| 500 Internal Server Error | 서버 내부 오류 | 예상 못한 예외 | "잠시 후 다시 시도" |

[미니 프로젝트의 ErrorCode]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})에서 "대상이 없으면 404, 입력이 틀리면 400, 현재 상태와 충돌하면 409"로 나눴던 것과 같은 기준입니다. 그때는 에러 **화면**의 숫자였다면, 이번에는 API 응답의 상태 코드 자체가 프론트에게 보내는 신호입니다.

**프론트에서는 이렇게 쓰인다**

[fetch 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})에서 "fetch는 404·500에서도 실패하지 않으므로 `res.ok`와 `res.status`를 직접 확인해야 한다"고 정리했습니다. 상태 코드를 제대로 나눠 보내면 프론트는 이렇게 분기할 수 있습니다.

```javascript
// 예시 코드 — 프론트(React) 쪽
const res = await fetch('/entity/reservations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seat: 'A-1', name: '홍길동', pwd: '1234' })
});

if (res.status === 201) {
    navigate(res.headers.get('Location'));              // 예매 완료 화면으로
} else if (res.status === 409) {
    alert('이미 선택된 좌석입니다.');
    reloadSeatMap();                                    // 좌석 배치도 새로고침
} else {
    alert('잠시 후 다시 시도해 주세요.');
}
```

서버가 모든 실패를 500으로 보내면 프론트는 이런 분기를 할 수 없습니다. **상태 코드는 백엔드와 프론트 사이의 약속**입니다.

### 5. 동시 예매는 상태 코드만으로는 해결되지 않는다

수업 주석은 한계도 함께 밝혔습니다.

> 진짜 티켓팅 서비스는 '동시에' 들어온 요청 중 한 명만 성공시키기 위해 DB 잠금(Lock) 등을 쓴다. 이 부분은 DB를 배운 뒤의 이야기이고, 지금은 '실패를 어떤 상태 코드로 알릴지'에 집중한다. — 수업 주석

실습 코드는 "좌석이 이미 있는지 확인 → 없으면 추가"를 두 단계로 합니다. 두 요청이 거의 동시에 와서 둘 다 "아직 없음"을 확인하면 같은 좌석이 두 번 팔릴 수 있습니다. 게다가 컨트롤러는 [싱글톤 Bean]({{ site.baseurl }}{% post_url 2026-10-26-spring-bean-scope-singleton-prototype %})이라 여러 요청 스레드가 같은 `ArrayList`를 동시에 건드립니다. 이번 실습은 DB 없이 **API 모양과 상태 코드**에 집중한 것이고, 실제로는 DB의 유니크 제약·잠금·[트랜잭션]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})으로 동시성을 처리합니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- REST는 URI에 자원(명사, 복수형)만 쓰고 행위는 HTTP 메서드로 표현합니다. 예매 API는 `/reservations`(모음)와 `/reservations/{no}`(하나) 두 URI에 GET·POST·PUT·DELETE를 조합했습니다.
- GET은 안전하고 멱등, PUT·DELETE는 멱등, POST는 멱등이 아닙니다. PUT은 전체 교체, PATCH는 일부 수정입니다.
- 성공은 200(결과 반환)·201(생성, `Location` 헤더)·204(내용 없음)로 나눕니다.
- 실패는 이유마다 다른 코드로 알립니다. 대상이 없으면 404, 현재 상태와 충돌하면 409, 서버 내부 오류만 500입니다. 처리하지 않은 예외는 500이 되므로, 예상 가능한 실패는 직접 알맞은 코드로 응답해야 합니다.
- 상태 코드는 프론트가 사용자에게 보여 줄 화면을 정하는 약속입니다.

## 더 학습하면 좋은 개념

- **Richardson 성숙도 모델과 HATEOAS** — REST를 단계별로 나눈 모델이며, 실습 프로젝트에 의존성만 추가된 `spring-boot-starter-hateoas`가 다루는 마지막 단계(응답에 다음 행동 링크 포함)입니다.
- **PATCH와 부분 수정** — 일부 필드만 바꾸는 요청의 설계 방법입니다.
- **API 버전 관리(`/v1/...`)** — 이미 쓰는 프론트를 깨지 않고 API를 바꾸는 방법입니다.
- **멱등 키(Idempotency-Key)** — 결제처럼 POST 재전송이 위험한 요청을 안전하게 재시도하는 방법입니다.
- **동시성 제어(낙관적·비관적 잠금)** — 같은 좌석을 두 명이 예매하지 못하게 하는 DB 수준의 해결책입니다.

## 참고 자료

- [RFC 9110 - HTTP Semantics: Methods](https://www.rfc-editor.org/rfc/rfc9110.html#name-methods)
- [RFC 9110 - HTTP Semantics: Status Codes](https://www.rfc-editor.org/rfc/rfc9110.html#name-status-codes)
- [MDN - HTTP request methods](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods)
- [MDN - HTTP response status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
- [MDN - Idempotent (Glossary)](https://developer.mozilla.org/en-US/docs/Glossary/Idempotent)
- [MDN - 409 Conflict](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/409)
- [Spring Framework Reference - Request Mapping](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-requestmapping.html)
