---
layout: post
title: "결제가 확정된 뒤에 움직인다 - @TransactionalEventListener의 phase, AFTER_COMMIT에서 REQUIRES_NEW가 필요한 이유"
date: 2026-12-17 09:30:00 +0900
categories: [Spring]
tags: [spring, event, transactionaleventlistener, transaction, requires-new]
mermaid: true
---

## 들어가며 (Situation)

[앞 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-listener-publish %})의 `@EventListener`로 결제와 수강·알림의 **결합**은 끊었습니다. 하지만 리스너가 결제와 같은 트랜잭션에서 동기로 실행되기 때문에, 알림이 실패하면 여전히 결제까지 롤백됐습니다. 이번 section03은 리스너를 **결제 트랜잭션이 커밋된 뒤에** 실행하는 `@TransactionalEventListener`로 이 문제를 풉니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2(Spring Framework 7)를 사용했고, 설명은 Spring 공식 문서를 기준으로 했습니다. 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다.

## 문제 상황 (Task)

- 리스너를 "결제가 **확정된 뒤**"에 실행하려면?
- 그렇게 바꾸면 알림 실패가 결제에 영향을 주지 않을까요?
- 커밋이 끝난 뒤에 실행되는 리스너에서 DB를 바꾸면(수강 승인) 제대로 저장될까요?

## 해결 과정 (Action)

### 1. 발행하는 쪽은 그대로

```java
/* section02 와 같은 코드이다. 바뀐 것은 리스너(@TransactionalEventListener)뿐이다. */
@Transactional
public Payment pay(Long enrollmentId, int amount) {
    Payment payment = paymentRepository.save(new Payment(enrollmentId, amount));
    log.info("[결제] 결제 완료됨 - paymentId={}", payment.getPaymentId());

    eventPublisher.publishEvent(new PaymentCompletedEvent(payment.getPaymentId(), enrollmentId, amount));

    log.info("[결제] 결제하기 메서드 끝 (아직 커밋 전)");
    return payment;
}
```

결제 코드는 한 줄도 바뀌지 않습니다. 이벤트를 **언제 처리할지**는 리스너가 정합니다. [앞 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-listener-publish %})에서 결제가 "누가 듣는지" 몰랐던 것처럼, 이제는 "언제 처리되는지"도 모릅니다.

### 2. @TransactionalEventListener와 phase

```java
@Component
@RequiredArgsConstructor
public class NotificationEventListener {

    private final NotificationSender notificationSender;

    @TransactionalEventListener      // 기본값 phase = AFTER_COMMIT
    public void notifyStudent(PaymentCompletedEvent event) {
        notificationSender.send(event.amount() + " 원 결제 완료!");
    }
}
```

> @TransactionalEventListener : 이벤트를 발행한 트랜잭션의 "결과"에 맞춰 리스너를 실행한다. — 수업 주석

`@EventListener`는 `publishEvent()`를 호출한 **그 순간** 실행됐습니다. `@TransactionalEventListener`는 이벤트를 받아 두었다가, 발행한 트랜잭션이 **어떻게 끝났는지에 따라** 정해진 시점에 실행합니다.

| phase | 실행 시점 | 쓰는 경우 |
|-------|----------|----------|
| `AFTER_COMMIT` (기본값) | 커밋에 **성공한 뒤** | "결제가 확정된 뒤에" 알림·후속 처리 |
| `AFTER_ROLLBACK` | 롤백된 뒤 | 실패 기록, 보상 처리 |
| `AFTER_COMPLETION` | 커밋이든 롤백이든 끝난 뒤 | 자원 정리 |
| `BEFORE_COMMIT` | 커밋 **직전**, 같은 트랜잭션 안 | 커밋 전에 함께 반영해야 하는 작업 |

```mermaid
sequenceDiagram
    participant P as PaymentService
    participant TX as 결제 트랜잭션
    participant L as AFTER_COMMIT 리스너
    P->>TX: 결제 INSERT
    P->>TX: publishEvent(event) — 리스너는 아직 실행 안 함 (보관)
    P->>P: "메서드 끝 (아직 커밋 전)"
    TX->>TX: 커밋 성공
    TX->>L: 이제 리스너 실행
    L->>L: 알림 전송
    Note over L: 여기서 실패해도 결제는 이미 커밋됨
```

**알림이 실패해도 결제는 지켜진다**

```http
PUT  /notification/fail-mode?enabled=true
POST /payments?enrollmentId=1&amount=100000
GET  /payments
```

알림 리스너가 커밋 **후에** 실행되므로, 알림에서 예외가 나도 결제는 이미 DB에 확정된 상태입니다.

> 알림이 실패해도 결제와 수강 승인은 이미 커밋되었으므로 롤백되지 않는다. AFTER_COMMIT 리스너의 예외는 호출한 쪽에 전달되지 않고 로그로만 남는다. — 수업 주석

[section01]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-coupling-problem %})부터 이어 온 두 문제가 모두 해결됐습니다.

| 문제 | section01 | section02 | section03 |
|------|:---------:|:---------:|:---------:|
| 강한 결합 | 있음 | 해결 | 해결 |
| 알림 실패 → 결제 롤백 | 있음 | 있음 | **해결** |

이것이 [트랜잭션 전파 글]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})의 "더 학습하면 좋은 개념"에 적어 두었던 `@TransactionalEventListener`입니다. 그때 "`REQUIRES_NEW` 대신 쓸 수 있는 경우가 많다"고 했는데, 이번 실습에서 실제로 쓰였습니다.

**트랜잭션 없이 발행하면?**

> 트랜잭션이 없는 곳에서 발행된 이벤트는 기본적으로 무시된다. (fallbackExecution = true로 바꿀 수 있다.) — 수업 주석

`@TransactionalEventListener`는 "트랜잭션의 결과"에 맞춰 실행되므로, 발행한 곳에 트랜잭션이 없으면 기다릴 결과가 없습니다. 이때는 리스너가 **아예 실행되지 않습니다.** `pay()`에 `@Transactional`을 빠뜨리면 알림이 조용히 사라지므로 주의해야 합니다.

### 3. 수강 승인 리스너: 커밋 뒤에 DB를 바꾸면?

알림처럼 DB를 건드리지 않는 리스너는 `@TransactionalEventListener`만 붙이면 됩니다. 수강 승인은 다릅니다. **커밋이 끝난 뒤에** DB를 UPDATE 해야 합니다. 수업 TODO는 먼저 `@TransactionalEventListener`만 붙여서 결과를 확인해 보게 했습니다.

```java
// 예시 코드 — TODO 2 의 첫 단계 (REQUIRES_NEW 없이)
@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
public void approve(PaymentCompletedEvent event) {
    enrollmentService.approve(event.enrollmentId());   // 내부에 @Transactional(REQUIRED)
}
```

수업 주석이 설명한 결과는 이렇습니다.

> 커밋은 끝났지만 원래 트랜잭션의 자원(커넥션, 영속성 컨텍스트)은 아직 정리되지 않고 묶여 있다. 이때 @Transactional(REQUIRED) 메서드를 호출하면 그 자원을 그대로 이어서 쓰게 되고, 변경 내용이 DB에 반영되지 않는다. (예외도 나지 않고 조용히 사라진다.) — 수업 주석

`[수강] 수강 승인됨` 로그는 찍히는데, `GET /enrollments`로 확인하면 상태가 여전히 `APPLIED`입니다. 오류도 없이 변경만 사라집니다.

**왜 그럴까?**

```mermaid
sequenceDiagram
    participant TX as 결제 트랜잭션
    participant L as 수강 리스너
    participant ES as EnrollmentService (REQUIRED)
    TX->>TX: 커밋 완료
    Note over TX: 커넥션·영속성 컨텍스트는 아직 스레드에 묶여 있음
    TX->>L: AFTER_COMMIT 리스너 실행
    L->>ES: approve() — REQUIRED
    ES->>TX: "진행 중인 트랜잭션이 있네" → 참여
    ES->>ES: 엔티티 상태 변경 (APPROVED)
    Note over ES,TX: 이미 커밋이 끝난 트랜잭션이라<br/>다시 커밋되지 않음 → 변경이 DB에 안 감
```

[트랜잭션 전파 글]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})에서 정리했듯 `REQUIRED`는 "진행 중인 트랜잭션이 있으면 **참여**"합니다. `AFTER_COMMIT` 시점에는 결제 트랜잭션의 커밋은 끝났지만 그 트랜잭션의 자원이 아직 현재 스레드에 남아 있어서, `EnrollmentService.approve()`는 새 트랜잭션을 시작하지 않고 그 자원을 그대로 씁니다. 엔티티 값은 바뀌지만([변경 감지]({{ site.baseurl }}{% post_url 2026-11-02-jpa-entitymanager-crud-dirty-checking %})는 flush·커밋 시점에 UPDATE를 만드는데) 이미 커밋이 끝난 트랜잭션이라 다시 커밋되지 않으므로 UPDATE가 DB로 가지 않습니다.

**해결: REQUIRES_NEW**

```java
@Component
@RequiredArgsConstructor
public class EnrollmentEventListener {

    private final EnrollmentService enrollmentService;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    // REQUIRES_NEW 는 기존 트랜잭션 범위에서 벗어나
    // 새로운 트랜잭션에서 진행하게 하는 설정이다.
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void approve(PaymentCompletedEvent event) {
        enrollmentService.approve(event.enrollmentId());
    }
}
```

리스너에 `@Transactional(propagation = REQUIRES_NEW)`를 붙이면 리스너가 **완전히 새로운 물리 트랜잭션**을 시작합니다. 그 안에서 호출된 `enrollmentService.approve()`(`REQUIRED`)는 이 새 트랜잭션에 참여하고, 리스너가 끝날 때 새 트랜잭션이 커밋되면서 수강 승인이 DB에 반영됩니다.

| 리스너 설정 | 수강 승인이 참여하는 트랜잭션 | 결과 |
|------------|---------------------------|------|
| `@TransactionalEventListener`만 | 커밋이 끝난 결제 트랜잭션의 자원 | **UPDATE가 조용히 사라짐** |
| + `@Transactional(REQUIRES_NEW)` | 리스너가 새로 연 트랜잭션 | 정상 커밋 |

수강 승인 로그의 트랜잭션 이름을 비교해 보면 차이가 보입니다. section02에서는 `PaymentService.pay`였지만, section03에서는 리스너가 연 새 트랜잭션의 이름이 찍힙니다.

**Spring 6.1부터의 제약**

> 스프링 6.1부터는 @TransactionalEventListener에 @Transactional을 붙일 때 REQUIRES_NEW 또는 NOT_SUPPORTED만 허용한다. (REQUIRED를 붙이면 실행 시 오류) — 수업 주석

위에서 본 "조용히 사라지는" 함정을 막기 위해, Spring이 `@TransactionalEventListener` 메서드에 `@Transactional(REQUIRED)`를 붙이는 것 자체를 오류로 처리하게 바뀌었습니다. 새 트랜잭션에서 DB를 바꾸려면 `REQUIRES_NEW`, 트랜잭션 없이 실행하려면 `NOT_SUPPORTED`를 씁니다. 단, 리스너 **안에서 호출하는** 다른 서비스의 `REQUIRED`는 위 표의 첫 줄처럼 여전히 함정이 될 수 있으므로, DB를 바꾸는 `AFTER_COMMIT` 리스너에는 `REQUIRES_NEW`를 붙이는 것을 습관으로 삼는 것이 안전합니다.

### 4. 결과적으로 달라진 트랜잭션 구조

```mermaid
flowchart TD
    subgraph T1 [트랜잭션 1 - 결제]
        A[결제 INSERT] --> B[이벤트 발행 - 보관]
        B --> C[커밋]
    end
    C --> D
    subgraph T2 [트랜잭션 2 - REQUIRES_NEW]
        D[수강 승인 UPDATE] --> E[커밋]
    end
    C --> F["알림 전송<br/>(트랜잭션 없음, 실패해도 로그만)"]
```

| 작업 | 트랜잭션 | 실패하면 |
|------|---------|---------|
| 결제 저장 | 트랜잭션 1 | 결제 롤백, 리스너 실행 안 됨 (`AFTER_COMMIT`) |
| 수강 승인 | 트랜잭션 2 (새로) | 수강 승인만 롤백, **결제는 유지** |
| 알림 | 없음 | 로그만, 결제·수강 유지 |

### 5. 새로 생기는 고민: 최종 일관성

트랜잭션을 나누면서 새로운 상황이 생깁니다. 결제는 커밋됐는데 수강 승인이 실패하면(리스너 예외), **결제는 됐지만 수강은 승인되지 않은** 상태가 남습니다. 그리고 `AFTER_COMMIT` 리스너의 예외는 호출한 쪽에 전달되지 않고 로그로만 남으므로, 사용자는 결제 성공 응답을 받습니다.

| 하나의 트랜잭션 (section01·02) | 나눈 트랜잭션 (section03) |
|------------------------------|-------------------------|
| 전부 성공 또는 전부 실패 (강한 일관성) | 각자 성공·실패 |
| 부가 작업 실패가 핵심 작업을 무너뜨림 | 핵심 작업은 지켜지지만, 후속 작업 실패를 따로 처리해야 함 |

그래서 실무에서는 실패한 후속 작업을 **다시 시도**하거나(재시도), 이벤트를 DB에 먼저 기록해 두고 확실히 처리하는 방식(트랜잭셔널 아웃박스)을 함께 씁니다. 언젠가는 모든 데이터가 맞춰지게 하는 이 방식을 **최종 일관성(eventual consistency)**이라고 합니다. 어떤 작업을 같은 트랜잭션에 묶고 어떤 작업을 이벤트로 분리할지는, "함께 실패해야 하는가"라는 업무 판단으로 정합니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- `@TransactionalEventListener`는 발행한 트랜잭션의 결과에 맞춰 리스너를 실행하며, 기본값 `AFTER_COMMIT`은 커밋에 성공한 뒤 실행합니다. 발행 코드는 바뀌지 않습니다.
- 알림을 `AFTER_COMMIT`으로 옮기면 알림이 실패해도 결제는 롤백되지 않고, 리스너의 예외는 로그로만 남습니다.
- 트랜잭션 없이 발행한 이벤트는 기본적으로 무시되므로(`fallbackExecution`으로 변경 가능) 발행하는 쪽의 `@Transactional`을 빠뜨리면 안 됩니다.
- `AFTER_COMMIT` 리스너에서 `REQUIRED` 트랜잭션으로 DB를 바꾸면, 이미 커밋된 트랜잭션의 자원에 참여해 변경이 조용히 사라집니다. 리스너에 `REQUIRES_NEW`를 붙여 새 트랜잭션에서 처리합니다. Spring 6.1부터는 `REQUIRES_NEW`·`NOT_SUPPORTED`만 허용됩니다.
- 트랜잭션을 나누면 핵심 작업은 지켜지지만, 후속 작업 실패를 재시도 등으로 따로 처리해야 합니다(최종 일관성).

## 더 학습하면 좋은 개념

- **`@Async`와 `@TransactionalEventListener` 조합** — 커밋 후 리스너를 별도 스레드에서 실행해, 응답 시간까지 줄이는 방법입니다.
- **트랜잭셔널 아웃박스 패턴** — 이벤트를 같은 트랜잭션에서 DB에 기록하고, 별도 프로세스가 확실히 전달해 이벤트 유실을 막는 방법입니다.
- **Spring Modulith의 이벤트 발행 기록** — 실패한 이벤트 리스너를 기록하고 다시 실행해 주는 Spring 프로젝트입니다.
- **사가(Saga) 패턴과 보상 트랜잭션** — 나눠진 트랜잭션 중 일부가 실패했을 때 앞선 작업을 되돌리는 설계입니다.
- **`TransactionSynchronizationManager`** — 수업 로그에서 트랜잭션 이름을 확인할 때 쓴 클래스로, 현재 스레드에 묶인 트랜잭션 정보를 다룹니다.

## 참고 자료

- [Spring Framework Reference - Transaction-bound Events](https://docs.spring.io/spring-framework/reference/data-access/transaction/event.html)
- [Spring Framework API - @TransactionalEventListener](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/transaction/event/TransactionalEventListener.html)
- [Spring Framework API - TransactionPhase](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/transaction/event/TransactionPhase.html)
- [Spring Framework Reference - Transaction Propagation](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html)
- [Spring Framework API - TransactionSynchronizationManager](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/transaction/support/TransactionSynchronizationManager.html)
- [Spring Modulith - Working with Application Events](https://docs.spring.io/spring-modulith/reference/events.html)
