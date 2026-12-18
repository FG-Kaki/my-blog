---
layout: post
title: "응답 시간 초과는 실패가 아니라 '모름'이다 - Spring 7 @Retryable 재시도와 멱등성, @Scheduled로 남은 결제 마무리하기"
date: 2026-12-18 09:30:00 +0900
categories: [Spring]
tags: [spring, retryable, scheduled, idempotency, resilience]
mermaid: true
---

## 들어가며 (Situation)

[결제 비동기 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-payment-202-accepted %})에서 결제 시스템을 `@Async`로 호출하고 202로 먼저 응답했습니다. 마지막에 두 가지 숙제가 남았습니다. 결제 시스템이 **일시적으로 응답하지 않으면?** 그리고 결과를 기다리는 중에 **서버가 꺼지면?** 이번 section03은 이 둘을 **바로 재시도(`@Retryable`)**와 **나중에 재시도(`@Scheduled`)**로 보완합니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2(Spring Framework 7)를 사용했고, `@Retryable`은 Spring Framework 7에 새로 들어온 기능입니다. 설명은 Spring 공식 문서를 기준으로 했고, 실행 결과는 수업 실습 시나리오(`http/section03-retry.http`)의 주석을 바탕으로 정리했습니다.

## 문제 상황 (Task)

이번 가짜 결제 시스템은 응답에 1초가 걸리고, 두 가지 실패를 흉내 낼 수 있습니다.

| 설정 | 흉내 내는 상황 |
|------|--------------|
| `PUT /payment-gateway/timeout?count=2` | 다음 2번의 호출은 **응답 시간 초과** (네트워크 지연, 일시적 장애) |
| `PUT /payment-gateway/reject?enabled=true` | **결제 거절** (카드 한도 초과 같은 업무상 거절) |

- 응답 시간 초과가 나면 결제를 실패로 처리해야 할까요?
- 다시 시도한다면, 몇 번을 어떤 간격으로 해야 할까요?
- 다시 시도했는데 결제가 **두 번** 되면?
- 재시도로도 안 되거나 서버가 꺼져 `REQUESTED`로 남은 결제는?

## 해결 과정 (Action)

### 1. 재시도할 실패와 재시도하지 않을 실패

> 응답 시간 초과, 연결 끊김 같은 "일시적 장애" : 잠시 뒤에 다시 하면 성공할 수 있다. → 재시도 O
> 결제 거절(한도 초과) 같은 "업무상 거절" : 몇 번을 다시 해도 결과가 같다. → 재시도 X — 수업 주석

| 실패 종류 | 예 | 다시 하면 | 재시도 |
|----------|-----|---------|:-----:|
| 일시적 장애 | 응답 시간 초과, 연결 끊김, 503 | 성공할 수 있음 | O |
| 업무상 거절 | 한도 초과, 잔액 부족, 잘못된 카드 | 결과가 같음 | X |

[REST 상태 코드 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})에서 "실패의 이유마다 다른 코드"를 쓴 것과 같은 발상입니다. 실패라고 해서 다 같은 실패가 아닙니다. 업무상 거절을 재시도하면 결제 시스템에 쓸모없는 부하만 줍니다.

### 2. 응답 시간 초과는 "실패"가 아니라 "모름"이다

수업 주석에서 가장 중요한 문장입니다.

> 응답 시간 초과는 "실패"가 아니라 "결과를 모름"이다. 결제 시스템은 이미 승인했을 수도 있다. — 수업 주석

```mermaid
sequenceDiagram
    participant S as 우리 서버
    participant G as 결제 시스템
    S->>G: 승인 요청 (paymentId=7)
    G->>G: 승인 처리 완료 (카드 결제됨)
    G--xS: 응답이 오는 중에 시간 초과
    Note over S: 우리는 "실패"로 보이지만<br/>결제 시스템에서는 이미 승인됨
```

요청이 결제 시스템에 **도착해서 처리됐는데 응답만 못 받은** 경우가 있습니다. 이걸 실패(`FAILED`)로 처리하면 고객 카드에서는 돈이 나갔는데 수강은 안 되는 상황이 됩니다. 그렇다고 단순히 다시 요청하면 **두 번 결제**될 수 있습니다.

### 3. 멱등성: 같은 요청을 여러 번 보내도 결과는 한 번

> 같은 요청을 여러 번 보내도 결과가 한 번 보낸 것과 같아야 한다. paymentId를 멱등 키로 보내고, 결제 시스템은 이미 처리한 paymentId면 다시 결제하지 않고 처음 결과를 돌려준다. (실제 PG사도 이렇게 한다.) — 수업 주석

```java
/* 결제 시스템에 남은 처리 결과 (paymentId -> 승인 여부) */
private final Map<Long, Boolean> results = new ConcurrentHashMap<>();

public CompletableFuture<Boolean> approve(Long paymentId, int amount) {
    log.info("[결제 시스템] 승인 요청 - paymentId={}", paymentId);
    sleep(1000);

    // 같은 paymentId 는 한 번만 처리한다. (두 번째 요청부터는 처음 결과를 그대로 돌려준다.)
    boolean approved = results.computeIfAbsent(paymentId, id -> {
        log.info("[결제 시스템] 결제 처리 (paymentId 당 한 번만 실행된다.) - paymentId={}, 승인={}", id, !rejectMode);
        return !rejectMode;
    });

    if (timeoutCount.getAndUpdate(n -> Math.max(0, n - 1)) > 0) {
        log.warn("[결제 시스템] 응답 시간 초과 - paymentId={}", paymentId);
        throw new GatewayTimeoutException(paymentId);
    }
    return CompletableFuture.completedFuture(approved);
}
```

`computeIfAbsent`는 키(`paymentId`)가 없을 때만 함수를 실행해 값을 넣고, 이미 있으면 **기존 값을 그대로** 돌려줍니다. 그래서 "결제 처리" 로그는 같은 `paymentId`에 대해 **한 번만** 찍히고, 재시도한 요청들은 처음 결과를 돌려받습니다. 결제는 한 번만 일어납니다. [REST 설계 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})에서 "멱등이면 재전송해도 안전하다"고 정리했던 성질을, 원래 멱등이 아닌 결제 요청에 **멱등 키**를 붙여 만든 것입니다.

| 구분 | 멱등 키 없이 재시도 | 멱등 키(paymentId)로 재시도 |
|------|------------------|--------------------------|
| 첫 요청이 처리됐는데 응답 유실 | 재시도 → **두 번 결제** | 재시도 → 처음 결과 반환, 결제 1번 |

우리 쪽 엔티티도 멱등하게 만들었습니다.

```java
/* 재시도와 스케줄러가 같은 결제를 두 번 반영해도 결과가 바뀌지 않도록 REQUESTED 일 때만 바꾼다. (멱등) */
public void finish(boolean approved) {
    if (status != Status.REQUESTED) {
        return;
    }
    this.status = approved ? Status.COMPLETED : Status.FAILED;
}
```

재시도 콜백과 아래의 스케줄러가 **같은 결제를 두 번** 마무리하려 해도, 이미 `COMPLETED`나 `FAILED`가 된 결제는 바뀌지 않습니다.

### 4. 바로 재시도: @Retryable

```java
@Async
@Retryable(includes = GatewayTimeoutException.class, maxRetries = 3, delay = 500, multiplier = 2)
public CompletableFuture<Boolean> approve(Long paymentId, int amount) { ... }
```

```java
@EnableAsync
@EnableScheduling        // @Scheduled
@EnableResilientMethods  // @Retryable
@SpringBootApplication
public class Section03Application { ... }
```

Spring Framework 7부터 코어에 재시도 같은 **복원력(resilience) 기능**이 들어왔습니다. `@EnableResilientMethods`로 켜고, 메서드에 `@Retryable`을 붙이면 예외가 날 때 메서드를 다시 호출합니다.

| 속성 | 이 실습의 값 | 의미 |
|------|-----------|------|
| `includes` | `GatewayTimeoutException.class` | **이 예외일 때만** 재시도. 다른 예외는 바로 실패 |
| `maxRetries` | `3` | 최대 재시도 횟수. **첫 호출은 세지 않음** → 최대 4번 호출 |
| `delay` | `500` | 첫 재시도까지 0.5초 대기 |
| `multiplier` | `2` | 재시도마다 간격을 2배로 (0.5초 → 1초 → 2초) |

공식 문서도 "총 시도 횟수 = 처음 1번 + `maxRetries`번"이라고 설명합니다.

**지수 백오프: 간격을 점점 늘리는 이유**

> 재시도 간격을 0.5초 → 1초 → 2초로 늘린다. (지수 백오프) 장애가 난 시스템에 요청을 쏟아부어 더 힘들게 만들지 않기 위해서이다. — 수업 주석

결제 시스템이 과부하로 느려진 상황에서 수천 건이 0.1초마다 재시도하면 장애가 더 심해집니다. 간격을 늘리면 상대가 회복할 시간을 줍니다. 수업 주석은 **jitter**(간격을 조금씩 무작위로 흩뜨리기)도 언급합니다. 여러 요청이 같은 순간에 일제히 재시도하는 것을 막기 위해서입니다.

**시나리오 1: 2번 시간 초과 → 3번째에 성공**

```http
PUT  /payment-gateway/timeout?count=2
POST /payments?enrollmentId=1&amount=100000    → 202 (재시도를 기다리지 않는다)
(6초 뒤)
GET  /payments/{paymentId}                     → COMPLETED
```

```mermaid
sequenceDiagram
    participant A as async-1 스레드
    participant G as approve()
    A->>G: 1번째 호출 (1초) → 결제 처리 1회, 시간 초과
    Note over A: 0.5초 대기
    A->>G: 2번째 호출 (1초) → 이미 처리됨, 시간 초과
    Note over A: 1초 대기
    A->>G: 3번째 호출 (1초) → 이미 처리됨, 성공 (approved=true)
    G-->>A: CompletableFuture(true)
    A->>A: thenAccept → finish() → COMPLETED
```

수업 시나리오의 설명대로 콘솔에는 `async-1` 스레드 **하나에서** 승인 요청이 3번 찍히고 간격은 0.5초 → 1초로 늘어나며, "결제 처리"는 **한 번만** 찍힙니다(멱등성).

> @Async와 함께 쓰면 재시도도 비동기 스레드 안에서 일어난다. 사용자는 이미 202 응답을 받았다. 대신 재시도하는 동안 async 스레드 하나를 계속 붙잡고 있다. — 수업 주석

재시도 대기 시간 동안 스레드가 쉬고 있지만 반납되지는 않습니다. [스레드 풀 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-basic-thread-pool %})의 core 2개 설정이라면, 재시도 중인 결제 두 건만으로 비동기 스레드가 모두 묶입니다. 재시도 횟수와 간격은 스레드 풀 크기와 함께 정해야 합니다.

**시나리오 3: 결제 거절은 재시도하지 않는다**

```http
PUT  /payment-gateway/timeout?count=0
PUT  /payment-gateway/reject?enabled=true
POST /payments?enrollmentId=3&amount=100000
(2초 뒤)
GET  /payments/{paymentId}                     → FAILED   (승인 요청이 한 번만 찍힘)
```

거절은 예외가 아니라 정상 응답(`false`)이므로 `@Retryable`이 동작하지 않습니다. 설령 다른 예외를 던지더라도 `includes`에 없으면 재시도하지 않습니다.

### 5. 재시도를 다 써도 안 되면: 실패로 단정하지 않는다

```java
@PostMapping
@ResponseStatus(HttpStatus.ACCEPTED)
public Payment pay(@RequestParam Long enrollmentId, @RequestParam int amount) {
    Payment payment = paymentService.start(enrollmentId, amount);
    Long paymentId = payment.getPaymentId();

    paymentGateway.approve(paymentId, payment.getAmount())          // 재시도는 이 안에서 일어난다.
            .thenAccept(approved -> paymentService.finish(paymentId, approved))
            .exceptionally(e -> {
                // 재시도를 다 써도 응답이 없다 = 결과를 모른다. 실패로 단정하지 않고 REQUESTED 로 남긴다.
                log.warn("[결제] 재시도 모두 실패 ({}) -> REQUESTED 로 두고 스케줄러가 다시 확인한다.",
                        e.getCause().getMessage());
                return null;
            });

    return payment;
}
```

재시도 4번이 모두 시간 초과면 `CompletableFuture`가 **예외로 완료**되고, `thenAccept`는 건너뛰고 `exceptionally`가 실행됩니다. [Promise의 `.catch()`]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})와 같은 역할입니다. 여기서 핵심은 **`FAILED`로 바꾸지 않는다**는 것입니다. 응답을 못 받았을 뿐 결과는 "모름"이므로, `REQUESTED`로 남겨 두고 나중에 확인합니다. [앞 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-basic-thread-pool %})에서 "`void` 비동기 메서드의 예외는 사라진다"고 했는데, `CompletableFuture`를 반환했기 때문에 이렇게 예외를 받아 처리할 수 있습니다.

### 6. 나중에 재시도: @Scheduled로 남은 결제 마무리

```java
/* [ 나중에 재시도 ] 결제 재확인 스케줄러
 * - @Retryable 은 "지금" 몇 초 안에 다시 해 보는 것이다. 재시도를 다 써도 안 되면, 또는 서버가 꺼지면
 *   결제는 REQUESTED 로 남는다. 이런 결제를 주기적으로 찾아 결제 시스템에 결과를 "조회" 해서 마무리한다.
 * - 15초 = 재시도에 걸리는 최대 시간보다 넉넉하게 잡는다. (재시도 중인 결제를 건드리지 않기 위해서) */
@Scheduled(fixedDelay = 5000)
@Transactional
public void recheckRequestedPayments() {
    // 15초 넘게 REQUESTED 로 남은 결제
    List<Payment> payments = paymentRepository.findByStatusAndRequestedAtBefore(
            Payment.Status.REQUESTED, LocalDateTime.now().minusSeconds(15)
    );
    for (Payment payment : payments) {
        Boolean approved = paymentGateway.findResult(payment.getPaymentId());
        // 결제 시스템 기록이 없다 == 요청이 도착하지 않았다 == 돈이 빠져나가지 않았다 => 실패이다.
        payment.finish(approved != null && approved);
        log.info("[결제 재확인] paymentId={}, 결제 시스템 기록={}", payment.getPaymentId(), approved);
    }
}
```

```java
/* 결제 결과 조회 - 기록이 없으면 null (요청이 결제 시스템에 도착하지 않았다.) */
public Boolean findResult(Long paymentId) {
    return results.get(paymentId);
}
```

```java
// [쿼리 메서드] time 보다 먼저 요청되었는데 아직 status 인 결제
List<Payment> findByStatusAndRequestedAtBefore(Payment.Status status, LocalDateTime time);
```

`@Scheduled`는 메서드를 **정해진 주기로 자동 실행**합니다(`@EnableScheduling` 필요). 5초마다 "15초 넘게 `REQUESTED`인 결제"를 [쿼리 메서드]({{ site.baseurl }}{% post_url 2026-11-04-spring-data-jpa-query-method-native-query %})로 찾아, 결제 시스템에 **승인 요청이 아니라 결과 조회**를 합니다. 재시도는 "다시 결제해 줘"였다면, 스케줄러는 "그 결제 어떻게 됐어?"입니다.

| 결제 시스템 기록 | 의미 | 처리 |
|----------------|------|------|
| `true` | 승인됐는데 응답만 못 받았다 | `COMPLETED` |
| `false` | 거절됐다 | `FAILED` |
| `null` (기록 없음) | 요청이 도착하지 않았다 = 돈이 빠져나가지 않았다 | `FAILED` |

`findResult()`는 `Boolean`(기록이 없으면 `null`)을 돌려주고 `finish()`는 `boolean`을 받으므로, `approved != null && approved`로 `null`을 `false`(실패)로 바꿔 넘깁니다. `Boolean` `null`을 `boolean` 매개변수에 그대로 넘기면 자동 언박싱 중에 `NullPointerException`이 나기 때문입니다.

**15초인 이유**: 재시도에 걸리는 최대 시간(호출 1초 × 4번 + 대기 0.5 + 1 + 2초 = 약 7.5초)보다 넉넉해야, **아직 재시도 중인 결제**를 스케줄러가 먼저 건드리지 않습니다.

**시나리오 2: 재시도로도 부족한 경우**

```http
PUT  /payment-gateway/timeout?count=10    (재시도 3번으로는 부족)
POST /payments?enrollmentId=2&amount=100000
(10초 뒤) GET /payments/{id}              → REQUESTED  ("재시도 모두 실패 → REQUESTED 로 두고...")
(20초쯤 뒤) GET /payments/{id}            → COMPLETED  (scheduling-1 스레드의 결제 재확인)
```

응답이 없었을 뿐 결제 시스템은 첫 호출에서 이미 승인했으므로(`results`에 `true`), 스케줄러가 확인해 `COMPLETED`로 마무리합니다.

**서버가 꺼지면?** 수업의 마지막 실습은 결제 직후 1초 안에 서버를 종료하고 다시 켜는 것입니다. 결제는 `REQUESTED`로 남고, 가짜 결제 시스템은 메모리에 기록하므로 재시작하면 기록이 없습니다(= 요청이 처리되지 않았다). 스케줄러가 기록 없음(`null`)을 확인하고 `FAILED`로 정리합니다. 메모리 콜백이 사라져도 **DB에 남은 상태**를 기준으로 마무리할 수 있다는 것이 스케줄러 보정의 핵심입니다.

**실행 주기 옵션**

| 옵션 | 의미 |
|------|------|
| `fixedDelay = 5000` | 이전 실행이 **끝나고** 5초 뒤 (작업이 길어져도 겹치지 않음) |
| `fixedRate = 5000` | 이전 실행이 **시작하고** 5초마다 |
| `cron = "0 0 3 * * *"` | 정해진 시각 (초 분 시 일 월 요일 → 매일 새벽 3시) |

**주의할 점**

> 스케줄러 스레드는 기본 1개(scheduling-1)이다. 작업 하나가 오래 걸리면 다른 @Scheduled 작업도 밀린다. 서버를 여러 대 띄우면 모든 서버에서 동시에 실행된다. 실무에서는 ShedLock 같은 도구로 한 서버만 실행하게 한다. — 수업 주석

### 7. 전체 그림: 바로 재시도 + 나중에 재시도

```mermaid
flowchart TD
    A["POST /payments<br/>REQUESTED 저장 → 202"] --> B["@Async approve()"]
    B -->|성공| C["thenAccept → COMPLETED / FAILED"]
    B -->|시간 초과| D{"@Retryable<br/>재시도 남음?"}
    D -->|예, 0.5→1→2초 후| B
    D -->|아니오| E["exceptionally<br/>REQUESTED 유지 (결과 모름)"]
    F["서버 재시작 등<br/>콜백 유실"] --> E
    E --> G["@Scheduled 5초마다<br/>15초 넘은 REQUESTED 조회"]
    G --> H{"결제 시스템 기록"}
    H -->|true| I[COMPLETED]
    H -->|false / 없음| J[FAILED]
```

| 장치 | 언제 | 무엇을 | 한계 |
|------|------|-------|------|
| `@Retryable` | **지금**, 몇 초 안 | 같은 요청 다시 보내기 | 서버가 꺼지면 사라짐, 스레드를 붙잡음 |
| `@Scheduled` | **나중에**, 주기적으로 | DB에 남은 상태를 보고 결과 조회 | 즉시성은 떨어짐 |
| 멱등성 (`paymentId`, `finish`) | 항상 | 여러 번 해도 한 번 한 것과 같게 | 두 장치가 안전하게 겹칠 수 있게 함 |

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 일시적 장애(시간 초과)는 재시도하고 업무상 거절은 재시도하지 않습니다. 응답 시간 초과는 실패가 아니라 "결과를 모름"이므로 `FAILED`로 단정하지 않습니다.
- 재시도하면 중복 처리 위험이 있으므로 멱등 키(`paymentId`)로 같은 요청은 한 번만 처리하고, 엔티티도 `REQUESTED`일 때만 상태를 바꿔 멱등하게 만듭니다.
- Spring Framework 7의 `@Retryable`(`@EnableResilientMethods`)로 `includes`(재시도할 예외), `maxRetries`(첫 호출 제외), `delay`·`multiplier`(지수 백오프)를 정합니다. `@Async`와 함께 쓰면 재시도 동안 비동기 스레드를 붙잡습니다.
- 재시도를 다 쓰면 `exceptionally`에서 `REQUESTED`로 남기고, `@Scheduled` 스케줄러가 오래 남은 결제의 결과를 조회해 마무리합니다. 서버 재시작으로 콜백이 사라져도 DB 상태 기준으로 보정됩니다.
- 스케줄러는 기본 스레드가 1개이고, 서버가 여러 대면 모두 실행되므로 분산 잠금이 필요합니다.

## 더 학습하면 좋은 개념

- **`@ConcurrencyLimit`** — Spring Framework 7의 또 다른 복원력 기능으로, 메서드를 동시에 실행할 수 있는 수를 제한합니다.
- **멱등 키(Idempotency-Key) 헤더** — 결제 API에서 클라이언트가 보낸 키로 중복 요청을 막는 표준적인 방법입니다.
- **ShedLock** — 서버가 여러 대일 때 `@Scheduled` 작업을 한 서버에서만 실행하게 하는 분산 잠금 라이브러리입니다.
- **트랜잭셔널 아웃박스와 메시지 큐** — 메모리 대신 DB·메시지 큐에 작업을 기록해, 서버가 꺼져도 작업이 유실되지 않게 하는 방법입니다.
- **서킷 브레이커(Resilience4j)** — 실패가 계속되면 재시도조차 멈추고 빠르게 실패시켜 시스템을 보호하는 패턴입니다.

## 참고 자료

- [Spring Framework Reference - Resilience Features (@Retryable)](https://docs.spring.io/spring-framework/reference/core/resilience.html)
- [Spring Framework API - @Retryable](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/resilience/annotation/Retryable.html)
- [Spring Framework Reference - Annotation Support for Scheduling (@Scheduled)](https://docs.spring.io/spring-framework/reference/integration/scheduling.html#scheduling-annotation-support-scheduled)
- [Spring Boot Reference - Task Execution and Scheduling](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html)
- [Oracle - ConcurrentHashMap.computeIfAbsent (Java SE 21)](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html)
- [MDN - Idempotent (Glossary)](https://developer.mozilla.org/en-US/docs/Glossary/Idempotent)
