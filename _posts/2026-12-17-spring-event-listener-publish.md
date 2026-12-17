---
layout: post
title: "결제는 '완료됐다'고만 알린다 - Spring ApplicationEventPublisher와 @EventListener, @Order, condition"
date: 2026-12-17 09:20:00 +0900
categories: [Spring]
tags: [spring, event, eventlistener, applicationeventpublisher, decoupling]
mermaid: true
---

## 들어가며 (Situation)

[앞 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-coupling-problem %})에서 결제가 수강·알림 서비스를 직접 호출하면 생기는 두 문제(강한 결합, 하나로 묶인 트랜잭션)를 봤습니다. 이번 section02는 첫 번째 문제인 **결합**을 Spring 이벤트로 풉니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2를 사용했고, 설명은 Spring 공식 문서를 기준으로 했습니다. 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다.

## 문제 상황 (Task)

- 결제가 "결제 완료 후 누가 무엇을 하는지"를 몰라도 되게 하려면?
- 포인트 적립 같은 후속 작업이 늘어도 결제 코드는 건드리지 않으려면?
- 하나의 사건(결제 완료)에 여러 곳이 반응해야 하고, 순서나 조건도 있다면?

## 해결 과정 (Action)

### 1. 이벤트: "일어난 사실"을 담은 객체

```java
/* comment.
 *   결제 컨텍스트가 다른 컨텍스트(수강, 알림)에게 알려 주는 이벤트
 *   - 받는 쪽에 필요한 값만 담는다.
 *     (엔티티를 그대로 넘기면 다른 컨텍스트가 결제의 내부 구조에 묶인다.)
 *  */
public record PaymentCompletedEvent(Long paymentId, Long enrollmentId, int amount) {
}
```

이벤트는 "**결제가 완료됐다**"는 이미 일어난 사실을 담은 객체입니다. 이름도 과거형(`Completed`)으로 짓습니다. 이벤트 스토밍 보드의 주황색 포스트잇 "결제 완료됨"이 코드가 된 것입니다.

수업 주석이 강조한 설계 포인트가 두 가지 있습니다.

- **받는 쪽에 필요한 값만 담는다.** 수강 승인에는 `enrollmentId`, 알림에는 `amount`, 관리자 알림에는 `paymentId`가 필요합니다. 그래서 그 세 값만 담았습니다.
- **엔티티를 그대로 넘기지 않는다.** `Payment` 엔티티를 넘기면 수강·알림 쪽 코드가 결제 엔티티의 필드 구조에 묶입니다. 결제 팀이 엔티티를 바꾸면 다른 팀 코드가 깨집니다. [JPA 미니 프로젝트의 협업 규칙]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %}) "값은 Entity가 아닌 기본형 / DTO로 주고받는다"와 같은 원칙입니다.

`record`를 쓰면 필드가 `final`이 되어 이벤트를 받은 쪽이 내용을 바꿀 수 없습니다. "이미 일어난 사실"은 바뀌면 안 되므로 불변 객체가 잘 맞습니다. [React의 props가 읽기 전용]({{ site.baseurl }}{% post_url 2026-11-30-react-props-children %})인 것과 같은 이유입니다.

### 2. 발행: ApplicationEventPublisher

```java
@Service
@RequiredArgsConstructor
public class PaymentService {

    private final PaymentRepository paymentRepository;
    // section01 에서는 수강 서비스와 알림 서비스를 직접 의존했다.
    // section02 에서는 의존을 폐기하고, 이벤트 발행기를 의존한다.
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public Payment pay(Long enrollmentId, int amount) {
        Payment payment = paymentRepository.save(new Payment(enrollmentId, amount));
        log.info("[결제] 결제 완료됨 - paymentId={}", payment.getPaymentId());

        eventPublisher.publishEvent(
                new PaymentCompletedEvent(payment.getPaymentId(), enrollmentId, amount)
        );

        log.info("[결제] 결제하기 메서드 끝 (아직 커밋 전)");
        return payment;
    }
}
```

| 비교 | section01 (직접 호출) | section02 (이벤트) |
|------|---------------------|-------------------|
| 결제가 의존하는 것 | `EnrollmentService`, `NotificationSender` | `ApplicationEventPublisher`만 |
| 결제가 하는 일 | 저장 + 수강 승인 + 알림 | 저장 + "완료됐다" 발행 |
| 결제가 아는 것 | 누가 무엇을 해야 하는지 전부 | **아무것도 모름** |

> 결제 컨텍스트는 자기 일(결제 저장)만 하고, "결제가 완료되었다"는 사실을 이벤트로 발행한다. 누가 이 이벤트를 받는지(수강, 알림 ...)는 모른다. — 수업 주석

`ApplicationEventPublisher`는 Spring 컨테이너가 제공하는 이벤트 발행기입니다(`ApplicationContext`가 이 인터페이스를 구현합니다). `publishEvent(객체)`를 호출하면 컨테이너가 **그 객체의 타입을 받는 리스너**를 찾아 호출합니다. Spring 4.2부터는 별도 클래스를 상속하지 않은 **아무 객체나** 이벤트로 발행할 수 있습니다.

```mermaid
flowchart LR
    P["PaymentService<br/>publishEvent(PaymentCompletedEvent)"] --> C[Spring 컨테이너]
    C -->|타입이 맞는 리스너 호출| L1["EnrollmentEventListener<br/>수강 승인"]
    C --> L2["NotificationEventListener<br/>수강생 알림"]
    C -->|조건 만족 시| L3["NotificationEventListener<br/>관리자 알림"]
```

화살표 방향이 바뀌었습니다. section01은 결제 → 수강, 결제 → 알림이었지만, 이제는 수강·알림이 **결제 이벤트를 향해** 의존합니다. 결제는 누가 듣는지 모릅니다.

### 3. 구독: @EventListener

```java
/* 수강 관리 컨텍스트가 결제 컨텍스트의 이벤트를 구독한다.
 * 정책 : 결제 완료됨 -> (시스템) 수강 승인하기 */
@Component
@RequiredArgsConstructor
public class EnrollmentEventListener {

    private final EnrollmentService enrollmentService;

    @EventListener
    @Order(1)   // 낮은 수를 가진 것이 가장 먼저 동작을 한다.
    public void approve(PaymentCompletedEvent event) {
        enrollmentService.approve(event.enrollmentId());
    }
}
```

`@EventListener`를 붙인 메서드는 **매개변수 타입**으로 받을 이벤트를 정합니다. `PaymentCompletedEvent` 매개변수가 있으므로 이 이벤트가 발행될 때마다 호출됩니다. 리스너 클래스는 `@Component`로 Bean이어야 합니다.

보드에서 "결제 완료됨 → (시스템) 수강 승인하기"처럼 이벤트와 명령을 잇는 보라색 **정책**이 바로 이 리스너입니다.

### 4. 하나의 이벤트, 여러 구독자

```java
/* 알림 컨텍스트도 같은 이벤트를 구독한다. (하나의 이벤트를 여러 컨텍스트가 받을 수 있다.)
 * 결제 코드는 바뀌지 않는다. 새로운 구독자를 추가하기만 하면 된다. */
@Component
@RequiredArgsConstructor
public class NotificationEventListener {

    private final NotificationSender notificationSender;

    @EventListener
    @Order(2)
    public void notifyStudent(PaymentCompletedEvent event) {
        notificationSender.send(event.amount() + "원 결제가 정상 완료 되었습니다!");
    }

    /* condition : SpEL 조건이 참일 때만 실행한다. (15만원 이상 결제는 관리자에게도 알린다.) */
    @EventListener(condition = "#event.amount >= 150000")
    @Order(3)
    public void notifyAdmin(PaymentCompletedEvent event) {
        notificationSender.send("[관리자] 고액 결제 - 결제 ID : " + event.paymentId() + " 특별 관리");
    }
}
```

같은 `PaymentCompletedEvent`를 세 메서드가 받습니다. 요구사항이 늘어나도 **결제 코드는 그대로**입니다.

```java
// 예시 코드 — 포인트 적립이 추가되어도 결제 코드는 손대지 않는다
@Component
public class PointEventListener {
    @EventListener
    public void earn(PaymentCompletedEvent event) { ... }
}
```

[앞 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-coupling-problem %})에서 "포인트 적립, 강사 알림이 늘 때마다 결제 코드를 고쳐야 한다"던 문제가 사라졌습니다. 새 리스너 클래스를 **추가하기만** 하면 됩니다. [React의 이벤트 핸들러]({{ site.baseurl }}{% post_url 2026-11-18-javascript-event-handler-form-event %})처럼 "등록해 두면 일이 생겼을 때 불러 준다"는 같은 발상을, 화면 이벤트가 아니라 **도메인 이벤트**에 적용한 것입니다.

**@Order: 실행 순서**

리스너가 여러 개면 `@Order`의 숫자가 **작은 것부터** 실행됩니다. 수강 승인(1) → 수강생 알림(2) → 관리자 알림(3) 순입니다. 순서를 지정하지 않으면 리스너 간 순서는 보장되지 않으므로, 순서가 중요하면 반드시 지정합니다. [AOP의 `@Order`]({{ site.baseurl }}{% post_url 2026-10-27-spring-aop-advice-around-proxy %})와 같은 규칙입니다.

**condition: 조건부 실행**

`condition`에 SpEL 식을 적으면 결과가 참일 때만 리스너가 실행됩니다. `#event`는 리스너 메서드의 매개변수(`event`)를 가리키고, `#event.amount`로 이벤트의 `amount` 값을 읽습니다. 10만 원 결제에는 관리자 알림이 나가지 않고, 15만 원 이상일 때만 나갑니다. 조건을 리스너 쪽에 두었기 때문에 결제 코드에 `if (amount >= 150000)`이 들어가지 않습니다.

### 5. 실행해 보면: 같은 스레드, 같은 트랜잭션

```http
POST /payments?enrollmentId=1&amount=150000
```

로그는 다음 순서로 찍힙니다(형식: 시간 [스레드] 클래스 : 메시지).

```text
[http-nio-8080-exec-1] PaymentService      : [결제] 결제 완료됨 - paymentId=...
[http-nio-8080-exec-1] EnrollmentService   : [수강] 수강 승인됨 - enrollmentId=1, 트랜잭션=...PaymentService.pay
[http-nio-8080-exec-1] NotificationSender  : [알림] 150000원 결제가 정상 완료 되었습니다!
[http-nio-8080-exec-1] NotificationSender  : [알림] [관리자] 고액 결제 - 결제 ID : ... 특별 관리
[http-nio-8080-exec-1] PaymentService      : [결제] 결제하기 메서드 끝 (아직 커밋 전)
```

> 위 로그는 수업 코드의 로그 패턴과 메시지를 바탕으로 실행 순서를 정리한 예시입니다. 실제 스레드 번호와 ID는 실행할 때마다 다릅니다.

눈여겨볼 점은 세 가지입니다.

1. **스레드 이름이 모두 같다.** 리스너는 결제를 처리하던 요청 스레드에서 그대로 실행됩니다.
2. **"결제하기 메서드 끝"이 맨 마지막이다.** `publishEvent()`는 모든 리스너가 끝날 때까지 **기다렸다가** 돌아옵니다.
3. **수강 승인의 트랜잭션 이름이 결제의 것(`PaymentService.pay`)이다.** 수강 승인이 결제의 트랜잭션 안에서 실행됐습니다.

> @EventListener는 발행한 쪽과 같은 스레드, 같은 트랜잭션에서 "동기"로 실행된다. 리스너에서 예외가 나면 발행한 쪽(결제)까지 롤백된다. — 수업 주석

```mermaid
sequenceDiagram
    participant P as PaymentService
    participant Pub as publishEvent
    participant E as EnrollmentListener (1)
    participant N as NotificationListener (2, 3)
    Note over P,N: 모두 같은 스레드, 같은 트랜잭션
    P->>P: 결제 INSERT
    P->>Pub: publishEvent(event)
    Pub->>E: approve(event)
    E-->>Pub: 끝
    Pub->>N: notifyStudent / notifyAdmin
    N-->>Pub: 끝
    Pub-->>P: 리턴
    P->>P: "메서드 끝" → 커밋
```

**그래서 두 번째 문제는 그대로 남아 있다**

알림 장애 모드를 켜고 결제하면 어떻게 될까요? 리스너가 같은 트랜잭션에서 동기로 실행되므로, 알림 리스너의 예외가 `publishEvent()`를 거쳐 `pay()`까지 전파되고 **결제와 수강 승인이 롤백**됩니다. section01과 결과가 같습니다.

| 문제 | section01 | section02 |
|------|:---------:|:---------:|
| 강한 결합 (결제가 후속 작업을 앎) | 있음 | **해결** |
| 부가 작업 실패 → 결제 롤백 | 있음 | **여전히 있음** |

`@EventListener`는 코드의 **의존 관계**만 끊었을 뿐, 실행은 여전히 직접 호출과 똑같이 같은 스레드·같은 트랜잭션에서 일어납니다. 이 문제는 [다음 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-transactional-event-listener %})의 `@TransactionalEventListener`가 해결합니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 이벤트는 이미 일어난 사실을 담은 불변 객체(`record`)이며, 받는 쪽에 필요한 값만 담고 엔티티는 넘기지 않습니다.
- 발행하는 쪽은 `ApplicationEventPublisher.publishEvent()`만 의존하고, 누가 이벤트를 받는지 모릅니다. 의존 방향이 "결제 → 수강·알림"에서 "수강·알림 → 결제 이벤트"로 바뀝니다.
- `@EventListener`는 매개변수 타입으로 받을 이벤트를 정하며, 하나의 이벤트를 여러 리스너가 받을 수 있습니다. 후속 작업이 늘어도 리스너만 추가하면 됩니다.
- `@Order`로 실행 순서를(작은 수가 먼저), `condition`(SpEL)으로 실행 조건을 정합니다.
- `@EventListener`는 발행한 쪽과 같은 스레드·같은 트랜잭션에서 동기로 실행되므로, 리스너의 예외는 발행한 쪽까지 롤백시킵니다. 결합은 풀렸지만 트랜잭션 문제는 남아 있습니다.

## 더 학습하면 좋은 개념

- **옵저버 패턴과 발행-구독(Pub/Sub)** — Spring 이벤트의 바탕이 되는 디자인 패턴입니다.
- **`@Async` 리스너** — 리스너를 별도 스레드에서 실행해, 발행한 쪽이 기다리지 않게 하는 방법입니다(수업 이름의 "Async" 부분).
- **도메인 이벤트와 `AbstractAggregateRoot`** — Spring Data에서 엔티티가 직접 이벤트를 등록하고 `save()` 시점에 발행하는 방법입니다.
- **SpEL(Spring Expression Language)** — `condition`에 쓴 표현식 언어의 문법입니다.
- **메시지 브로커(Kafka, RabbitMQ)** — 서버가 여러 대이거나 다른 서비스로 이벤트를 보내야 할 때 쓰는, 애플리케이션 밖의 이벤트 전달 수단입니다.

## 참고 자료

- [Spring Framework Reference - Standard and Custom Events](https://docs.spring.io/spring-framework/reference/core/beans/context-introduction.html#context-functionality-events)
- [Spring Framework Reference - Annotation-based Event Listeners](https://docs.spring.io/spring-framework/reference/core/beans/context-introduction.html#context-functionality-events-annotation)
- [Spring Framework API - ApplicationEventPublisher](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/context/ApplicationEventPublisher.html)
- [Spring Framework API - @EventListener](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/context/event/EventListener.html)
- [Spring Framework Reference - Spring Expression Language (SpEL)](https://docs.spring.io/spring-framework/reference/core/expressions.html)
- [Java SE 21 - Record Classes](https://docs.oracle.com/en/java/javase/21/language/records.html)
