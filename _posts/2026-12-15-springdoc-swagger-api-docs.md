---
layout: post
title: "코드가 곧 API 명세서 - springdoc으로 Swagger UI 띄우고 @Operation·@ApiResponse·@Schema로 문서 채우기"
date: 2026-12-15 09:30:00 +0900
categories: [Spring]
tags: [spring-boot, swagger, springdoc, openapi, rest-api]
mermaid: true
---

## 들어가며 (Situation)

[ResponseEntity 글]({{ site.baseurl }}{% post_url 2026-12-15-spring-responseentity-crud %})에서 예매 API 다섯 개를 만들었습니다. API는 혼자 쓰는 것이 아니라 프론트엔드, 앱, 기획자, QA가 함께 씁니다. 이번 실습의 마지막 부분은 이 API의 **명세서**를 코드에서 자동으로 만드는 **springdoc(Swagger UI)**입니다.

> 실제 서비스에서 겪은 문제가 아니라, 수업 실습을 정리한 글입니다. Spring Boot 4.2와 springdoc-openapi 3.2를 사용했고, 설명은 springdoc·Swagger 공식 문서를 기준으로 했습니다. 프로젝트를 직접 실행해 화면을 캡처하지는 않았습니다.

## 문제 상황 (Task)

[REST 설계 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})과 [ResponseEntity 글]({{ site.baseurl }}{% post_url 2026-12-15-spring-responseentity-crud %})에서 정리한 약속들이 있습니다.

- 어떤 URI에 어떤 메서드로 요청하는지
- 요청 JSON의 key 이름은 무엇인지 (`@RequestBody`는 key가 다르면 조용히 `null`)
- 성공·실패마다 어떤 상태 코드가 오는지 (200, 201, 204, 404, 409)
- 응답 JSON은 어떤 모양인지

이 약속을 워드나 엑셀 문서로 따로 관리하면, 코드를 고친 뒤 문서를 고치는 것을 잊는 순간 **문서와 실제 API가 달라집니다.** 프론트 개발자는 틀린 문서를 믿고 개발하게 됩니다. 그리고 API를 시험해 보려면 Postman 같은 도구를 따로 써야 합니다.

## 해결 과정 (Action)

### 1. OpenAPI, Swagger, springdoc

| 이름 | 정체 |
|------|------|
| **OpenAPI** | REST API를 설명하는 **표준 명세 형식**(JSON/YAML). 어떤 경로·메서드·파라미터·응답이 있는지 기계가 읽을 수 있게 적음 |
| **Swagger UI** | OpenAPI 문서를 읽어 **웹 화면**으로 보여 주고, 화면에서 바로 요청을 보내 볼 수 있게 하는 도구 |
| **springdoc-openapi** | Spring 컨트롤러 코드를 분석해 **OpenAPI 문서를 자동 생성**하고 Swagger UI를 띄워 주는 라이브러리 |

```mermaid
flowchart LR
    A["컨트롤러 코드<br/>@GetMapping, @RequestBody<br/>+ @Operation 등"] -->|springdoc 이 분석| B["OpenAPI 문서<br/>/v3/api-docs (JSON)"]
    B -->|Swagger UI 가 읽음| C["웹 명세서<br/>/swagger-ui/index.html"]
    C -->|Try it out| D[실제 API 호출]
```

명세서가 **코드에서 만들어지므로**, 코드를 바꾸면 명세서도 함께 바뀝니다. 문서와 API가 어긋날 일이 크게 줄어듭니다.

### 2. 의존성과 설정

```groovy
dependencies {
    implementation 'org.springframework.boot:spring-boot-starter-webmvc'
    implementation 'org.springdoc:springdoc-openapi-starter-webmvc-ui:3.2.1'
    ...
}
```

`springdoc-openapi-starter-webmvc-ui` 하나로 OpenAPI 문서 생성과 Swagger UI가 함께 들어옵니다. 프로젝트를 실행하고 브라우저에서 아래 주소로 들어가면 명세서가 보입니다.

| 주소 | 내용 |
|------|------|
| `http://localhost:8080/swagger-ui/index.html` | Swagger UI 화면 |
| `http://localhost:8080/v3/api-docs` | 자동 생성된 OpenAPI 문서 (JSON) |

**문서 전체 정보: OpenAPI Bean**

```java
@Configuration
public class SwaggerConfig implements WebMvcConfigurer {

    @Bean
    public OpenAPI openAPI() {
        return new OpenAPI()
                .components(new Components())
                .info(apiInfo());
    }

    private Info apiInfo() {
        return new Info()
                .title("예매 API 명세서")
                .description("기획자 , QA , 프론트 , 백엔드 개발자들이 확인하는 명세서")
                .version("v.1.0.0");
    }
}
```

`OpenAPI` 객체를 [Bean으로 등록]({{ site.baseurl }}{% post_url 2026-10-26-spring-ioc-container-bean %})하면 명세서 맨 위에 제목·설명·버전이 표시됩니다. 설명 문구 그대로, 이 문서는 백엔드 개발자만이 아니라 **기획자, QA, 프론트 개발자가 함께 보는** 문서입니다. [미니 프로젝트의 PRD]({{ site.baseurl }}{% post_url 2026-11-04-jpa-mini-project-prd-policy-design %})가 "무엇을 만들지"의 약속이었다면, API 명세서는 "어떻게 주고받을지"의 약속입니다.

**Swagger UI 화면 설정 (application.yaml)**

```yaml
springdoc:
  swagger-ui:
    doc-expansion: list               # 처음엔 API 목록만 펼쳐서 보여준다
    filter: true                      # 상단 검색창 (API 이름으로 필터)
    display-request-duration: true    # Try it out 실행 시 응답 시간 표시
    default-models-expand-depth: 1    # 하단 Schemas 는 접어둔다
    default-model-expand-depth: 2     # 응답 예시의 모델은 2단계까지 펼친다
```

API가 많아지면 화면이 길어지므로, 처음에는 목록만 보이게 하고(`doc-expansion: list`) 검색창(`filter`)을 켜 두었습니다.

### 3. 어노테이션 없이도 문서가 만들어진다

springdoc은 아무 어노테이션을 붙이지 않아도 다음을 자동으로 읽어 냅니다.

| 코드 | 명세서에 나타나는 것 |
|------|-------------------|
| `@GetMapping("/reservations")` 등 | 경로와 HTTP 메서드 |
| `@PathVariable int reservationNo` | 경로 파라미터 이름과 타입 |
| `@RequestBody ReservationDTO` | 요청 바디의 JSON 모양 (DTO 필드) |
| 반환 타입 `ResponseEntity<ResponseMessage>` | 응답 바디의 JSON 모양 |

하지만 자동으로는 "이 API가 무엇을 하는지", "어떤 경우에 404·409가 오는지", "각 필드가 무슨 뜻인지"를 알 수 없습니다. 그 설명을 어노테이션으로 채웁니다.

### 4. @Tag와 @Operation: API 묶음과 설명

```java
@RestController
@RequestMapping("/entity")
@Tag(name = "예매 도메인 API", description = "예매 관련 CRUD API 모음")
public class ResponseController {

    @Operation(summary = "예매 목록 전체 조회",
               description = "모든 예매 내역을 조회한다. 좌석 배치도 페이지에 활용된다.")
    @GetMapping("/reservations")
    public ResponseEntity<ResponseMessage> findAll() { ... }
}
```

| 어노테이션 | 붙이는 곳 | 명세서에서 |
|-----------|----------|-----------|
| `@Tag(name, description)` | 컨트롤러 클래스 | API들을 묶는 **그룹 제목** |
| `@Operation(summary, description)` | 메서드 | API 한 줄 요약과 상세 설명 |
| `@Parameter(description, example)` | 파라미터 | 파라미터 설명과 예시 값 |

```java
public ResponseEntity<ResponseMessage> findReservationByNo(
        @Parameter(description = "예매 번호", example = "1") @PathVariable int reservationNo) { ... }
```

`example = "1"`을 주면 Swagger UI에서 "Try it out"을 누를 때 입력칸에 1이 미리 채워집니다.

### 5. @ApiResponses: 상태 코드별 응답 약속

```java
@Operation(summary = "예매하기",
           description = "좌석을 예매한다. 성공 시 Location 헤더에 생성된 예매의 주소를 담아 응답한다.")
@ApiResponses(value = {
        @ApiResponse(responseCode = "201", description = "예매 성공 (Location 헤더 참고)",
                     content = @Content(schema = @Schema(hidden = true))),
        @ApiResponse(responseCode = "409", description = "이미 예매된 좌석",
                     content = @Content(schema = @Schema(implementation = ResponseMessage.class))),
        @ApiResponse(responseCode = "500", description = "서버 내부 오류",
                     content = @Content(schema = @Schema(hidden = true)))
})
@PostMapping("/reservations")
public ResponseEntity<?> reserve(@RequestBody ReservationDTO newReservation) { ... }
```

> 해당 API를 호출했을 때 응답할 수 있는 케이스를 작성해 둔다. — 수업 주석

[REST 설계 글]({{ site.baseurl }}{% post_url 2026-12-15-rest-api-design-status-code %})에서 정한 "성공은 201, 이미 팔린 좌석은 409"라는 약속이 명세서에 그대로 표시됩니다. 프론트 개발자는 이 표를 보고 `if (res.status === 409)` 분기를 미리 준비할 수 있습니다.

| 속성 | 의미 |
|------|------|
| `responseCode` | 상태 코드 |
| `description` | 그 코드가 오는 경우 |
| `content = @Content(schema = @Schema(implementation = X.class))` | 그때 바디의 모양은 `X` |
| `@Schema(hidden = true)` | 바디가 없음 (201, 204, 500) |

**`ResponseEntity<?>`일 때 특히 필요하다.** [ResponseEntity 글]({{ site.baseurl }}{% post_url 2026-12-15-spring-responseentity-crud %})에서 바디 타입이 경우마다 달라 `ResponseEntity<?>`를 썼는데, 그러면 springdoc은 반환 타입만 보고는 응답 모양을 알 수 없습니다. `@ApiResponse`로 "409일 때는 `ResponseMessage`, 201일 때는 바디 없음"을 직접 알려 줘야 명세서가 정확해집니다.

다섯 API에 정의한 응답 케이스는 다음과 같습니다.

| API | 200 | 201 | 204 | 404 | 409 | 500 |
|-----|:---:|:---:|:---:|:---:|:---:|:---:|
| 예매 목록 조회 | O | | | | | O |
| 예매 상세 조회 | O | | | O | | O |
| 예매하기 | | O | | | O | O |
| 좌석 변경 | O | | | O | O | O |
| 예매 취소 | | | O | O | | O |

### 6. @Schema: DTO 필드 설명과 읽기 전용

```java
@Schema(description = "예매 정보")
public class ReservationDTO {

    @Schema(description = "예매 번호 (서버에서 자동 부여)", example = "1",
            accessMode = Schema.AccessMode.READ_ONLY)
    private int no;

    @Schema(description = "좌석 번호", example = "A-1")
    private String seat;

    @Schema(description = "예매자 이름", example = "김다온")
    private String name;

    @Schema(description = "비회원 예매 확인용 비밀번호", example = "1111")
    private String pwd;

    @Schema(description = "예매 시각 (서버에서 자동 기록)", example = "2026-12-14T20:00:00",
            accessMode = Schema.AccessMode.READ_ONLY)
    private LocalDateTime reservedAt;
}
```

| 속성 | 의미 |
|------|------|
| `description` | 필드 설명 (명세서의 Schemas에 표시) |
| `example` | 예시 값 (요청·응답 예시 JSON에 사용) |
| `accessMode = READ_ONLY` | **응답에만 나오는 값**. 요청 예시에서는 빠짐 |

`no`(예매 번호)와 `reservedAt`(예매 시각)은 [서버가 정하는 값]({{ site.baseurl }}{% post_url 2026-12-15-spring-responseentity-crud %})이라 클라이언트가 보내도 덮어씁니다. `READ_ONLY`로 표시하면 Swagger UI의 "예매하기" 요청 예시에는 `seat`, `name`, `pwd`만 나와서, 프론트 개발자가 "무엇을 보내야 하는지"를 헷갈리지 않습니다. `@RequestBody`의 **key 이름 약속**이 바로 이 Schema로 문서화됩니다.

공통 응답 템플릿에도 설명을 달았습니다.

```java
@Schema(description = "공통 응답 템플릿")
public class ResponseMessage {
    @Schema(description = "HTTP 상태 코드 (응답 상태 코드와 동일)")
    private int httpStatusCode;
    @Schema(description = "응답 메시지 (성공/실패 사유)")
    private String message;
    @Schema(description = "응답 데이터 (실패 시 null)")
    private Map<String, Object> data;
}
```

### 7. Try it out: 명세서에서 바로 호출

Swagger UI의 각 API를 펼치고 **Try it out → Execute**를 누르면, 화면에서 실제로 요청이 나가고 상태 코드·응답 헤더·바디가 표시됩니다. 설정에서 `display-request-duration: true`를 켰으므로 응답 시간도 보입니다.

| 확인해 볼 것 | 기대 결과 |
|-------------|----------|
| 상세 조회에 `999` 입력 | 404 + `"999번 예매 내역은 존재하지 않습니다."` |
| 예매하기에 `"seat": "A-1"` | 409 + `"A-1 좌석은 이미 예매되었습니다."` |
| 예매하기에 빈 좌석 | 201 + 응답 헤더 `location: /entity/reservations/5` |
| 예매 취소 후 같은 번호 다시 취소 | 처음 204, 두 번째 404 |

브라우저 주소창으로는 GET만 보낼 수 있어서, POST·PUT·DELETE는 지금까지 [fetch]({{ site.baseurl }}{% post_url 2026-11-20-javascript-promise-async-await-fetch %})나 별도 도구가 필요했습니다. Swagger UI가 있으면 명세서를 읽던 그 화면에서 바로 시험할 수 있어, QA나 프론트 개발자도 백엔드 개발자 없이 API를 확인할 수 있습니다.

### 8. 주의할 점

- **운영 환경 노출**: Swagger UI는 모든 API 목록과 호출 기능을 보여 주므로, 운영 서버에서는 끄거나(`springdoc.swagger-ui.enabled=false`, `springdoc.api-docs.enabled=false`) 접근을 막는 것이 일반적입니다.
- **어노테이션도 코드다**: `@ApiResponse`에 적은 상태 코드와 실제 코드가 반환하는 상태 코드가 다르면, 그 부분은 여전히 문서와 실제가 어긋납니다. 응답 코드를 바꿀 때 어노테이션도 함께 고쳐야 합니다.
- **민감 정보**: 명세서의 응답 예시에 `pwd`가 보이는 것처럼, 응답에 비밀번호가 포함된 설계는 문서에서도 드러납니다([ResponseEntity 글]({{ site.baseurl }}{% post_url 2026-12-15-spring-responseentity-crud %})의 응답 DTO 분리 참고).

## 결과 (Result)

정량 지표는 없고, 아래를 정리했습니다.

- OpenAPI는 API 명세 표준 형식, Swagger UI는 그 문서를 보여 주고 호출해 볼 수 있는 화면, springdoc은 Spring 코드에서 OpenAPI 문서를 자동으로 만드는 라이브러리입니다.
- `springdoc-openapi-starter-webmvc-ui` 의존성만으로 `/swagger-ui/index.html`과 `/v3/api-docs`가 생기고, `OpenAPI` Bean으로 문서 제목·설명·버전을, `application.yaml`로 화면 동작을 정합니다.
- 경로·메서드·파라미터·바디 모양은 자동으로 읽히고, `@Tag`·`@Operation`·`@Parameter`로 설명을, `@ApiResponses`로 상태 코드별 응답을, `@Schema`로 필드 설명과 읽기 전용 여부를 채웁니다.
- `ResponseEntity<?>`처럼 응답 타입이 하나로 정해지지 않으면 `@ApiResponse`로 응답 모양을 직접 알려 줘야 합니다.
- 명세서가 코드에서 만들어져 문서와 API가 어긋날 위험이 줄고, Try it out으로 명세서에서 바로 API를 시험할 수 있습니다. 운영 환경에서는 노출을 막습니다.

## 더 학습하면 좋은 개념

- **API 우선(API-first) 개발** — 코드보다 OpenAPI 명세를 먼저 작성하고 그것으로 서버·클라이언트 코드를 생성하는 방식입니다.
- **OpenAPI로 프론트 코드 생성** — 명세서에서 TypeScript 타입과 API 호출 함수를 자동 생성해, [TypeScript 타입]({{ site.baseurl }}{% post_url 2026-11-30-typescript-alias-union-generic %})과 백엔드 DTO를 맞추는 방법입니다.
- **springdoc 그룹(`GroupedOpenApi`)** — API가 많을 때 도메인별로 명세서를 나누는 방법입니다.
- **인증이 필요한 API 문서화(`@SecurityScheme`)** — JWT 같은 토큰을 Swagger UI에서 입력해 호출하는 방법입니다.
- **Spring REST Docs** — 테스트 코드를 통과한 요청·응답만으로 문서를 만들어, 문서의 정확성을 테스트로 보장하는 다른 접근입니다.

## 참고 자료

- [springdoc-openapi 공식 문서](https://springdoc.org/)
- [springdoc-openapi - Properties](https://springdoc.org/#properties)
- [Swagger - OpenAPI Specification](https://swagger.io/specification/)
- [Swagger UI - Configuration](https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/)
- [swagger-core - Annotations](https://github.com/swagger-api/swagger-core/wiki/Swagger-2.X---Annotations)
- [OpenAPI Initiative](https://www.openapis.org/)
