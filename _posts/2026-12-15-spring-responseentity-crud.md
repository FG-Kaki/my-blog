---
layout: post
title: "상태 코드와 헤더까지 직접 정하는 응답 - Spring ResponseEntity와 공통 응답 템플릿으로 예매 CRUD API 만들기"
date: 2026-12-15 09:20:00 +0900
categories: [Spring]
tags: [spring-boot, rest-api, responseentity, requestbody, restcontroller]
mermaid: true
---

## 들어가며 (Situation)

[REST 설계 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})에서 예매 API의 URI와 상태 코드를 설계했습니다. 이 글은 그 설계를 Spring 코드로 옮긴 부분입니다. 핵심은 상태 코드·헤더·바디를 직접 정할 수 있는 `ResponseEntity`와, 모든 API가 같은 모양으로 응답하게 하는 **공통 응답 템플릿**입니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2를 사용했고, 설명은 Spring 공식 문서를 기준으로 했습니다. 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다. 프로젝트를 직접 실행해 응답을 캡처하지는 않았으며, 응답 예시는 코드를 바탕으로 정리했습니다.

## 문제 상황 (Task)

[미니 프로젝트의 카테고리 API]({{ site.baseurl }}{% post_url 2026-11-04-spring-mvc-method-validation-responsebody-exception %})는 `@ResponseBody`로 `List<CategoryDTO>`를 그대로 반환했습니다.

```java
@GetMapping("/category")
@ResponseBody
public List<CategoryDTO> findCategoryList() { ... }   // 항상 200, 바디는 배열
```

이 방식으로는 다음을 표현하기 어렵습니다.

- 성공할 때 200이 아니라 **201이나 204**를 보내야 하는 경우
- 실패할 때 **404, 409**를 보내면서 이유를 함께 알려 주는 경우
- 201 응답에 **`Location` 헤더**를 붙이는 경우
- 여러 개발자가 만든 API가 성공·실패 모두 **같은 모양**의 JSON을 돌려주게 하는 경우

## 해결 과정 (Action)

### 1. @RestController: 모든 메서드가 데이터를 응답

```java
@RestController
@RequestMapping("/entity")
public class ResponseController {
    ...
}
```

`@RestController`는 `@Controller` + `@ResponseBody`입니다. 클래스의 **모든** 메서드가 반환값을 View 이름이 아니라 응답 본문(JSON)으로 보냅니다. 미니 프로젝트에서 메서드마다 붙였던 `@ResponseBody`를 클래스에 한 번 적용한 셈입니다.

| 비교 | `@Controller` | `@RestController` |
|------|--------------|-------------------|
| 반환값 | View 이름 → Thymeleaf가 HTML 생성 | 객체 → Jackson이 JSON 생성 |
| 응답 | HTML 페이지 | 데이터 (JSON) |
| 쓰는 곳 | 서버 렌더링 화면 | React·앱이 호출하는 API |

`@RequestMapping("/entity")`가 클래스에 있으므로 메서드의 `/reservations`와 합쳐져 `/entity/reservations`가 됩니다.

**DB 대신 리스트**

```java
// DB 역할을 하는 필드
// 아직 DB 가 없어도 API 는 먼저 만들 수 있다.
private List<ReservationDTO> reservations;

public ResponseController() {
    this.reservations = new ArrayList<>();
    // 샘플 데이터 : 20시 정각 티켓 오픈 — 앞줄 좌석은 몇 초 만에 팔렸다.
    reservations.add(new ReservationDTO(1, "A-1", "김다온", "1111", LocalDateTime.of(2026, 12, 14, 20, 0, 0)));
    reservations.add(new ReservationDTO(2, "A-2", "이도윤", "2222", LocalDateTime.of(2026, 12, 14, 20, 0, 0)));
    reservations.add(new ReservationDTO(3, "A-5", "박서연", "3333", LocalDateTime.of(2026, 12, 14, 20, 0, 1)));
    reservations.add(new ReservationDTO(4, "B-4", "최하준", "4444", LocalDateTime.of(2026, 12, 14, 20, 0, 3)));
}
```

수업 주석대로 "아직 DB가 없어도 API는 먼저 만들 수 있다"는 점이 중요합니다. API의 **모양(URI, 요청, 응답, 상태 코드)**을 먼저 확정하면, 프론트는 그 약속대로 화면을 개발하고 백엔드는 나중에 이 리스트를 [JPA Repository]({{ site.baseurl }}{% post_url 2026-11-04-spring-data-jpa-query-method-native-query %})로 바꾸면 됩니다. [미니 프로젝트의 Fake 구현체]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})와 같은 발상입니다.

### 2. 공통 응답 템플릿: ResponseMessage

```java
// 해당 클래스는 공통 응답 템플릿이다.
// 여러 명의 개발자가 API 를 개발할 때
// 하나의 표준 응답 클래스를 통해서 응답할 수 있게 한다.
@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
public class ResponseMessage {
    private int httpStatusCode;            // HTTP 상태 코드 (응답 상태 코드와 동일)
    private String message;                // 응답 메시지 (성공/실패 사유)
    private Map<String, Object> data;      // 응답 데이터 (실패 시 null)
}
```

모든 API가 성공이든 실패든 이 모양으로 응답합니다.

```json
// 예시 — 성공
{
  "httpStatusCode": 200,
  "message": "조회 성공~~",
  "data": {
    "reservation": { "no": 1, "seat": "A-1", "name": "김다온", "pwd": "1111", "reservedAt": "2026-12-14T20:00:00" }
  }
}
```

```json
// 예시 — 실패
{
  "httpStatusCode": 404,
  "message": "999번 예매 내역은 존재하지 않습니다.",
  "data": null
}
```

**왜 필요할까?** 개발자마다 성공은 `{ "result": ... }`, 실패는 `{ "error": ... }`처럼 제각각 응답하면, 프론트는 API마다 응답을 꺼내는 코드를 따로 짜야 합니다. 템플릿이 있으면 프론트는 **항상 `message`로 안내 문구를, `data`로 결과를** 꺼내면 됩니다. [미니 프로젝트의 `ErrorCode`]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})가 에러를 한 모양으로 통일했던 것을 성공 응답까지 넓힌 것입니다.

`data`를 `Map<String, Object>`로 둔 것은 API마다 담을 데이터가 다르기 때문입니다. 목록 조회는 `"reservations"` 키에 리스트를, 상세 조회는 `"reservation"` 키에 객체 하나를 담습니다.

### 3. ResponseEntity: 바디·헤더·상태 코드를 한 번에

> ResponseEntity 타입이란? Spring에서 Http 응답을 보낼 때 보다 정밀하게 응답을 제어하기 위해 사용되는 클래스이다. 응답 헤더, 상태코드, 응답 바디를 커스텀할 수 있다. — 수업 주석

HTTP 응답은 세 부분으로 이루어집니다.

```text
HTTP/1.1 201 Created                         ← 상태 코드
Location: /entity/reservations/5             ← 헤더 (메타 정보)
Content-Type: application/json;charset=UTF-8

{ "httpStatusCode": ..., ... }               ← 바디 (실제 데이터)
```

`ResponseEntity<T>`는 이 세 가지를 모두 담는 객체입니다. `T`는 바디의 타입입니다. 수업에서는 만드는 방법을 세 가지 보여 줬습니다.

**방법 1: 생성자 — 바디, 헤더, 상태 코드**

```java
@GetMapping("/reservations")
public ResponseEntity<ResponseMessage> findAll() {

    HttpHeaders headers = new HttpHeaders();
    // json 으로 응답할 것이며, UTF-8 방식으로 인코딩 하겠다.
    headers.setContentType(new MediaType("application", "json", Charset.forName("UTF-8")));

    Map<String, Object> response = new HashMap<>();
    response.put("reservations", reservations);

    ResponseMessage responseMessage = new ResponseMessage(200, "예매 목록 조회 성공!", response);

    // 1. 응답 바디  2. 헤더  3. 상태코드
    return new ResponseEntity<>(responseMessage, headers, HttpStatus.OK);
}
```

**방법 2: 메서드 체이닝 (가장 많이 쓰는 방법)**

```java
return ResponseEntity
        .ok()                    // 200
        .headers(headers)
        .body(new ResponseMessage(200, "조회 성공~~", responseMap));
```

**방법 3: `status()`로 상태 코드 직접 지정**

```java
return ResponseEntity
        .status(HttpStatus.NOT_FOUND)      // 404
        .body(new ResponseMessage(404, reservationNo + "번 예매 내역은 존재하지 않습니다.", null));
```

| 정적 메서드 | 상태 코드 | 바디 |
|------------|----------|------|
| `ResponseEntity.ok()` | 200 | `.body(...)` |
| `ResponseEntity.created(URI)` | 201 + `Location` 헤더 | `.body(...)` 또는 `.build()` |
| `ResponseEntity.noContent()` | 204 | `.build()` (없음) |
| `ResponseEntity.notFound()` | 404 | `.build()` (바디 없음) |
| `ResponseEntity.status(코드)` | 아무 코드 | `.body(...)` 또는 `.build()` |

방법 2·3의 체이닝 방식은 [JavaScript 배열 고차 함수]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-function-arrow-higher-order %})나 Promise `then`처럼 단계가 이어져 읽기 쉬워서 많이 씁니다. 실패 응답은 `ResponseEntity.notFound().build()`로도 만들 수 있지만, 그러면 바디가 비어 이유를 알려 줄 수 없습니다. 수업 코드는 **실패도 '약속한 모양(ResponseMessage)'으로 보내기 위해** `status(...).body(...)`를 썼습니다.

**헤더는 직접 지정해야 할까?**

> 헤더를 직접 조정하는 경우는 별로 없다. 다만, JSON 타입이 아닌 데이터를 응답할 때는 직접 조정할 필요가 있기 때문에 현재는 직접 명시하고 있다. ex) 이미지 응답, JSON 외 다른 데이터 응답 — 수업 주석

`@RestController`가 객체를 반환하면 Spring이 Jackson으로 JSON을 만들고 `Content-Type: application/json`을 알아서 붙입니다. 실습에서 `Content-Type`을 직접 쓴 것은 헤더가 무엇인지 보여 주기 위해서이고, 실무에서 헤더를 직접 다루는 것은 이미지·파일 다운로드나 `Location`, 캐시 헤더 같은 경우입니다. [Servlet 응답 글]({{ site.baseurl }}{% post_url 2026-10-22-servlet-response-printwriter-content-type %})에서 `response.setContentType("text/html; charset=UTF-8")`을 직접 쓰던 것을 Spring이 대신해 주는 것입니다.

### 4. 상세 조회: Optional로 404 처리

```java
@GetMapping("/reservations/{reservationNo}")
public ResponseEntity<ResponseMessage> findReservationByNo(@PathVariable int reservationNo) {

    Optional<ReservationDTO> foundReservation = findReservation(reservationNo);

    if (foundReservation.isEmpty()) {
        return ResponseEntity
                .status(HttpStatus.NOT_FOUND)
                .body(new ResponseMessage(404, reservationNo + "번 예매 내역은 존재하지 않습니다.", null));
    }

    Map<String, Object> responseMap = new HashMap<>();
    responseMap.put("reservation", foundReservation.get());

    return ResponseEntity
            .ok()
            .body(new ResponseMessage(200, "조회 성공~~", responseMap));
}

// 예매 번호로 1건 찾기 (없으면 빈 Optional)
private Optional<ReservationDTO> findReservation(int reservationNo) {
    return reservations.stream()
            .filter(reservation -> reservation.getNo() == reservationNo)
            .findFirst();
}
```

[REST 설계 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})의 버그 제보 시나리오를 고친 코드입니다. `.toList().get(0)`은 결과가 없으면 예외(→ 500)를 냈지만, `findFirst()`는 **빈 `Optional`**을 반환합니다. [Spring Data JPA의 `findById`]({{ site.baseurl }}{% post_url 2026-11-04-spring-data-jpa-query-method-native-query %})가 `Optional`로 "없을 수 있음"을 드러냈던 것과 같습니다. 비어 있으면 404, 있으면 200으로 나눠 응답합니다.

### 5. 예매하기: @RequestBody와 201 Created

```java
@PostMapping("/reservations")
public ResponseEntity<?> reserve(@RequestBody ReservationDTO newReservation) {

    if (isSeatTaken(newReservation.getSeat(), 0)) {
        return ResponseEntity
                .status(HttpStatus.CONFLICT)
                .body(new ResponseMessage(409, newReservation.getSeat() + " 좌석은 이미 예매되었습니다.", null));
    }

    // 마지막 예매의 no + 1 (예매가 하나도 없으면 1번)
    int newReservationNo = reservations.isEmpty() ? 1 : reservations.get(reservations.size() - 1).getNo() + 1;

    newReservation.setNo(newReservationNo);
    newReservation.setReservedAt(LocalDateTime.now().withNano(0));

    reservations.add(newReservation);

    return ResponseEntity
            .created(URI.create("/entity/reservations/" + newReservationNo))
            .build();
}
```

**@RequestBody: JSON 요청 바디를 객체로**

```json
// 예시 — 프론트가 보내는 요청 바디
{ "seat": "C-3", "name": "홍길동", "pwd": "1234" }
```

> @RequestBody는 JSON 타입의 데이터를 요청 받을 때 사용한다. 또한 Jackson 라이브러리가 기본적으로 동작하기 때문에 넘어오는 데이터의 key와 담을 DTO의 변수명을 맞춰주는 것이 중요하다. (key가 다르면 에러 없이 null로 들어온다. → 프론트와 'key 이름'을 약속해야 하는 이유) — 수업 주석

| 받는 방법 | 요청 형태 | Content-Type | 쓰던 곳 |
|----------|----------|-------------|--------|
| `@RequestParam` | `?seat=C-3` 또는 폼 | `application/x-www-form-urlencoded` | [HTML 폼]({{ site.baseurl }}{% post_url 2026-10-28-spring-mvc-handler-method-parameters %}) |
| `@ModelAttribute` | 폼 값 여러 개 → 객체 | 폼 | HTML 폼 |
| **`@RequestBody`** | **JSON 바디 → 객체** | `application/json` | `fetch`, 앱 |

Jackson은 JSON의 key를 DTO의 **setter·필드 이름**과 맞춰 값을 넣습니다. 프론트가 `"seatNo"`라고 보냈는데 DTO 필드가 `seat`이면 오류 없이 `seat`이 `null`로 들어옵니다. 그래서 API를 만들기 전에 **key 이름을 약속**해야 하고, 그 약속을 문서로 남기는 것이 [다음 글]({{ site.baseurl }}{% post_url 2026-12-15-springdoc-swagger-api-docs %})의 Swagger입니다. JSON 문자열을 객체로 바꾸는 이 과정은 [React에서 `res.json()`]({{ site.baseurl }}{% post_url 2026-11-30-react-fetch-pokemon %})이 하던 일의 서버 쪽 반대 방향입니다.

**201 Created와 Location**

새 예매 번호는 마지막 번호 + 1로 정하고, 예매 시각은 서버가 기록합니다(`no`, `reservedAt`은 클라이언트가 보내도 덮어씁니다). 응답은 `created(URI)`로 **201과 `Location: /entity/reservations/5` 헤더**를 보내고, 바디는 비웠습니다.

```mermaid
sequenceDiagram
    participant F as 프론트
    participant C as ResponseController
    F->>C: POST /entity/reservations<br/>{"seat":"C-3","name":"홍길동","pwd":"1234"}
    C->>C: @RequestBody → ReservationDTO
    alt 이미 팔린 좌석
        C-->>F: 409 Conflict + ResponseMessage
    else 빈 좌석
        C->>C: no=5, reservedAt=now 부여 후 저장
        C-->>F: 201 Created<br/>Location: /entity/reservations/5
        F->>C: GET /entity/reservations/5 (필요하면)
    end
```

**`ResponseEntity<?>`: 바디 타입이 경우마다 다를 때**

> POST, PUT, DELETE의 경우는 응답 Body에 값을 넣을 수도, 안 넣을 수도 있다. 이럴 때는 `ResponseEntity<?>` 와일드카드를 정의해서 유연하게 대응하는 것이 좋다. — 수업 주석

`reserve`는 실패하면 `ResponseMessage` 바디를, 성공하면 바디 없이(`build()`) 응답합니다. 바디 타입이 한 가지가 아니므로 반환 타입을 `ResponseEntity<?>`로 했습니다. [Java 제네릭 와일드카드]({{ site.baseurl }}{% post_url 2026-10-07-java-generic-bounded-wildcard %})의 `?`입니다.

수업 코드에는 성공 시 만든 예매를 바디에 담아 주는 방식도 주석으로 남아 있었습니다.

```java
// 1번 : 리소스를 반환하는 경우
return ResponseEntity.created(URI.create("/entity/reservations/" + newReservationNo))
        .body(newReservation);

// 2번 : 리소스를 반환하지 않는 경우 (채택)
return ResponseEntity.created(URI.create("/entity/reservations/" + newReservationNo))
        .build();
```

둘 다 올바른 방식입니다. 바디를 주면 프론트가 다시 조회하지 않아도 되고, 주지 않으면 응답이 가볍습니다.

### 6. 좌석 변경: PUT, 404와 409를 함께

```java
@PutMapping("/reservations/{reservationNo}")
public ResponseEntity<?> modifyReservation(@RequestBody ReservationDTO modifyData,
                                           @PathVariable int reservationNo) {

    Optional<ReservationDTO> foundReservation = findReservation(reservationNo);

    if (foundReservation.isEmpty()) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ResponseMessage(404, reservationNo + "번 예매 내역은 존재하지 않습니다.", null));
    }

    // 바꾸려는 좌석을 '다른 예매'가 이미 가지고 있다면 409
    if (isSeatTaken(modifyData.getSeat(), reservationNo)) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new ResponseMessage(409, modifyData.getSeat() + " 좌석은 이미 예매되었습니다.", null));
    }

    // PUT 은 자원 '전체'를 보낸 값으로 바꾼다.
    ReservationDTO reservation = foundReservation.get();
    reservation.setSeat(modifyData.getSeat());
    reservation.setName(modifyData.getName());
    reservation.setPwd(modifyData.getPwd());

    Map<String, Object> responseMap = new HashMap<>();
    responseMap.put("reservation", reservation);

    return ResponseEntity.ok()
            .body(new ResponseMessage(200, "좌석 변경 성공!", responseMap));
}

// 그 좌석을 '다른 예매'가 이미 가지고 있는지 (exceptNo : 좌석 변경 시 자기 자신은 제외)
private boolean isSeatTaken(String seat, int exceptNo) {
    return seat != null && reservations.stream()
            .anyMatch(reservation -> reservation.getNo() != exceptNo && seat.equals(reservation.getSeat()));
}
```

`@PathVariable`(어떤 예매)과 `@RequestBody`(무엇으로 바꿀지)를 함께 받습니다. 검사 순서는 **대상이 있는지(404) → 바꿀 좌석이 비었는지(409)**입니다.

`isSeatTaken`의 `exceptNo`가 눈여겨볼 부분입니다. A-1을 예매한 1번 손님이 이름만 바꾸려고 좌석은 그대로 A-1로 보내면, 자기 자신을 빼고 검사하지 않을 경우 "A-1은 이미 예매됨"으로 409가 납니다. 그래서 **자기 자신은 제외**합니다. 새 예매에서는 `0`(존재하지 않는 번호)을 넘겨 아무도 제외하지 않습니다. [미니 프로젝트의 메뉴 이름 중복 검사]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})에서 "수정 시 자기 자신은 제외"한 `existsByMenuNameAndMenuCodeNot`과 같은 규칙입니다. `seat.equals(...)`로 `seat`을 앞에 두고 `seat != null`을 먼저 확인해 `NullPointerException`도 막았습니다.

PUT은 [전체 교체]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})이므로 seat·name·pwd를 모두 보낸 값으로 덮어씁니다. 프론트가 name을 빼고 보내면 name이 `null`이 됩니다. 수정 결과를 바디에 담아 200으로 응답하므로 프론트는 다시 조회하지 않고 화면을 갱신할 수 있습니다.

### 7. 예매 취소: DELETE와 204

```java
@DeleteMapping("/reservations/{reservationNo}")
public ResponseEntity<?> removeReservation(@PathVariable int reservationNo) {

    boolean removed = reservations.removeIf(reservation -> reservation.getNo() == reservationNo);

    if (!removed) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ResponseMessage(404, reservationNo + "번 예매 내역은 존재하지 않습니다.", null));
    }

    // 204 No Content : "성공했고, 더 돌려줄 내용은 없다"
    return ResponseEntity.noContent().build();
}
```

`removeIf`는 조건에 맞는 요소를 지우고 **하나라도 지웠으면 `true`**를 반환하므로, 찾기와 지우기를 한 번에 하면서 404 여부도 알 수 있습니다. 성공하면 돌려줄 내용이 없으므로 204입니다. 주석의 표현처럼 "취소된 좌석은 다시 빈 좌석이 됩니다(취소표 줍기가 가능해지는 순간)".

### 8. 다섯 API 응답 정리

| API | 성공 | 실패 | 성공 바디 |
|-----|------|------|----------|
| `GET /reservations` | `new ResponseEntity<>(body, headers, OK)` | — | `data.reservations` |
| `GET /reservations/{no}` | `ok().body(...)` | `status(NOT_FOUND)` | `data.reservation` |
| `POST /reservations` | `created(uri).build()` | `status(CONFLICT)` | 없음 (`Location` 헤더) |
| `PUT /reservations/{no}` | `ok().body(...)` | `NOT_FOUND`, `CONFLICT` | `data.reservation` |
| `DELETE /reservations/{no}` | `noContent().build()` | `status(NOT_FOUND)` | 없음 |

### 9. 실습 코드에서 더 챙길 점

수업 코드는 API 모양에 집중한 예제입니다. 실제 서비스라면 아래도 고려해야 합니다. 코드와 공식 문서를 근거로 정리했고, 직접 재현하지는 않았습니다.

| 지점 | 현재 | 실무 |
|------|------|------|
| 비밀번호 노출 | 목록·상세 응답에 `pwd`가 그대로 담김 | 응답용 DTO를 따로 두거나 `@JsonProperty(access = WRITE_ONLY)`로 응답에서 제외, 저장은 해시 |
| 동시성 | 싱글톤 컨트롤러의 `ArrayList`를 여러 요청이 동시에 수정 | DB와 트랜잭션·유니크 제약으로 처리 ([REST 설계 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %}) 참고) |
| 입력 검증 | `seat`이 `null`이어도 예매됨 | `@Valid` + `@NotBlank`로 400 응답 ([검증 글]({{ site.baseurl }}{% post_url 2026-11-04-spring-mvc-method-validation-responsebody-exception %})) |
| 실패 응답 중복 | 404·409 응답 코드가 메서드마다 반복 | 예외를 던지고 `@RestControllerAdvice`에서 한곳에 처리 |
| 디버그 출력 | `System.out.println` | 로거(`@Slf4j`) 사용 |

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- `@RestController`는 모든 메서드의 반환값을 JSON 바디로 보냅니다. DB가 없어도 리스트로 API의 모양을 먼저 확정할 수 있습니다.
- 공통 응답 템플릿(`httpStatusCode`, `message`, `data`)으로 성공·실패 응답을 같은 모양으로 맞추면 프론트가 응답을 일관되게 처리합니다.
- `ResponseEntity`로 상태 코드·헤더·바디를 정합니다. 생성자, 체이닝(`ok()`, `created()`, `noContent()`), `status()` 방식이 있고 체이닝을 가장 많이 씁니다.
- `@RequestBody`는 JSON 바디를 DTO로 바꾸며, key와 필드 이름이 다르면 오류 없이 `null`이 되므로 key 이름을 약속해야 합니다.
- 생성은 201 + `Location`, 삭제는 204, 바디 타입이 경우마다 다르면 `ResponseEntity<?>`를 씁니다. 수정 시 중복 검사는 자기 자신을 제외합니다.

## 더 학습하면 좋은 개념

- **`@RestControllerAdvice`와 ProblemDetail(RFC 9457)** — 실패 응답을 한곳에서 표준 형식으로 만드는 방법입니다.
- **요청 DTO와 응답 DTO 분리** — 비밀번호처럼 받기만 하고 돌려주면 안 되는 값을 다루는 설계입니다.
- **Jackson 설정(`@JsonProperty`, 날짜 형식)** — JSON key 이름과 `LocalDateTime` 출력 형식을 바꾸는 방법입니다.
- **`ServletUriComponentsBuilder`** — `Location` 헤더의 URI를 현재 요청 주소 기준으로 만드는 방법입니다.
- **MockMvc로 API 테스트** — 상태 코드와 JSON 응답을 코드로 검증하는 방법입니다.

## 참고 자료

- [Spring Framework Reference - ResponseEntity](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-methods/responseentity.html)
- [Spring Framework Reference - @RequestBody](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-methods/requestbody.html)
- [Spring Framework Reference - @ResponseBody](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-methods/responsebody.html)
- [Spring Framework API - ResponseEntity](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/http/ResponseEntity.html)
- [Spring Boot Reference - JSON (Jackson)](https://docs.spring.io/spring-boot/reference/features/json.html)
- [MDN - Location header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Location)
- [MDN - 201 Created](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/201)
- [MDN - 204 No Content](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/204)
