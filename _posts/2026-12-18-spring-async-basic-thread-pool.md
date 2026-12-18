---
layout: post
title: "응답은 바로, 알림은 뒤에서 - Spring @Async 기본과 CompletableFuture, 예외·self-invocation 함정, 스레드 풀 설정"
date: 2026-12-18 09:10:00 +0900
categories: [Spring]
tags: [spring, async, thread-pool, completablefuture, java]
mermaid: true
---

## 들어가며 (Situation)

[Spring 이벤트 시리즈]({{ site.baseurl }}{% post_url 2026-12-17-spring-transactional-event-listener %})에서는 결제와 후속 작업을 이벤트로 나눴습니다. 하지만 `@EventListener`든 `@TransactionalEventListener`든 리스너는 **요청 스레드에서 동기로** 실행되었습니다. 알림이 2초 걸리면 사용자도 2초를 기다립니다. 이번 수업(`15_Spring-Async-Event/module02-async`)은 오래 걸리는 작업을 **다른 스레드**에 맡기는 `@Async`를 다룹니다.

| 섹션 | 주제 | 글 |
|------|------|-----|
| section01 | `@Async` 기본, `CompletableFuture`, 함정, 스레드 풀 | 이 글 |
| section02 | 결제 시스템을 비동기로 호출하기 (202 Accepted) | [결제 비동기 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-payment-202-accepted %}) |
| section03 | 재시도(`@Retryable`), 멱등성, 스케줄러(`@Scheduled`) | [재시도·스케줄링 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-retryable-scheduled-idempotency %}) |

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2(Spring Framework 7)를 사용했고, 설명은 Spring 공식 문서를 기준으로 했습니다. 응답 시간과 로그 결과는 수업 코드와 실습 시나리오 주석을 바탕으로 정리했으며, 실제 수치는 실행 환경에 따라 다릅니다.

## 문제 상황 (Task)

```java
public void sendSync(String to) {
    sleep(2000);                                   // 알림 발송에 2초
    log.info("[알림] {} 에게 발송 완료", to);
}
```

```http
POST /notifications/sync?to=홍길동
→ 동기 : 응답까지 2000ms 남짓
```

알림을 보내는 2초 동안 사용자는 응답을 기다립니다. 그런데 사용자 입장에서 알림이 **언제 발송되는지**는 응답에 중요하지 않습니다.

- 요청에 대한 응답은 바로 하고, 알림은 뒤에서 보낼 수 없을까요?
- 이메일과 문자를 둘 다 보내야 한다면 2초 + 2초를 기다려야 할까요?
- 뒤에서 실행하는 작업이 무한히 쌓이면 어떻게 될까요?

## 해결 과정 (Action)

### 1. @EnableAsync와 @Async

```java
@SpringBootApplication
@EnableAsync              // @Async 가 붙은 메서드를 스레드 풀의 다른 스레드에서 실행하도록 기능을 켠다.
public class Section01Application { ... }
```

```java
@Async
public void sendAsync(String to) {
    sleep(2000);
    log.info("[알림] {} 에게 발송 완료", to);
}
```

```http
POST /notifications/async?to=홍길동
→ 비동기 : 응답까지 수 ms
```

`@EnableAsync`로 기능을 켜고, 다른 스레드에서 실행할 메서드에 `@Async`를 붙입니다. 컨트롤러 코드는 그대로인데 응답이 수 ms로 줄었습니다. 콘솔에서 스레드 이름을 보면 차이가 보입니다.

```text
[nio-8080-exec-1] ... (동기) [알림] 홍길동 에게 발송 완료      ← 요청 스레드가 직접
[async-1        ] ... (비동기) [알림] 홍길동 에게 발송 완료    ← 별도 스레드가 2초 뒤에
```

> 스레드 이름의 `async-` 접두사는 `application.yaml`의 `thread-name-prefix: async-` 설정에서 옵니다.

**어떻게 동작할까: 프록시**

> 프록시가 메서드 호출을 가로채 스레드 풀에 맡기고, 호출한 쪽은 기다리지 않고 바로 돌아간다. — 수업 주석

```mermaid
sequenceDiagram
    participant C as Controller (요청 스레드)
    participant P as NotificationService 프록시
    participant Pool as 스레드 풀
    participant S as 실제 NotificationService
    C->>P: sendAsync("홍길동")
    P->>Pool: 작업 맡김
    P-->>C: 즉시 리턴 (void)
    C-->>C: 응답 반환 (수 ms)
    Pool->>S: async-1 스레드에서 sendAsync 실행
    S->>S: 2초 후 발송 완료 로그
```

[AOP 글]({{ site.baseurl }}{% post_url 2026-10-27-spring-aop-advice-around-proxy %})과 [`@Transactional`]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})처럼, Spring은 `@Async`가 붙은 Bean을 **프록시**로 감쌉니다. 바깥에서 메서드를 부르면 프록시가 호출을 가로채 실제 실행을 스레드 풀에 맡기고 바로 돌아옵니다.

[JavaScript 비동기 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-async-timer-event-loop %})에서 "Java는 기다리는 작업을 **다른 스레드**에 맡긴다"고 비교했던 것이 바로 이 방식입니다. JavaScript는 스레드 하나와 이벤트 루프로, Java/Spring은 여러 스레드로 같은 문제를 풉니다.

### 2. 결과가 필요하면: CompletableFuture

```java
@Async
public CompletableFuture<String> send(String channel, String to) {
    sleep(2000);
    log.info("[알림] {} 에게 {} 발송 완료", to, channel);
    return CompletableFuture.completedFuture(channel + " 발송 완료");
}
```

```java
@PostMapping("/parallel")
public String parallel(@RequestParam String to) {
    long start = System.currentTimeMillis();

    CompletableFuture<String> email = notificationService.send("이메일", to);   // 바로 리턴
    CompletableFuture<String> sms = notificationService.send("문자", to);       // 바로 리턴

    String result = email.join() + ", " + sms.join();   // join() : 결과가 나올 때까지 기다린다.
    return result + " : 응답까지 " + (System.currentTimeMillis() - start) + "ms";
}
```

```http
POST /notifications/parallel?to=홍길동
→ 이메일 발송 완료, 문자 발송 완료 : 응답까지 약 2000ms   (4초가 아니라 2초)
```

`void`는 결과를 돌려줄 수 없습니다. 비동기 작업의 **결과**가 필요하면 반환 타입을 `CompletableFuture<T>`로 합니다. 메서드 안에서는 `CompletableFuture.completedFuture(값)`으로 결과를 감싸 반환하고, 호출한 쪽은 **미래에 채워질 결과를 담은 상자**를 즉시 받습니다.

두 `send()`를 연달아 부르면 두 작업이 **서로 다른 스레드에서 동시에** 시작됩니다. 그다음 `join()`으로 둘 다 끝나길 기다리므로 전체 시간은 2초 + 2초가 아니라 **약 2초**입니다.

```mermaid
gantt
    title 이메일·문자 발송 (동기 vs 병렬)
    dateFormat ss
    axisFormat %S초
    section 동기
    이메일        :a1, 00, 2s
    문자          :a2, after a1, 2s
    section @Async 병렬
    이메일 (async-1) :b1, 00, 2s
    문자 (async-2)   :b2, 00, 2s
```

[CompletableFuture 비교 글]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})에서 "JavaScript의 Promise와 메서드가 거의 일대일로 대응하지만, Java의 `join()`은 스레드를 실제로 멈춘다"고 정리했습니다. 여기서 `join()`은 요청 스레드를 2초 동안 멈춥니다. 대신 두 작업이 **동시에** 진행되므로 기다리는 시간이 절반이 됩니다. JavaScript의 `Promise.all`로 두 요청을 동시에 기다리는 것과 같은 효과입니다.

| 반환 타입 | 호출한 쪽이 받는 것 | 쓰는 경우 |
|----------|-------------------|----------|
| `void` | 아무것도 (즉시 리턴) | 결과가 필요 없는 작업 (알림, 로그) |
| `CompletableFuture<T>` | 나중에 결과가 채워질 상자 | 결과를 모으거나 이어서 처리 (`join`, `thenAccept`) |

### 3. 함정 1: void 비동기 메서드의 예외는 사라진다

```java
@Async
public void sendWithError(String to) {
    sleep(500);
    throw new IllegalStateException(to + " 에게 알림 발송 실패");
}
```

```http
POST /notifications/error?to=홍길동
→ 200 "요청 성공 (예외는 콘솔 로그에만 남는다.)"
```

> void 메서드의 예외는 호출한 쪽에 전달되지 않는다. (스프링이 로그로만 남긴다.) — 수업 주석

예외는 `async-N` 스레드에서 터집니다. 그 시점에 요청 스레드는 이미 응답을 마쳤으므로 예외를 받아 줄 호출자가 없습니다. Spring은 콘솔에 `Unexpected exception occurred invoking async method` 로그를 남길 뿐이고, 사용자는 성공 응답을 받습니다. [AFTER_COMMIT 리스너의 예외가 로그로만 남던 것]({{ site.baseurl }}{% post_url 2026-12-17-spring-transactional-event-listener %})과 같은 상황입니다.

| 반환 타입 | 예외가 나면 |
|----------|-----------|
| `void` | 호출한 쪽은 모름. `AsyncUncaughtExceptionHandler`가 처리 (기본은 로그) |
| `CompletableFuture<T>` | 상자가 **예외로 완료**됨. `join()` 시 예외, 또는 `exceptionally()`로 처리 |

실패를 알아야 하는 작업이라면 `CompletableFuture`를 반환하거나, `AsyncConfigurer`로 예외 처리기를 등록해 알림·기록을 남겨야 합니다. [재시도 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-retryable-scheduled-idempotency %})에서는 `exceptionally()`로 실패를 처리합니다.

### 4. 함정 2: 같은 클래스 안에서 부르면 동기로 실행된다

```java
/* [주의] self-invocation
 * 같은 클래스 안에서 this.sendAsync() 로 부르면 프록시를 거치지 않으므로 @Async 가 동작하지 않는다.
 * -> 요청 스레드에서 2초씩 두 번, 4초가 걸린다. (@Transactional 과 같은 이유) */
public void sendTwice(String to) {
    sendAsync(to);    // this.sendAsync() — 프록시를 거치지 않음
    sendAsync(to);
}
```

```http
POST /notifications/self-invocation?to=홍길동
→ self-invocation : 응답까지 약 4000ms   (요청 스레드에서 실행)
```

`@Async`도 프록시로 동작하므로, [`@Transactional`의 self-invocation 함정]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})과 똑같은 문제가 생깁니다. 바깥(컨트롤러)에서 들어온 호출은 프록시를 거치지만, 클래스 **안에서** `this.sendAsync()`로 부르면 프록시를 거치지 않아 그냥 일반 메서드처럼 실행됩니다. 해결책도 같습니다. 비동기로 실행할 메서드를 **다른 Bean으로 분리**합니다.

```mermaid
flowchart LR
    C[Controller] -->|"프록시 경유 ✓ 비동기"| P[NotificationService 프록시]
    P --> S[NotificationService]
    S -->|"this.sendAsync() ✗<br/>프록시를 거치지 않음 → 동기"| S
```

### 5. 스레드 풀: 무한히 쌓이지 않게

`@Async` 작업은 **스레드 풀**의 스레드가 실행합니다. 스레드를 요청마다 새로 만들면 생성 비용이 크고, 수천 개가 동시에 생기면 메모리가 부족해집니다. 그래서 정해진 수의 스레드를 미리 두고 재사용합니다. Spring Boot는 `ThreadPoolTaskExecutor`를 자동으로 만들어 주고, `application.yaml`로 크기를 정합니다.

```yaml
spring:
  task:
    execution:
      thread-name-prefix: async-
      pool:
        core-size: 2          # 기본으로 유지하는 스레드 수
        queue-capacity: 10    # 스레드가 모두 바쁠 때 대기할 수 있는 작업 수
        max-size: 4           # 큐가 찼을 때 늘릴 수 있는 최대 스레드 수
```

> 작업이 들어오면 : core-size까지 스레드 생성 → 큐(queue-capacity)에 대기 → 큐가 차면 max-size까지 스레드 추가 → 그래도 넘치면 거절(TaskRejectedException) — 수업 주석

```mermaid
flowchart TD
    T[새 작업] --> Q1{실행 중인 스레드 < core-size 2?}
    Q1 -->|예| R1[새 스레드에서 실행]
    Q1 -->|아니오| Q2{큐에 자리 있음? 10}
    Q2 -->|예| R2[큐에서 대기]
    Q2 -->|아니오| Q3{스레드 < max-size 4?}
    Q3 -->|예| R3[스레드 추가해 실행]
    Q3 -->|아니오| R4[거절<br/>TaskRejectedException]
```

순서에 주의해야 합니다. 큐가 **먼저** 차고, 그다음에 스레드가 `max-size`까지 늘어납니다. "바쁘면 바로 스레드를 늘린다"가 아닙니다.

실습은 한 번에 여러 건을 맡겨서 이 규칙을 확인했습니다.

```java
@PostMapping("/bulk")
public String bulk(@RequestParam int count) {
    int rejected = 0;
    for (int i = 1; i <= count; i++) {
        try {
            notificationService.sendAsync("수강생" + i);
        } catch (TaskRejectedException e) {
            rejected++;
        }
    }
    return count + "건 중 " + (count - rejected) + "건 접수, " + rejected + "건 거절";
}
```

| 요청 | 스레드 2개 | 큐 10 | 추가 스레드 (최대 4까지) | 거절 | 콘솔에 보이는 스레드 |
|------|:---------:|:----:|:----------------------:|:----:|------|
| `count=10` | 2건 실행 | 8건 대기 | — | 0 | `async-1`, `async-2`만 |
| `count=20` | 2건 실행 | 10건 대기 | 2건 실행 (스레드 4개) | **6건** | `async-1` ~ `async-4` |

20건이면 2(core) + 10(큐) + 2(추가 스레드) = 14건까지 받고, 나머지 6건은 거절됩니다. 거절되면 `sendAsync()` 호출에서 `TaskRejectedException`이 **요청 스레드로** 던져지므로 컨트롤러에서 잡을 수 있습니다.

> 설정하지 않으면 core 8개, 큐 무제한이다. (스레드는 늘지 않고 큐에 끝없이 쌓인다.) — 수업 주석

Spring Boot 공식 문서도 기본 스레드 풀이 core 8개로 시작한다고 설명합니다. 큐에 제한이 없으면 `max-size`에 도달할 일이 없어 스레드는 늘지 않고, 처리보다 빨리 작업이 들어오면 큐가 끝없이 커져 메모리를 차지합니다. 그래서 운영에서는 큐 크기를 정하고, 넘치는 작업을 어떻게 할지(거절, 호출한 스레드에서 실행 등) 정책을 정해 둡니다.

**스레드 풀을 정할 때 생각할 것**

| 항목 | 영향 |
|------|------|
| 스레드 수 | 많을수록 동시 처리 ↑, 대신 메모리·DB 커넥션 사용 ↑ |
| 큐 크기 | 클수록 순간적인 몰림을 버팀, 대신 대기 시간 ↑, 무제한이면 메모리 위험 |
| 거절 정책 | 넘치는 작업을 버릴지, 호출자가 직접 실행할지, 사용자에게 알릴지 |

비동기 작업이 DB를 쓴다면 스레드 수가 [DB 커넥션 풀 크기]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %})와도 맞물립니다. 스레드만 늘리면 커넥션을 얻으려고 기다리는 스레드가 늘어날 뿐입니다.

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- `@EnableAsync`로 기능을 켜고 `@Async`를 붙이면, 프록시가 호출을 가로채 스레드 풀에 맡기고 즉시 돌아옵니다. 요청 응답이 오래 걸리는 작업을 기다리지 않게 됩니다.
- 결과가 필요하면 `CompletableFuture<T>`를 반환합니다. 두 작업을 동시에 시작하고 `join()`으로 모으면 시간이 더해지지 않습니다.
- `void` 비동기 메서드의 예외는 호출한 쪽에 전달되지 않고 로그로만 남습니다.
- 같은 클래스 안에서 부르면(self-invocation) 프록시를 거치지 않아 동기로 실행됩니다. 다른 Bean으로 분리합니다.
- 스레드 풀은 core → 큐 → max → 거절 순으로 작업을 받습니다. 기본값은 큐가 무제한이므로, 큐 크기와 거절 처리를 정해 두는 것이 안전합니다.

## 더 학습하면 좋은 개념

- **`AsyncConfigurer`와 `AsyncUncaughtExceptionHandler`** — 비동기 스레드 풀과 `void` 메서드 예외 처리를 직접 설정하는 방법입니다.
- **`@Async("executorName")`** — 작업 종류별로 스레드 풀을 나눠, 한 종류의 작업이 몰려도 다른 작업이 밀리지 않게 하는 방법입니다.
- **가상 스레드(Java 21)와 `spring.threads.virtual.enabled`** — 스레드를 아주 가볍게 만들어 스레드 풀 크기 고민을 줄이는 방법입니다.
- **`@Async`와 `@TransactionalEventListener` 조합** — 커밋 후 리스너를 다른 스레드에서 실행하는 방법입니다. 비동기 스레드에는 원래 트랜잭션이 이어지지 않는다는 점에 주의합니다.
- **`ThreadLocal`과 비동기** — 요청 스레드에 묶인 정보(로그인 사용자, 트랜잭션)가 다른 스레드로 넘어가지 않는 문제와 `TaskDecorator`입니다.

## 참고 자료

- [Spring Framework Reference - Annotation Support for Scheduling and Asynchronous Execution](https://docs.spring.io/spring-framework/reference/integration/scheduling.html#scheduling-annotation-support)
- [Spring Framework API - @Async](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/scheduling/annotation/Async.html)
- [Spring Framework API - ThreadPoolTaskExecutor](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/scheduling/concurrent/ThreadPoolTaskExecutor.html)
- [Spring Boot Reference - Task Execution and Scheduling](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html)
- [Oracle - CompletableFuture (Java SE 21)](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CompletableFuture.html)
- [Oracle - ThreadPoolExecutor (Java SE 21)](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html)
