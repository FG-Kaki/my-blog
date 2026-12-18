---
layout: post
title: "결제 시스템을 3초 기다리지 않는다 - @Async + CompletableFuture로 외부 결제 호출하고 202 Accepted로 먼저 응답하기"
date: 2026-12-18 09:20:00 +0900
categories: [Spring]
tags: [spring, async, completablefuture, rest-api, payment]
mermaid: true
---

## 들어가며 (Situation)

[@Async 기본 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-basic-thread-pool %})에서 알림처럼 오래 걸리는 작업을 다른 스레드에 맡겼습니다. 이번 section02는 실제 업무 흐름에 적용합니다. 이벤트 스토밍 보드의 **외부 시스템 "결제 시스템"**(PG사)을 호출하는 결제 흐름입니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2를 사용했고, 결제 시스템은 응답에 3초가 걸리는 가짜 구현입니다. 설명은 Spring 공식 문서와 HTTP 표준을 기준으로 했습니다. DB 접속 정보는 생략했습니다.

## 문제 상황 (Task)

보드에는 이런 **Hot Spot**(논의가 필요한 지점)이 붙어 있었습니다.

> "결제 시스템 응답이 늦거나 실패하면 수강은 어떻게 되나요?" — 수업 주석

외부 결제 시스템은 우리 서버가 통제할 수 없습니다. 응답에 3초가 걸리면,

- 동기로 호출하면 수강생은 결제 버튼을 누르고 **3초 동안** 기다립니다. 그동안 요청 스레드도 묶입니다.
- 결제 시스템이 더 느려지거나 장애가 나면 우리 서버의 요청 스레드가 줄줄이 묶여 다른 기능까지 느려집니다.
- 그렇다고 응답부터 하면, 결제 결과는 어떻게 알려 줄까요?

## 해결 과정 (Action)

### 1. 결제를 두 단계로 나누기: 시작됨 → 완료됨/실패됨

```java
@Entity
@Table(name = "tbl_course_payment")
public class Payment {

    public enum Status { REQUESTED, COMPLETED, FAILED, REFUNDED }

    ...

    /* 결제하기 -> 결제 시작됨 */
    public Payment(Long enrollmentId, int amount) {
        this.enrollmentId = enrollmentId;
        this.amount = amount;
        this.status = Status.REQUESTED;
        this.requestedAt = LocalDateTime.now();
    }

    /* 결제 시스템 응답 -> 결제 완료됨 / 결제 실패됨 */
    public void finish(boolean approved) {
        this.status = approved ? Status.COMPLETED : Status.FAILED;
    }
}
```

[이벤트 시리즈]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-coupling-problem %})의 결제는 저장하는 순간 바로 `COMPLETED`였습니다. 이번에는 결제를 두 단계로 나눴습니다.

```mermaid
stateDiagram-v2
    state "결제 시작됨 (REQUESTED)" as Requested
    state "결제 완료됨 (COMPLETED)" as Completed
    state "결제 실패됨 (FAILED)" as Failed
    [*] --> Requested: 결제하기 (우리 DB 에 INSERT)
    Requested --> Completed: 결제 시스템 승인
    Requested --> Failed: 결제 시스템 거절
```

**우리 서비스가 확실히 아는 것**(결제 요청이 들어왔다)과 **외부 시스템이 알려 줘야 아는 것**(승인됐는지)을 상태로 구분한 것입니다. [JPA 미니 프로젝트]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})처럼 상태 변경은 엔티티의 이름 있는 메서드(`finish`)로만 합니다.

```java
@Service
@RequiredArgsConstructor
public class PaymentService {

    /* 결제하기 -> 결제 시작됨 (결제 INSERT, REQUESTED) */
    @Transactional
    public Payment start(Long enrollmentId, int amount) {
        Payment payment = paymentRepository.save(new Payment(enrollmentId, amount));
        log.info("[결제] 결제 시작됨 - paymentId={}", payment.getPaymentId());
        return payment;
    }

    /* 결제 시스템 응답 -> 결제 완료됨 / 결제 실패됨 (결제 UPDATE) */
    @Transactional
    public void finish(Long paymentId, boolean approved) {
        Payment payment = paymentRepository.findById(paymentId).orElseThrow();
        payment.finish(approved);
        log.info("[결제] {} - paymentId={}", approved ? "결제 완료됨" : "결제 실패됨", paymentId);
    }
}
```

`start()`와 `finish()`는 **각자 별도의 트랜잭션**입니다. 결제 시작과 결제 완료 사이에 3초(외부 호출)가 끼어 있으므로, 그 3초 동안 트랜잭션과 DB 커넥션을 붙잡고 있지 않도록 나눴습니다.

### 2. 가짜 결제 시스템: @Async + CompletableFuture

```java
/* 보드의 외부 시스템 "결제 시스템" (가짜) - 응답에 3초가 걸린다.
 * PUT /payment-gateway/fail-mode?enabled=true 로 결제 거절을 흉내 낸다. */
@RestController
public class PaymentGateway {

    private boolean failMode;

    @PutMapping("/payment-gateway/fail-mode")
    public String failMode(@RequestParam boolean enabled) { ... }

    @Async
    public CompletableFuture<Boolean> approve(Long paymentId, int amount) {
        log.info("[결제 시스템] 승인 요청 - paymentId={}, amount={} (3초 소요)", paymentId, amount);
        Thread.sleep(3000);       // (InterruptedException 처리 생략)
        log.info("[결제 시스템] 승인 응답 - paymentId={}, 승인={}", paymentId, !failMode);
        return CompletableFuture.completedFuture(!failMode);
    }
}
```

> 호출하면 바로 CompletableFuture를 돌려받고, 3초 뒤에 결과(승인 여부)가 채워진다. — 수업 주석

실제로는 PG사의 HTTP API를 호출하는 자리입니다. [앞 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-basic-thread-pool %})에서 본 대로 `@Async` 메서드가 `CompletableFuture<Boolean>`을 반환하므로, 호출한 쪽은 즉시 "승인 여부가 나중에 채워질 상자"를 받습니다.

### 3. 먼저 응답하고, 결과는 도착하면 반영

```java
@RestController
@RequestMapping("/payments")
@RequiredArgsConstructor
public class PaymentController {

    private final PaymentService paymentService;
    private final PaymentGateway paymentGateway;

    @PostMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Payment pay(@RequestParam Long enrollmentId, @RequestParam int amount) {
        // 1. 결제 시작됨 (커밋까지 끝남)
        Payment payment = paymentService.start(enrollmentId, amount);

        // 2. 결제 시스템 호출 (다른 스레드), 3. 응답이 오면 결과 반영
        paymentGateway.approve(payment.getPaymentId(), payment.getAmount())
                .thenAccept(approved -> paymentService.finish(payment.getPaymentId(), approved));

        // 4. 기다리지 않고 바로 응답
        return payment;
    }

    @GetMapping("/{paymentId}")
    public Payment payment(@PathVariable Long paymentId) {
        return paymentService.findPayment(paymentId);
    }
}
```

**thenAccept: 결과가 도착하면 실행할 일 예약**

`approve()`가 돌려준 `CompletableFuture`에 `thenAccept(콜백)`을 붙이면, 3초 뒤 승인 여부가 채워지는 순간 콜백이 실행됩니다. [앞 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-basic-thread-pool %})의 `join()`은 결과를 **기다렸지만**, `thenAccept()`는 "결과가 오면 이걸 해 줘"라고 **예약만** 하고 바로 다음 줄로 넘어갑니다. [JavaScript Promise의 `.then()`]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})과 같은 개념입니다.

| 메서드 | 동작 | 요청 스레드 |
|--------|------|-----------|
| `join()` | 결과가 나올 때까지 **기다림** | 멈춤 |
| `thenAccept(fn)` | 결과가 나오면 `fn` 실행하도록 **예약** | 바로 다음 줄로 |

```mermaid
sequenceDiagram
    participant U as 수강생
    participant C as PaymentController (요청 스레드)
    participant S as PaymentService
    participant G as PaymentGateway (async 스레드)
    U->>C: POST /payments
    C->>S: start() → INSERT REQUESTED, 커밋
    C->>G: approve() — 맡기고 즉시 CompletableFuture 받음
    C->>C: thenAccept(finish) 예약
    C-->>U: 202 Accepted {status: REQUESTED}
    Note over U: 3초 기다리지 않음
    G->>G: 3초 후 승인 응답
    G->>S: (async 스레드) finish() → UPDATE COMPLETED
    U->>C: GET /payments/{id} (polling)
    C-->>U: {status: COMPLETED}
```

콘솔에서는 결제 시작은 요청 스레드(`nio-8080-exec-N`)에서, 결제 시스템 호출과 결과 반영(`finish`)은 비동기 스레드(`async-N`)에서 찍힙니다. `thenAccept`의 콜백은 결과를 채운 쪽 스레드에서 이어서 실행되기 때문입니다.

### 4. 202 Accepted와 polling

`@ResponseStatus(HttpStatus.ACCEPTED)`로 응답 코드를 **202 Accepted**로 정했습니다. [REST 상태 코드 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})에서 정리한 200·201과 의미가 다릅니다.

| 코드 | 의미 | 이 상황에 맞나 |
|------|------|-------------|
| 200 OK | 처리했다, 결과는 이것 | ✗ 결제가 아직 끝나지 않았다 |
| 201 Created | 새 자원을 만들었다 | △ 결제 레코드는 만들었지만 결제는 진행 중 |
| **202 Accepted** | **요청을 받았고, 처리는 아직 끝나지 않았다** | ○ |

202는 "요청을 접수했지만 처리가 끝났다는 뜻은 아니다"라는 의미라서, 결과가 나중에 정해지는 비동기 처리에 맞는 코드입니다. 응답 바디에는 `status: REQUESTED`인 결제가 담겨 갑니다.

결과는 어떻게 알까요? 프론트가 `GET /payments/{paymentId}`로 **주기적으로 조회(polling)**합니다.

```http
POST /payments?enrollmentId=1&amount=100000     → 202, { "paymentId": 7, "status": "REQUESTED", ... }
(3초 뒤)
GET  /payments/7                                → { "status": "COMPLETED", ... }
```

```javascript
// 예시 코드 — 프론트에서 polling 하기
const res = await fetch('/payments?enrollmentId=1&amount=100000', { method: 'POST' });
const { paymentId } = await res.json();

const timer = setInterval(async () => {
    const payment = await (await fetch(`/payments/${paymentId}`)).json();
    if (payment.status !== 'REQUESTED') {
        clearInterval(timer);
        showResult(payment.status);     // COMPLETED → 수강 화면, FAILED → 결제 실패 안내
    }
}, 1000);
```

[JavaScript 타이머 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-async-timer-event-loop %})의 `setInterval`·`clearInterval`이 쓰이는 실제 예입니다. 결제 시스템 거절 모드(`PUT /payment-gateway/fail-mode?enabled=true`)를 켜고 같은 흐름을 실행하면 3초 뒤 조회 결과가 `FAILED`가 됩니다.

### 5. 왜 이벤트가 아니라 직접 호출일까

[이벤트 시리즈]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-listener-publish %})에서는 결제 → 수강·알림을 이벤트로 연결했습니다. 이번에는 결제 시작 → 결제 시스템 호출을 이벤트 없이 직접 호출했습니다.

> 결제 시작됨 → 결제 시스템 호출은 결제 컨텍스트 안의 일이므로 이벤트를 쓰지 않는다. — 수업 주석

| 연결 | 같은 컨텍스트? | 방식 |
|------|-------------|------|
| 결제 → 수강 승인, 알림 | 다른 바운디드 컨텍스트 | **이벤트** (서로 몰라야 함) |
| 결제 시작 → 결제 시스템 호출 → 결제 완료 | **결제 컨텍스트 안** | 직접 호출 (+ 비동기) |

이벤트는 **결합을 끊기 위한** 도구이고, `@Async`는 **기다리지 않기 위한** 도구입니다. 둘은 다른 문제를 풉니다. 결제 컨텍스트 안의 흐름은 서로 알아도 되므로 직접 호출하되, 오래 걸리니 비동기로 호출했습니다.

### 6. 커밋한 뒤에 다른 스레드에 맡기는 이유

> start()의 트랜잭션이 커밋된 뒤에 결제 시스템을 호출한다. (커밋 전에 다른 스레드가 결제를 조회하면 아직 저장되지 않은 결제라 찾을 수 없다.) — 수업 주석

`start()`는 `@Transactional` 메서드라서 **리턴하는 순간 커밋**됩니다. 컨트롤러는 커밋이 끝난 뒤에 `approve()`를 호출하므로, 3초 뒤 비동기 스레드의 `finish()`가 `findById`로 결제를 찾을 때 이미 DB에 저장되어 있습니다.

만약 결제 저장과 비동기 호출이 **같은 트랜잭션 안**에 있었다면 어떨까요? 비동기 스레드는 요청 스레드의 트랜잭션을 공유하지 않습니다(트랜잭션은 스레드에 묶임). 다른 스레드에서는 아직 커밋되지 않은 결제가 보이지 않으므로 `orElseThrow()`에서 예외가 날 수 있습니다. 그래서 **"우리 DB 커밋 → 외부 호출"** 순서를 지킵니다.

### 7. 생각해 볼 것: 기다리는 중에 서버가 꺼지면?

> 메모리에서 기다리던 작업은 사라지고 결제는 REQUESTED로 남는다. 일정 시간 이상 REQUESTED로 남은 결제를 스케줄러가 결제 시스템에 다시 확인해서 보완한다. → section03 — 수업 주석

`thenAccept`로 예약한 콜백은 **서버 메모리**에만 있습니다. 결제 시스템 응답을 기다리는 3초 사이에 서버가 재시작되면 콜백이 사라지고, 결제는 영원히 `REQUESTED`로 남습니다. 결제 시스템이 일시적으로 응답하지 않는 경우도 마찬가지입니다. 이 문제를 **재시도**와 **스케줄러**로 보완하는 것이 [다음 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-retryable-scheduled-idempotency %})입니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 외부 시스템이 결과를 알려 줘야 하는 결제는 "시작됨(REQUESTED) → 완료됨/실패됨" 두 단계로 나누고, 각 단계를 별도 트랜잭션으로 처리합니다.
- `@Async` 메서드가 `CompletableFuture`를 반환하면, 호출한 쪽은 `thenAccept()`로 "결과가 오면 할 일"을 예약하고 기다리지 않습니다(`join()`과의 차이).
- 처리가 끝나지 않은 채 응답할 때는 202 Accepted를 쓰고, 결과는 조회 API를 polling 해서 확인합니다.
- 컨텍스트 사이의 결합은 이벤트로, 오래 걸리는 작업의 대기는 `@Async`로 풉니다. 결제 컨텍스트 안의 흐름은 직접 호출합니다.
- 다른 스레드는 커밋 전 데이터를 볼 수 없으므로 "커밋 → 외부 호출" 순서를 지킵니다. 메모리의 콜백은 서버가 꺼지면 사라지므로 보완 장치가 필요합니다.

## 더 학습하면 좋은 개념

- **Webhook(콜백 URL)** — polling 대신, 결제가 끝나면 PG사가 우리 서버의 URL을 호출해 결과를 알려 주는 방식입니다. 실제 PG 연동에서 많이 씁니다.
- **SSE / WebSocket** — 서버가 결과를 프론트로 밀어 주는(push) 방식으로, polling을 대체합니다.
- **`RestClient` / `WebClient`** — 실제 외부 HTTP API를 호출하는 Spring의 클라이언트와 타임아웃 설정입니다.
- **서킷 브레이커** — 외부 시스템 장애가 계속될 때 호출 자체를 잠시 막아 우리 서버를 보호하는 패턴입니다.
- **`thenApply`, `thenCompose`, `exceptionally`** — `CompletableFuture`로 결과 변환, 다음 비동기 작업 연결, 실패 처리를 잇는 방법입니다.

## 참고 자료

- [Spring Framework Reference - Annotation Support for Asynchronous Execution](https://docs.spring.io/spring-framework/reference/integration/scheduling.html#scheduling-annotation-support-async)
- [Oracle - CompletableFuture (Java SE 21)](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CompletableFuture.html)
- [RFC 9110 - 202 Accepted](https://www.rfc-editor.org/rfc/rfc9110.html#name-202-accepted)
- [MDN - 202 Accepted](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/202)
- [Spring Framework API - @ResponseStatus](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/web/bind/annotation/ResponseStatus.html)
