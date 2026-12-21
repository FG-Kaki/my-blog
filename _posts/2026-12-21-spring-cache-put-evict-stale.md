---
layout: post
title: "가격을 바꿨는데 목록은 옛날 가격 - Spring @CachePut·@CacheEvict로 캐시 갱신하기와 TTL 동안 남는 옛날 값"
date: 2026-12-21 09:20:00 +0900
categories: [Spring]
tags: [spring, cache, cacheput, cacheevict, consistency]
mermaid: true
---

## 들어가며 (Situation)

[앞 글]({{ site.baseurl }}{% post_url 2026-12-21-spring-cache-cacheable-caffeine %})에서 `@Cacheable`로 1초 걸리던 강좌 조회를 1ms 미만으로 줄였습니다. 그런데 캐시는 **DB의 복사본**입니다. 원본(DB)이 바뀌면 복사본은 어떻게 될까요? 수업 주석은 이 부분을 캐시에서 가장 중요한 지점으로 짚었습니다.

> 캐시는 적용하는 것도 중요하지만, 가장 신경써야 하는 부분은 어느 시점에 캐시를 갱신 / 파기할 것인지가 가장 중요한 부분이다. — 수업 주석

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2와 Caffeine을 사용했고, 설명은 Spring 공식 문서를 기준으로 했습니다. 로그와 결과는 수업 실습 시나리오(`http/cache.http`)의 주석을 바탕으로 정리했습니다.

## 문제 상황 (Task)

강사가 1번 강좌의 가격을 100,000원에서 110,000원으로 바꿨습니다.

```java
@Transactional
public CourseDTO changePrice(Long courseId, int price) {
    Course course = courseRepository.findById(courseId).orElseThrow();
    course.changePrice(price);          // 변경 감지로 UPDATE
    return CourseDTO.from(course);
}
```

DB는 110,000원이 됐지만, 캐시 처리를 하지 않으면

- "course" 캐시의 1번 강좌 상세에는 **100,000원**이 그대로 있습니다.
- "availableCourses" 캐시의 목록에도 1번 강좌가 **100,000원**으로 들어 있습니다.
- TTL(10초)이 끝날 때까지 수강생은 옛날 가격을 봅니다.

캐시와 DB가 서로 다른 값을 갖는 이 상태를 **캐시 불일치**라고 합니다.

## 해결 과정 (Action)

### 1. 수정할 때 캐시를 어떻게 할까: 갱신 vs 삭제

캐시가 옛날 값이 되지 않게 하는 방법은 두 가지입니다.

| 방법 | 어노테이션 | 동작 | 다음 조회 |
|------|----------|------|----------|
| **갱신(put)** | `@CachePut` | 메서드를 **항상 실행**하고 결과로 캐시를 **덮어씀** | 캐시 적중 (새 값) |
| **삭제(evict)** | `@CacheEvict` | 캐시를 **지움** | 캐시 미스 → DB 조회 후 다시 저장 |

> 해당 프로젝트에서는 코스 작성자가 코스 관련 데이터를 수정(PATCH, PUT)할 때 캐시를 갱신 / 파기할 것이다. — 수업 주석

### 2. 상세는 갱신, 목록은 삭제

```java
@Transactional
@Caching(
        // 해당 메서드가 실행되면 courseId 를 바탕으로 캐시를 PUT(갱신)
        put = @CachePut(value = "course", key = "#courseId"),
        // 해당 메서드가 실행되면 availableCourses 캐시 저장소의 값들을 전체 삭제
        evict = @CacheEvict(value = "availableCourses", allEntries = true)
)
public CourseDTO changePrice(Long courseId, int price) {
    Course course = courseRepository.findById(courseId).orElseThrow();
    course.changePrice(price);
    log.info("[강좌] 강좌 수정됨 - courseId={}, price={}", courseId, price);
    return CourseDTO.from(course);
}
```

| 어노테이션 | 역할 |
|----------|------|
| `@CachePut(value = "course", key = "#courseId")` | "course" 캐시의 1번을 **이 메서드의 반환값(새 DTO)**으로 덮어씀 |
| `@CacheEvict(value = "availableCourses", allEntries = true)` | "availableCourses" 캐시의 **모든 키**를 지움 |
| `@Caching` | 여러 캐시 어노테이션을 한 메서드에 함께 붙일 때 묶음 |

**왜 상세는 갱신하고 목록은 삭제할까?**

| 캐시 | 수정한 메서드가 새 값을 알고 있나 | 선택 |
|------|-------------------------------|------|
| `course` (1번 상세) | **예** — 반환값이 바로 수정된 1번 강좌 DTO | `@CachePut`으로 덮어쓰기 |
| `availableCourses` (목록) | **아니오** — 반환값은 강좌 하나뿐, 목록 전체는 다시 계산해야 앎 | `@CacheEvict`로 지우기 |

`@CachePut`은 **메서드의 반환값**을 캐시에 넣습니다. 상세 캐시는 반환값이 곧 새 값이라 그대로 넣으면 됩니다. 목록은 강좌 하나의 가격이 바뀌었을 뿐이지만, 목록에 들어 있는 그 강좌를 골라 바꾸는 것보다 **지우고 다음 조회 때 DB에서 다시 만드는** 편이 간단하고 정확합니다. 가격이 아니라 정원이나 상태가 바뀌었다면 목록에 들어가는 강좌 자체가 달라질 수도 있기 때문입니다.

`allEntries = true`는 그 캐시의 **모든 키**를 지웁니다. 목록 캐시는 키가 `SimpleKey.EMPTY` 하나뿐이지만, 검색 조건별로 목록을 캐시했다면 어떤 키에 이 강좌가 들어 있는지 알기 어렵기 때문에 통째로 지우는 것이 안전합니다.

### 3. 실습으로 확인: 로그와 cause

```http
### 5. 1번 강좌 상세 -> 1번 강좌만 캐시된다.
GET /courses/1

### 6. 강좌 수정하기
PATCH /courses/1/price?price=110000

### 7. 1번 상세 -> 로그 없이 새 가격 (CachePut 으로 넣어 둔 값)
GET /courses/1

### 8. 목록 -> 지워졌으므로 [DB 조회], 새 가격
GET /courses
```

[앞 글]({{ site.baseurl }}{% post_url 2026-12-21-spring-cache-cacheable-caffeine %})에서 설정한 Caffeine의 `removalListener`가 캐시가 지워지는 **이유**를 알려 줍니다.

```text
[강좌] 강좌 수정됨 - courseId=1, price=110000
[캐시 삭제] key=1, cause=REPLACED               ← @CachePut 이 1번 상세를 새 값으로 덮어씀
[캐시 삭제] key=SimpleKey [], cause=EXPLICIT     ← @CacheEvict 가 목록을 지움
```

| cause | 원인 |
|-------|------|
| `REPLACED` | `@CachePut`이 기존 값을 새 값으로 덮어씀 |
| `EXPLICIT` | `@CacheEvict`로 명시적으로 지움 |
| `EXPIRED` | TTL 만료 |
| `SIZE` | 최대 개수 초과로 밀려남 |

> 5번 이후 10초가 지나 1번 상세가 이미 만료되었다면 REPLACED 대신 새로 저장만 된다. — 수업 실습 주석

덮어쓸 기존 값이 없으면 "교체"가 아니라 새로 저장이므로 `REPLACED` 로그가 찍히지 않습니다.

```mermaid
sequenceDiagram
    participant A as 강사
    participant S as CourseService 프록시
    participant DB as DB
    participant CC as course 캐시
    participant LC as availableCourses 캐시
    A->>S: PATCH /courses/1/price?price=110000
    S->>DB: 가격 UPDATE (메서드는 항상 실행)
    S->>CC: @CachePut → 1번 = 110000 (REPLACED)
    S->>LC: @CacheEvict → 전체 삭제 (EXPLICIT)
    Note over CC: 다음 상세 조회 → 적중, 새 가격
    Note over LC: 다음 목록 조회 → 미스, DB 에서 새로 만듦
```

### 4. @Cacheable과 @CachePut의 차이

둘 다 "캐시에 값을 넣는다"는 점은 같아서 헷갈리기 쉽습니다.

| 비교 | `@Cacheable` | `@CachePut` |
|------|-------------|-------------|
| 캐시에 값이 있으면 | 메서드 **실행 안 함**, 캐시 값 반환 | 메서드 **항상 실행** |
| 결과를 캐시에 | 미스일 때 저장 | 항상 덮어씀 |
| 쓰는 곳 | 조회 | 수정 |

`@CachePut`을 조회 메서드에 붙이면 매번 DB를 조회하므로 캐시의 의미가 없습니다. 반대로 수정 메서드에 `@Cacheable`을 붙이면 캐시에 값이 있을 때 **수정이 실행되지 않는** 사고가 납니다. 같은 메서드에 둘을 함께 쓰지 않는 것도 같은 이유입니다.

### 5. 캐시가 모르는 변경: TTL 동안은 옛날 값

수업의 마지막 실습은 애플리케이션을 거치지 않고 **DB를 직접** 바꿔 보는 것이었습니다.

```sql
-- MySQL 에서 직접 실행
UPDATE tbl_course SET price = 99000 WHERE course_id = 2;
```

```http
### 9. 목록을 바로 조회하면 옛날 가격(150000),
###    cause=EXPIRED 가 찍힌 뒤(10초) 조회하면 새 가격
GET /courses
```

`@CacheEvict`는 `changePrice()`라는 **메서드가 호출될 때** 동작합니다. DB를 직접 바꾸거나, 다른 서버·배치 작업이 바꾸면 캐시는 그 사실을 전혀 모릅니다. 이때 옛날 값을 정리해 주는 마지막 안전장치가 **TTL**입니다. 10초가 지나 만료되면 다음 조회에서 DB의 새 값을 읽습니다.

```mermaid
flowchart LR
    A["DB 직접 UPDATE<br/>(99,000원)"] -.->|캐시는 모름| C["캐시: 150,000원"]
    C -->|TTL 10초 동안| O[옛날 값 응답]
    C -->|만료 EXPIRED| M[다음 조회 미스]
    M --> N["DB 에서 99,000원"]
```

그래서 TTL은 "데이터가 바뀐 뒤 **최대 얼마 동안 옛날 값을 보여 줘도 되는가**"를 정하는 값이기도 합니다.

| 데이터 | 옛날 값을 허용할 수 있는 시간 | TTL |
|--------|--------------------------|-----|
| 카테고리 목록 | 몇 시간 | 길게 |
| 강좌 목록·가격 | 몇 초 ~ 몇 분 | 짧게 + 수정 시 evict |
| 남은 좌석·재고 | 거의 없음 | 캐시하지 않거나 매우 짧게 |

[비동기 재시도 글]({{ site.baseurl }}{% post_url 2026-12-18-spring-retryable-scheduled-idempotency %})에서 "즉시 처리(재시도)가 실패하면 나중에 보정(스케줄러)"했던 것처럼, 캐시도 "수정할 때 즉시 갱신(`@CachePut`/`@CacheEvict`)"과 "놓친 변경은 TTL로 보정"을 함께 씁니다.

### 6. 실무에서 더 챙길 것

수업은 서버 한 대의 로컬 캐시(Caffeine)로 개념을 익혔습니다. 실제 서비스라면 아래도 고려해야 합니다. 공식 문서와 일반적인 설계 원칙을 근거로 정리했고, 직접 재현하지는 않았습니다.

| 상황 | 문제 | 대응 |
|------|------|------|
| 서버가 여러 대 | 서버마다 자기 메모리에 캐시 → A 서버에서 evict 해도 B 서버 캐시는 옛날 값 | Redis 같은 **공유 캐시**, 또는 서버 간 무효화 메시지 |
| 트랜잭션 롤백 | `@CachePut`이 넣은 새 값이 DB 롤백 후에도 캐시에 남을 수 있음 | 캐시 갱신을 커밋 이후로 미루기 ([`@TransactionalEventListener`]({{ site.baseurl }}{% post_url 2026-12-17-spring-transactional-event-listener %})로 커밋 후 evict 등) |
| 같은 클래스 안의 호출 | 프록시를 거치지 않아 캐시 어노테이션 무시 (self-invocation) | 다른 Bean으로 분리 |
| 캐시에 넣은 객체 수정 | 로컬 캐시는 참조를 보관 → 꺼낸 쪽이 바꾸면 캐시 값도 바뀜 | 불변 DTO(`record`) 저장 |

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- 캐시는 DB의 복사본이라, 원본이 바뀌면 갱신하거나 지워야 합니다. 어느 시점에 갱신·삭제할지가 캐시 설계의 핵심입니다.
- `@CachePut`은 메서드를 항상 실행하고 반환값으로 캐시를 덮어쓰며, `@CacheEvict`는 캐시를 지웁니다(`allEntries = true`면 전체). 여러 개는 `@Caching`으로 묶습니다.
- 수정 메서드가 새 값을 알고 있는 상세 캐시는 갱신하고, 다시 계산해야 하는 목록 캐시는 삭제했습니다.
- Caffeine `removalListener`의 `cause`(`REPLACED`, `EXPLICIT`, `EXPIRED`, `SIZE`)로 캐시가 지워진 이유를 확인할 수 있습니다.
- 애플리케이션을 거치지 않은 변경은 캐시가 모르므로 TTL 동안 옛날 값이 보입니다. TTL은 옛날 값을 허용할 최대 시간이기도 합니다.

## 더 학습하면 좋은 개념

- **캐시 전략(Cache-Aside, Write-Through, Write-Behind)** — 캐시와 DB에 언제, 어떤 순서로 쓰고 읽을지에 대한 대표적인 패턴들입니다. 이번 실습은 Cache-Aside에 해당합니다.
- **Redis 캐시(`spring-boot-starter-data-redis`)** — 여러 서버가 함께 쓰는 공유 캐시로, Spring 캐시 추상화 덕분에 어노테이션은 그대로 두고 저장소만 바꿀 수 있습니다.
- **트랜잭션과 캐시 동기화(`TransactionAwareCacheManagerProxy`)** — 캐시 put·evict를 트랜잭션 커밋 이후로 미루는 Spring의 기능입니다.
- **CQRS와 Read Model** — 보드의 "수강 가능 강좌 목록" 같은 조회 전용 모델을 쓰기 모델과 분리하는 설계입니다.
- **이벤트 기반 캐시 무효화** — [Spring 이벤트]({{ site.baseurl }}{% post_url 2026-12-17-spring-event-listener-publish %})로 "강좌 수정됨"을 발행하고, 리스너가 관련 캐시를 지우게 하는 방법입니다.

## 참고 자료

- [Spring Framework Reference - Declarative Annotation-based Caching (@CachePut, @CacheEvict, @Caching)](https://docs.spring.io/spring-framework/reference/integration/cache/annotations.html)
- [Spring Framework Reference - Cache Abstraction](https://docs.spring.io/spring-framework/reference/integration/cache.html)
- [Spring Framework API - TransactionAwareCacheManagerProxy](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/cache/transaction/TransactionAwareCacheManagerProxy.html)
- [Spring Boot Reference - Caching](https://docs.spring.io/spring-boot/reference/io/caching.html)
- [Caffeine Wiki - Removal](https://github.com/ben-manes/caffeine/wiki/Removal)
