---
layout: post
title: "1초 걸리던 조회가 1ms로 - Spring @Cacheable과 Caffeine 캐시, TTL과 최대 개수 설정"
date: 2026-12-21 09:10:00 +0900
categories: [Spring]
tags: [spring, cache, cacheable, caffeine, ttl]
mermaid: true
---

## 들어가며 (Situation)

`15_Spring-Async-Event`의 마지막 모듈(`module03-cache`)은 **캐시**입니다. [이벤트]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-coupling-problem %})와 [비동기]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-basic-thread-pool %})가 "결합을 끊고", "기다리지 않는" 방법이었다면, 캐시는 "**같은 일을 반복하지 않는**" 방법입니다. 이벤트 스토밍 보드의 Read Model **"수강 가능 강좌 목록"**을 캐시로 빠르게 만들었습니다.

이 주제는 2편으로 정리합니다.

1. `@Cacheable`과 Caffeine 설정 (이 글)
2. [데이터가 바뀌면? `@CachePut`, `@CacheEvict`와 옛날 값 문제]({{ site.baseurl }}{% post_url 2026-12-21-spring-cache-put-evict-stale %})

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2와 Caffeine을 사용했고, 설명은 Spring 공식 문서와 Caffeine 문서를 기준으로 했습니다. 응답 시간과 로그는 수업 실습 시나리오(`http/cache.http`)의 주석을 바탕으로 정리했으며, 실제 수치는 환경마다 다릅니다. DB 접속 정보는 생략했습니다.

## 문제 상황 (Task)

수강생은 신청할 강좌를 고를 때 "수강 가능 강좌 목록"을 봅니다.

```java
@Query("select c from Course c where c.status = 'OPEN' and c.enrolledCount < c.capacity")
List<Course> findAvailableCourses();
```

공개(`OPEN`)됐고 정원이 남은 강좌만 고르는 [JPQL]({{ site.baseurl }}{% post_url 2026-11-04-spring-data-jpa-query-method-native-query %})입니다. 실습 DB는 데이터가 몇 건뿐이라 금방 끝나므로, 수업 코드는 실무의 무거운 쿼리(여러 테이블 조인, 집계, 외부 API 호출)를 흉내 내려고 조회마다 1초를 기다리게 했습니다.

```java
/* 실무의 무거운 쿼리를 흉내 내려고 1초 기다린다. */
private void slowQuery() {
    Thread.sleep(1000);   // (InterruptedException 처리 생략)
}
```

- 수강 신청 기간에는 수많은 수강생이 같은 목록을 반복해서 봅니다. 매번 1초짜리 쿼리를 DB에 보내야 할까요?
- 목록은 **자주 읽히지만 가끔 바뀝니다.** 방금 조회한 결과를 다시 쓸 수는 없을까요?

## 해결 과정 (Action)

### 1. 캐시: 계산한 결과를 저장해 두고 다시 쓰기

**캐시(cache)**는 비용이 큰 작업의 결과를 빠른 저장소(여기서는 서버 메모리)에 보관했다가, 같은 요청이 오면 다시 계산하지 않고 꺼내 주는 것입니다.

```mermaid
flowchart LR
    R[조회 요청] --> Q{캐시에 있나?}
    Q -->|있음: 캐시 적중 hit| H["메모리에서 즉시 반환<br/>(1ms 미만)"]
    Q -->|없음: 캐시 미스 miss| D["DB 조회 (1초)"]
    D --> S[결과를 캐시에 저장]
    S --> H2[반환]
```

| 용어 | 의미 | 실습에서 확인하는 법 |
|------|------|------------------|
| **캐시 적중(hit)** | 캐시에 값이 있어 그대로 돌려줌 | `[DB 조회]` 로그와 SQL이 **안 찍힘** |
| **캐시 미스(miss)** | 캐시에 없어 원래 작업 실행 후 저장 | `[DB 조회]` 로그와 SQL이 **찍힘** |

**무엇을 캐시할까?**

> 캐시는 무작위로 적용하는 것이 아닌, 시스템 요구사항에 맞추어 캐시 적용 대상 후보를 선정하는 것이 중요하다. — 수업 주석

| 캐시하기 좋은 데이터 | 캐시하기 나쁜 데이터 |
|-------------------|------------------|
| **자주 읽고 가끔 바뀜** (강좌 목록, 카테고리, 인기 게시글) | 자주 바뀜 (실시간 재고, 잔액) |
| 조회 비용이 큼 (조인·집계·외부 API) | 조회가 이미 빠름 |
| 조금 옛날 값이어도 괜찮음 | 항상 정확해야 함 (결제 금액) |
| 여러 사용자가 같은 값을 봄 | 사용자마다 다름 (결과를 재사용할 수 없음) |

수강 가능 강좌 목록은 신청 기간에 집중적으로 읽히고, 강좌 정보는 강사가 가끔 수정하므로 좋은 후보입니다.

### 2. 캐시 켜기: @EnableCaching과 저장소

```groovy
implementation 'org.springframework.boot:spring-boot-starter-cache'
implementation 'com.github.ben-manes.caffeine:caffeine'
```

```java
@Configuration
@EnableCaching      // @Cacheable, @CachePut, @CacheEvict 를 동작하게 한다.
public class CacheConfig { ... }
```

Spring의 캐시는 **추상화**입니다. 코드에서는 `@Cacheable` 같은 어노테이션만 쓰고, 실제로 값을 어디에 저장할지는 `CacheManager`가 정합니다. [JPA가 표준이고 Hibernate가 구현체]({{ site.baseurl }}{% post_url 2026-11-02-jdbc-problems-why-jpa-orm %})였던 것과 같은 구조입니다.

| 클래스패스에 있는 것 | Spring Boot가 고르는 저장소 | 특징 |
|-------------------|-----------------------|------|
| 아무 캐시 라이브러리 없음 | `ConcurrentMapCacheManager` | `ConcurrentHashMap` 기반, **만료 기능 없음** |
| **Caffeine** | `CaffeineCacheManager` | 만료 시간(TTL), 최대 개수 설정 가능 |
| Redis 등 | 해당 CacheManager | 서버 밖 공유 저장소 |

기본 저장소는 값을 한 번 넣으면 서버가 재시작될 때까지 지우지 않아서, 데이터가 바뀌어도 옛날 값이 영원히 남고 메모리가 계속 늘어납니다. 그래서 만료와 크기 제한이 있는 **Caffeine**을 추가했습니다.

### 3. @Cacheable: 있으면 꺼내고, 없으면 실행 후 저장

```java
@Transactional(readOnly = true)
@Cacheable("availableCourses")
public List<CourseDTO> findAvailableCourses() {
    log.info("[DB 조회] 수강 가능 강좌 목록");
    slowQuery();
    return courseRepository.findAvailableCourses().stream().map(CourseDTO::from).toList();
}
```

> 캐시에 값이 있으면 메서드를 실행하지 않고 캐시의 값을 돌려준다. 없으면 메서드를 실행하고 결과를 캐시에 저장한다. — 수업 주석

`"availableCourses"`는 **캐시 이름**(캐시 저장소 하나)입니다. 그 안에 **키 → 값**으로 결과가 저장됩니다. 키는 메서드의 매개변수로 만들어지는데, 이 메서드는 매개변수가 없으므로 키가 `SimpleKey.EMPTY` 하나뿐입니다. 값은 메서드의 반환값(`List<CourseDTO>`)입니다.

```http
### 1. 첫 조회 -> [DB 조회], [응답 시간] 약 1000 ms   (캐시 미스)
GET /courses

### 2. 10초 안에 한 번 더 -> [DB 조회] 없음, [응답 시간] 1 ms 미만   (캐시 적중)
GET /courses
```

**어떻게 동작할까: 역시 프록시**

```mermaid
sequenceDiagram
    participant C as CourseController
    participant P as CourseService 프록시
    participant Cache as Caffeine 캐시
    participant S as 실제 CourseService
    C->>P: findAvailableCourses()
    P->>Cache: "availableCourses" [SimpleKey.EMPTY] 있나?
    alt 캐시 적중
        Cache-->>P: 저장된 List
        P-->>C: 메서드 실행 없이 반환
    else 캐시 미스
        P->>S: 실제 메서드 실행 (DB 조회 1초)
        S-->>P: List
        P->>Cache: 저장
        P-->>C: 반환
    end
```

[`@Transactional`]({{ site.baseurl }}{% post_url 2026-11-03-spring-transactional-rollback-propagation %}), [`@Async`]({{ site.baseurl }}{% post_url 2026-12-18-spring-async-basic-thread-pool %})와 마찬가지로 `@Cacheable`도 **프록시**가 메서드 호출을 가로챕니다. 캐시 적중이면 실제 메서드는 **아예 실행되지 않습니다.** 그래서 메서드 안의 `[DB 조회]` 로그도, SQL도 찍히지 않습니다. 같은 클래스 안에서 부르면 프록시를 거치지 않아 캐시가 동작하지 않는 self-invocation 함정도 똑같이 적용됩니다.

**응답 시간은 프록시 바깥에서 잰다**

```java
@GetMapping
public List<CourseDTO> availableCourses() {
    return measure("수강 가능 강좌 목록", courseService::findAvailableCourses);
}

private <T> T measure(String name, Supplier<T> call) {
    long start = System.nanoTime();
    T result = call.get();
    log.info("[응답 시간] {} : {} ms", name, String.format("%.3f", (System.nanoTime() - start) / 1_000_000.0));
    return result;
}
```

> 캐시 적중이면 프록시가 서비스 메서드를 실행하지 않고 바로 값을 돌려준다. 서비스 메서드 안에서 시간을 재면 캐시 적중일 때는 아무것도 찍히지 않는다. 그래서 프록시 바깥(컨트롤러)에서 "서비스 호출 전체"의 시간을 잰다. — 수업 주석

`measure`는 [함수형 인터페이스]({{ site.baseurl }}{% post_url 2026-11-17-javascript-vs-java-function-arrow-higher-order %}) `Supplier<T>`로 "실행할 코드"를 받아 앞뒤로 시간을 잽니다. `courseService::findAvailableCourses`는 메서드 참조입니다.

### 4. 캐시 키: 매개변수마다 따로 저장

```java
/* key : 파라미터로 캐시 키를 정한다. 강좌마다 따로 저장된다. ("course" 캐시의 1, 2, 3 ...) */
@Transactional(readOnly = true)
@Cacheable(value = "course", key = "#courseId")
public CourseDTO findCourse(Long courseId) {
    log.info("[DB 조회] 강좌 - courseId={}", courseId);
    slowQuery();
    return CourseDTO.from(courseRepository.findById(courseId).orElseThrow());
}
```

```http
GET /courses/1    → [DB 조회] (1번 미스, 저장)
GET /courses/1    → 로그 없음 (1번 적중)
GET /courses/2    → [DB 조회] (2번은 처음이라 미스)
```

`key = "#courseId"`는 SpEL로 매개변수 `courseId`의 값을 키로 씁니다([이벤트 condition 글]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-listener-publish %})의 `#event.amount`와 같은 문법). "course" 캐시 안에 `1 → 1번 강좌`, `2 → 2번 강좌`처럼 따로 저장됩니다. 매개변수가 하나면 `key`를 생략해도 그 값이 키가 되지만, 명시하면 의도가 분명해집니다.

| 캐시 이름 | 키 | 값 |
|----------|-----|-----|
| `availableCourses` | `SimpleKey.EMPTY` | 수강 가능 강좌 목록 |
| `course` | `1`, `2`, `3` … | 강좌 하나 |

**목록과 상세를 함께 캐시하는 이유**

수업 주석은 이 설계를 **사용자의 요청 흐름을 예측**한 것이라고 설명합니다.

> 사용자의 요청 흐름을 예측. ex) 인기 게시글 top 10 → 인기 게시글 상세 조회. 단순 인기 게시글만 캐싱해 두는 것이 아닌, 인기 게시글 상세도 캐싱을 적용시켜 둔다. — 수업 주석

목록을 본 사용자는 그 안의 강좌 상세를 이어서 볼 가능성이 높습니다. 수업에서는 이를 공간적 지역성이라는 용어로 소개했습니다. 캐시 설계에서는 흔히 두 가지 **참조 지역성**을 이야기합니다.

| 지역성 | 의미 | 캐시 설계에서 |
|--------|------|-------------|
| 시간 지역성 | 최근에 읽은 데이터는 곧 다시 읽힌다 | 한 번 조회한 목록을 잠시 보관 |
| 공간 지역성 | 읽은 데이터와 가까운(관련된) 데이터가 이어서 읽힌다 | 목록 → 그 안의 상세까지 대비 |

### 5. 캐시에는 엔티티가 아니라 DTO를

```java
/* 캐시에는 엔티티가 아니라 DTO 를 저장한다.
 * - 엔티티는 값이 바뀔 수 있는 객체이다. 캐시에서 꺼낸 엔티티를 누군가 수정하면 캐시 안의 값까지 바뀐다.
 * - record 는 불변 객체이므로 여러 요청이 함께 꺼내 써도 안전하다. */
public record CourseDTO(Long courseId, String title, int price, int capacity, int enrolledCount, Course.Status status) {

    public static CourseDTO from(Course course) { ... }
}
```

Caffeine 같은 로컬 캐시는 값을 복사하지 않고 **객체 참조를 그대로** 보관합니다. 엔티티를 캐시에 넣으면 여러 요청이 **같은 객체**를 꺼내 쓰게 되고, 한 요청이 `setPrice()`로 바꾸면 캐시 속 값까지 바뀝니다([참조 공유 글]({{ site.baseurl }}{% post_url 2026-11-18-javascript-spread-destructuring-copy %})의 문제와 같습니다). 게다가 엔티티는 [영속성 컨텍스트]({{ site.baseurl }}{% post_url 2026-11-02-jpa-entity-lifecycle-flush-merge %})와 연결된 객체라서 트랜잭션 밖에서 다루기도 위험합니다. 불변 `record` DTO를 저장하면 꺼낸 쪽이 값을 바꿀 수 없어 안전합니다.

### 6. Caffeine 설정: TTL, 최대 개수, 삭제 로그

```java
@Bean
public Caffeine<Object, Object> caffeine() {
    return Caffeine.newBuilder()
            .maximumSize(100)                           // 최대 100개. 넘으면 오래 안 쓴 것부터 지운다. (cause=SIZE)
            .expireAfterWrite(Duration.ofSeconds(10))   // TTL : 저장하고 10초가 지나면 만료 (cause=EXPIRED)
            .scheduler(Scheduler.systemScheduler())     // 만료 시간이 되는 순간 바로 지운다.
            .removalListener((key, value, cause) ->
                    log.info("[캐시 삭제] key={}, cause={}", key, cause));
}
```

Spring Boot는 이 `Caffeine` Bean의 설정으로 모든 캐시(`availableCourses`, `course`)를 만듭니다.

| 설정 | 의미 |
|------|------|
| `maximumSize(100)` | 캐시 하나에 최대 100개. 넘으면 덜 쓰인 것부터 지움 (`cause=SIZE`) |
| `expireAfterWrite(10초)` | **저장한 뒤** 10초가 지나면 만료 (`cause=EXPIRED`) |
| `scheduler(...)` | 만료 시각에 바로 정리. 없으면 다음에 캐시를 쓸 때 정리 |
| `removalListener` | 값이 지워질 때마다 실행. `cause`로 이유 확인 |

**TTL: 캐시 값의 수명**

**TTL(Time To Live)**은 캐시에 저장된 값이 살아 있는 시간입니다. 기준에 따라 두 가지가 있습니다.

| 설정 | 만료 기준 | 특징 |
|------|----------|------|
| `expireAfterWrite` | **저장한 뒤** 일정 시간 | 아무리 자주 읽어도 정해진 시간 뒤에는 DB를 다시 봄 |
| `expireAfterAccess` | **마지막으로 읽은 뒤** 일정 시간 | 계속 읽히는 값은 만료되지 않아 옛날 값이 오래 남을 수 있음 |

> TTL이 짧으면 DB 조회가 늘고, 길면 DB와 다른 옛날 값이 오래 보인다. 데이터가 얼마나 자주 바뀌는지 보고 정한다. — 수업 주석

```http
### 4. 조회 후 10초를 기다린다.
###    -> 요청하지 않아도 콘솔에 [캐시 삭제] key=SimpleKey [], cause=EXPIRED 가 찍힌다.
###    -> 그 뒤에 조회하면 다시 [DB 조회], [응답 시간] 약 1000 ms
GET /courses
```

`scheduler`를 넣었기 때문에 요청이 없어도 10초가 되는 순간 `[캐시 삭제] ... cause=EXPIRED` 로그가 찍힙니다. Caffeine은 원래 만료된 값을 **다음에 캐시를 사용할 때** 정리하는데, 수업에서는 만료 시점을 눈으로 확인하려고 스케줄러를 붙였습니다.

**yaml로도 설정할 수 있지만**

```yaml
# 이 값이 있으면 CacheConfig 의 설정(캐시 삭제 로그)이 무시된다.
# spring:
#   cache:
#     caffeine:
#       spec: maximumSize=100,expireAfterWrite=10s
```

간단한 설정은 `spring.cache.caffeine.spec`으로도 되지만, `removalListener`처럼 코드가 필요한 설정은 Bean으로 해야 합니다. 둘 다 있으면 spec이 우선해 Bean 설정이 무시되므로 하나만 씁니다.

### 7. 얼마나 빨라졌나: StopWatch로 비교

```java
@GetMapping("/compare")
public String compare() {
    courseService.clearAvailableCourses();          // 미스부터 재기 위해 목록 캐시를 비움

    StopWatch stopWatch = new StopWatch("수강 가능 강좌 목록");
    stopWatch.start("1회차 - 캐시 미스 (DB 조회)");
    courseService.findAvailableCourses();
    stopWatch.stop();
    stopWatch.start("2회차 - 캐시 적중");
    courseService.findAvailableCourses();
    stopWatch.stop();

    double miss = stopWatch.getTaskInfo()[0].getTime(TimeUnit.MILLISECONDS);
    double hit = stopWatch.getTaskInfo()[1].getTime(TimeUnit.MILLISECONDS);
    String result = String.format("캐시 미스 %.3f ms -> 캐시 적중 %.3f ms : %.2f%% 감소 (%.0f배 빠름)",
            miss, hit, (miss - hit) / miss * 100, miss / hit);

    log.info("\n{}", stopWatch.prettyPrint(TimeUnit.MILLISECONDS));
    return result;
}
```

`StopWatch`는 Spring이 제공하는 시간 측정 도구로, 작업(task)마다 걸린 시간과 비율을 표로 보여 줍니다. 1회차는 캐시 미스라 1초가 넘고, 2회차는 메모리에서 꺼내므로 1ms 미만입니다. 감소율은 99%를 넘고, 배수로는 수천 배 빨라집니다. 정확한 값은 실행할 때마다 다르지만, **DB 조회를 아예 하지 않는다**는 것이 차이의 핵심입니다.

| 구분 | 시간 (대략) | DB 조회 |
|------|-----------|:------:|
| 캐시 미스 | 약 1,000 ms | O |
| 캐시 적중 | 1 ms 미만 | X |

DB 부하도 같이 줄어듭니다. 수강생 1,000명이 10초 안에 같은 목록을 보면, 캐시 없이는 1,000번의 쿼리가 나가지만 캐시가 있으면 10초에 1번입니다.

## 결과 (Result)

정량 지표(수업 시나리오 기준)는 다음과 같습니다.

| 지표 | 캐시 미스 | 캐시 적중 |
|------|----------|----------|
| 수강 가능 강좌 목록 응답 시간 | 약 1,000 ms | 1 ms 미만 |
| DB 쿼리 | 매 요청 | TTL(10초)마다 1번 |

그 밖에 아래를 정리했습니다.

- 캐시는 비용이 큰 결과를 메모리에 두고 다시 쓰는 것이며, 자주 읽고 가끔 바뀌는 데이터가 좋은 대상입니다.
- `@EnableCaching`으로 켜고, 저장소는 클래스패스에 따라 정해집니다. 기본 저장소는 만료가 없으므로 Caffeine으로 TTL과 최대 개수를 정했습니다.
- `@Cacheable("이름")`은 프록시가 캐시를 먼저 확인해, 적중이면 메서드를 실행하지 않습니다. 키는 매개변수(`key = "#courseId"`)로 정합니다.
- 캐시에는 변경 가능한 엔티티 대신 불변 DTO(`record`)를 저장합니다.
- TTL은 `expireAfterWrite`(저장 기준)와 `expireAfterAccess`(마지막 읽기 기준)가 있으며, 짧으면 DB 조회가 늘고 길면 옛날 값이 오래 보입니다.

## 더 학습하면 좋은 개념

- **`@Cacheable`의 `condition`, `unless`** — 특정 조건일 때만 캐시하거나, 결과가 비어 있으면 저장하지 않는 방법입니다.
- **캐시 스탬피드(Cache Stampede)** — TTL이 끝나는 순간 많은 요청이 동시에 DB로 몰리는 문제와 대응(`sync = true`, 만료 시간 분산)입니다.
- **Caffeine의 Window TinyLFU** — `maximumSize`를 넘을 때 무엇을 지울지 정하는 Caffeine의 교체 알고리즘입니다.
- **캐시 적중률(hit ratio) 측정** — Caffeine `recordStats()`와 Actuator 메트릭으로 캐시가 실제로 얼마나 효과가 있는지 보는 방법입니다.
- **HTTP 캐싱** — 서버 메모리가 아니라 브라우저·CDN에서 응답을 캐시하는 `Cache-Control`, `ETag`입니다.

## 참고 자료

- [Spring Framework Reference - Cache Abstraction](https://docs.spring.io/spring-framework/reference/integration/cache.html)
- [Spring Framework Reference - Declarative Annotation-based Caching](https://docs.spring.io/spring-framework/reference/integration/cache/annotations.html)
- [Spring Boot Reference - Caching](https://docs.spring.io/spring-boot/reference/io/caching.html)
- [Caffeine Wiki - Eviction](https://github.com/ben-manes/caffeine/wiki/Eviction)
- [Caffeine Wiki - Removal](https://github.com/ben-manes/caffeine/wiki/Removal)
- [Spring Framework API - StopWatch](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/util/StopWatch.html)
