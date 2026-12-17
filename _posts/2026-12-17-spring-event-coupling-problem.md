---
layout: post
title: "알림이 실패했는데 결제까지 취소된다 - 다른 도메인을 직접 호출할 때 생기는 강한 결합과 하나로 묶인 트랜잭션"
date: 2026-12-17 09:10:00 +0900
categories: [Spring]
tags: [spring, event, coupling, transaction, bounded-context]
mermaid: true
---

## 들어가며 (Situation)

이번 수업(`15_Spring-Async-Event/module01-spring-event`)은 **Spring 이벤트**입니다. 이벤트 스토밍 시간에 만든 LMS 보드에서 "수강 신청 → 결제" 흐름만 떼어 실습했습니다. 강좌·수강·결제 테이블이 있고, 결제가 끝나면 수강을 승인하고 알림을 보내는 기능입니다.

실습은 같은 기능을 세 단계로 바꿔 가며 진행했습니다.

| 섹션 | 방식 | 글 |
|------|------|-----|
| section01 | 결제가 수강·알림을 **직접 호출** | 이 글 |
| section02 | 결제는 이벤트만 발행, 수강·알림이 **`@EventListener`**로 구독 | [이벤트 발행·구독 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-listener-publish %}) |
| section03 | 결제가 **커밋된 뒤에** 리스너 실행 (`@TransactionalEventListener`) | [트랜잭션 이벤트 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-transactional-event-listener %}) |

이 글은 "이벤트가 왜 필요한가"를 보여 주기 위해 일부러 문제가 있게 만든 section01입니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2, Spring Data JPA, MySQL을 사용했고, 설명은 Spring 공식 문서를 기준으로 했습니다. 수업 코드 외에 직접 작성한 코드는 "예시 코드"로 표시했습니다. DB 접속 정보는 생략했습니다.

## 문제 상황 (Task)

이벤트 스토밍 보드에 적힌 흐름은 이렇습니다.

```text
결제하기 → 결제 완료됨 → (시스템) 수강 승인하기 → 수강 승인됨
                       → (시스템) 결제 완료 알림 보내기
```

결제, 수강, 알림은 서로 다른 **바운디드 컨텍스트**(각자 자기 데이터와 규칙을 가진 업무 영역)입니다. 보드의 컨텍스트 맵에서는 "결제 → 수강 관리는 **Event**로 연결"하기로 정했습니다. section01은 이 결정을 일부러 무시하고, 결제가 다른 컨텍스트를 **직접 호출**하도록 만들었습니다. 그러면 어떤 문제가 생길까요?

## 해결 과정 (Action)

### 1. 실습 구조: 공통 코드와 섹션별 실행 클래스

```text
com.wanted.event
├── common                  ← 모든 섹션이 함께 쓰는 코드
│   ├── CommonConfig        (common 패키지 스캔)
│   ├── QueryController     (GET /enrollments, /payments 로 결과 확인)
│   ├── payment/            Payment, PaymentRepository, PaymentCompletedEvent
│   ├── enrollment/         Enrollment, EnrollmentRepository, EnrollmentService
│   └── notification/       NotificationSender (가짜 알림 시스템)
├── section01/coupling      직접 호출
├── section02/event         @EventListener
└── section03/transaction   @TransactionalEventListener
```

```java
@SpringBootApplication
@Import(CommonConfig.class)
public class Section01Application { ... }
```

```java
@Configuration
@ComponentScan(basePackageClasses = CommonConfig.class)
@EntityScan(basePackageClasses = CommonConfig.class)
@EnableJpaRepositories(basePackageClasses = CommonConfig.class)
public class CommonConfig { }
```

섹션마다 실행 클래스가 있고, 각자 자기 패키지와 `common`만 스캔합니다. 그래서 section02의 리스너가 section01 실행에 섞이지 않습니다. [JPA 미니 프로젝트]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})에서 실행 클래스 위치 때문에 `@ComponentScan`, `@EntityScan`, `@EnableJpaRepositories`로 스캔 범위를 넓혔던 것과 같은 방식입니다.

`application.yaml`에는 이번 수업을 위한 설정이 들어 있습니다.

```yaml
spring:
  jpa:
    show-sql: true          # 리스너가 언제 DB 에 접근하는지 확인
    open-in-view: false     # 트랜잭션 경계가 서비스 계층에서 끝나는 것을 그대로 확인
    hibernate:
      ddl-auto: none        # sql/lms-script.sql 로 만든 테이블 사용

logging:
  pattern:
    # "어느 스레드에서, 어느 순서로" 실행되었는가가 핵심이라 시간(ms)·스레드·클래스를 출력
    console: "%d{HH:mm:ss.SSS} [%-15.15thread] %-30.30logger{0} : %msg%n"
```

로그에 **스레드 이름**을 찍는 이유는 다음 글들에서 "리스너가 같은 스레드에서 도는가"를 확인하기 위해서입니다.

**가짜 알림 시스템: 장애를 흉내 낸다**

```java
@RestController
public class NotificationSender {

    private boolean failMode;

    @PutMapping("/notification/fail-mode")
    public String failMode(@RequestParam boolean enabled) {
        this.failMode = enabled;
        return "알림 시스템 장애 모드 : " + enabled;
    }

    public void send(String message) {
        if (failMode) {
            throw new IllegalStateException("알림 시스템 장애로 알림을 보내지 못했습니다.");
        }
        log.info("[알림] {}", message);
    }
}
```

`PUT /notification/fail-mode?enabled=true`를 보내면 그 뒤로 `send()`가 예외를 던집니다. 외부 알림 서버(문자·메일·푸시)가 장애 난 상황을 재현하는 장치입니다.

### 2. section01: 결제가 수강과 알림을 직접 호출

```java
@Service
@RequiredArgsConstructor
public class PaymentService {

    private final PaymentRepository paymentRepository;

    // 다른 컨텍스트에 대한 의존성
    private final EnrollmentService enrollmentService;
    private final NotificationSender notificationSender;

    @Transactional
    public Payment pay(Long enrollmentId, int amount) {
        Payment payment = paymentRepository.save(new Payment(enrollmentId, amount));
        log.info("[결제] 결제 완료됨 - paymentId={}", payment.getPaymentId());

        enrollmentService.approve(enrollmentId);                       // 수강 컨텍스트 직접 호출
        notificationSender.send(amount + "원 결제가 완료되었습니다.");     // 알림 컨텍스트 직접 호출
        return payment;
    }
}
```

```java
// 수강 서비스 (common)
@Transactional
public void approve(Long enrollmentId) {
    enrollmentRepository.findById(enrollmentId).orElseThrow().approve();
    log.info("[수강] 수강 승인됨 - enrollmentId={}, 트랜잭션={}",
            enrollmentId, TransactionSynchronizationManager.getCurrentTransactionName());
}
```

`POST /payments?enrollmentId=1&amount=100000`을 보내면 결제를 저장하고, 수강을 승인하고(`APPLIED` → `APPROVED`, [변경 감지]({{ site.baseurl }}{% post_url 2026-11-02-jpa-entitymanager-crud-dirty-checking %})로 UPDATE), 알림을 보냅니다. 기능은 정상으로 동작합니다.

```mermaid
flowchart LR
    P[PaymentService] -->|직접 의존| E[EnrollmentService]
    P -->|직접 의존| N[NotificationSender]
    P --> PR[(결제 INSERT)]
    E --> ER[(수강 UPDATE)]
```

### 3. 문제 1: 결제가 다른 컨텍스트를 모두 알고 있다

> Payment 도메인이 알람 도메인과 수강 도메인을 필드에 직접 의존하여 도메인 간의 강한 결합이 발생하는 문제점이 발생한다. — 수업 주석

`PaymentService`의 필드에 `EnrollmentService`와 `NotificationSender`가 있습니다. 결제가 "결제 완료 후 누가 무엇을 해야 하는지"를 전부 알고 있는 구조입니다.

> 결제 완료 후 할 일(포인트 적립, 강사 알림 ...)이 늘 때마다 결제 코드를 고쳐야 한다. — 수업 주석

```java
// 예시 코드 — 요구사항이 늘어날 때마다 결제 코드가 바뀐다
private final EnrollmentService enrollmentService;
private final NotificationSender notificationSender;
private final PointService pointService;            // 추가
private final InstructorNotifier instructorNotifier; // 추가

public Payment pay(...) {
    ...
    enrollmentService.approve(...);
    notificationSender.send(...);
    pointService.earn(...);                // 추가
    instructorNotifier.notify(...);        // 추가
}
```

결제 담당자 입장에서는 "결제가 완료됐다"는 자기 일은 그대로인데, 다른 팀의 요구 때문에 결제 코드가 계속 바뀝니다. 결제 코드를 고치면 결제 기능 전체를 다시 테스트해야 합니다. 이것이 **강한 결합(tight coupling)**입니다.

[JPA 미니 프로젝트의 협업 계약]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})에서 Menu 팀이 Order 팀의 Repository를 직접 쓰지 않고 인터페이스로만 물었던 것도 같은 문제를 피하기 위해서였습니다.

### 4. 문제 2: 모든 작업이 하나의 트랜잭션으로 묶여 있다

`pay()`에 `@Transactional`이 있고, 그 안에서 부른 `enrollmentService.approve()`도 `@Transactional`입니다. [트랜잭션 전파 글]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})에서 정리한 대로 기본 전파는 `REQUIRED`라서, 수강 승인은 결제의 트랜잭션에 **참여**합니다. 결제 저장, 수강 승인, 알림 전송이 **물리 트랜잭션 하나**로 묶입니다.

수업은 알림 장애를 켜고 결제를 보내 봤습니다.

```http
PUT  /notification/fail-mode?enabled=true
POST /payments?enrollmentId=1&amount=100000
GET  /payments
GET  /enrollments
```

```mermaid
sequenceDiagram
    participant P as PaymentService
    participant DB as DB (트랜잭션 1개)
    participant E as EnrollmentService
    participant N as NotificationSender
    P->>DB: 트랜잭션 시작
    P->>DB: 결제 INSERT
    P->>E: approve() — 같은 트랜잭션에 참여
    E->>DB: 수강 UPDATE (APPROVED)
    P->>N: send()
    N-->>P: IllegalStateException (알림 장애)
    P->>DB: 런타임 예외 → 전체 롤백
    Note over DB: 결제도, 수강 승인도 없던 일
```

`IllegalStateException`은 [런타임 예외라서 롤백 대상]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})입니다. 결과적으로 **알림 하나가 실패했을 뿐인데 결제와 수강 승인까지 모두 롤백**됩니다. 조회해 보면 결제 내역은 남아 있지 않고, 수강 상태도 `APPLIED` 그대로입니다. 사용자는 결제 실패 화면을 보게 됩니다.

> 알림 시스템이 실패하면 결제와 수강 승인까지 모두 롤백된다. — 수업 주석

업무 관점에서 보면 이상한 결과입니다. 결제와 수강 승인은 **반드시 함께 성공**해야 할 수도 있지만, 알림은 실패해도 나중에 다시 보내면 되는 **부가 작업**입니다. 부가 작업의 실패가 핵심 작업을 무너뜨리고 있습니다.

### 5. 두 문제 정리

| 문제 | 원인 | 결과 |
|------|------|------|
| 강한 결합 | 결제가 수강·알림 서비스를 필드로 직접 의존 | 후속 작업이 늘 때마다 결제 코드 수정 |
| 하나로 묶인 트랜잭션 | 모든 호출이 결제의 `@Transactional` 안에서 `REQUIRED`로 실행 | 알림 실패 → 결제·수강까지 롤백 |

이 두 문제를 각각 풀어 가는 것이 다음 두 섹션입니다.

- **결합 문제** → 결제는 "결제가 완료됐다"는 **사실(이벤트)만 알리고**, 누가 무엇을 할지는 받는 쪽이 정한다. ([section02]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-listener-publish %}))
- **트랜잭션 문제** → 결제가 **커밋된 뒤에** 후속 작업을 실행해, 후속 작업이 실패해도 결제는 지킨다. ([section03]({{ site.baseurl }}{% post_url 2026-12-17-spring-transactional-event-listener %}))

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 결제·수강·알림은 서로 다른 바운디드 컨텍스트이며, 이벤트 스토밍 보드에서는 결제 → 수강을 이벤트로 연결하기로 했습니다.
- 결제가 다른 컨텍스트를 직접 호출하면, 결제 서비스가 후속 작업을 모두 알게 되어 요구사항이 늘 때마다 결제 코드를 고쳐야 합니다(강한 결합).
- `@Transactional` 안에서 직접 호출하면 기본 전파(`REQUIRED`)로 모든 작업이 하나의 트랜잭션이 되어, 부가 작업(알림)의 실패가 핵심 작업(결제·수강 승인)까지 롤백시킵니다.
- 로그에 스레드 이름을 찍고, `open-in-view: false`로 트랜잭션 경계를 서비스 계층에 고정해 다음 섹션의 실행 순서와 트랜잭션을 관찰할 준비를 했습니다.

## 더 학습하면 좋은 개념

- **이벤트 스토밍(Event Storming)** — 도메인 이벤트를 중심으로 업무 흐름과 바운디드 컨텍스트를 찾는 워크숍 방식입니다.
- **바운디드 컨텍스트와 컨텍스트 맵(DDD)** — 컨텍스트 사이를 어떤 방식(직접 호출, 이벤트 등)으로 연결할지 정하는 설계 도구입니다.
- **결합도와 응집도** — 좋은 설계를 판단하는 두 기준으로, 이번 글의 "강한 결합"을 일반화한 개념입니다.
- **OSIV(Open Session In View)** — `open-in-view: false`가 무엇을 끄는지와, 켜 두었을 때 트랜잭션·커넥션 사용이 어떻게 달라지는지입니다.

## 참고 자료

- [Spring Framework Reference - Using @Transactional](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html)
- [Spring Framework Reference - Transaction Propagation](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html)
- [Spring Framework Reference - Rolling Back a Declarative Transaction](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html)
- [Spring Boot Reference - Data Access (Open EntityManager in View)](https://docs.spring.io/spring-boot/reference/data/sql.html#data.sql.jpa-and-spring-data.open-entity-manager-in-view)
- [Martin Fowler - Bounded Context](https://martinfowler.com/bliki/BoundedContext.html)
