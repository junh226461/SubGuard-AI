// ==========================================
// SubGuard AI 2.0
// Gemini API Retry & Fault Tolerance Engine
// ==========================================

// ==========================================
// 1. 기본 설정
// ==========================================

const DEFAULT_MAX_RETRIES = 2;

const DEFAULT_BASE_DELAY_MS = 2000;

const DEFAULT_MAX_DELAY_MS = 10000;

const DEFAULT_JITTER_MS = 1000;

const DEFAULT_TOTAL_TIMEOUT_MS = 350000;

// ==========================================
// 2. 오류 유형 정의
// ==========================================

export type GeminiErrorCategory =
  | "SERVICE_UNAVAILABLE"
  | "BAD_GATEWAY"
  | "GATEWAY_TIMEOUT"
  | "INTERNAL_SERVER_ERROR"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "RATE_LIMIT"
  | "AUTHENTICATION_ERROR"
  | "INVALID_REQUEST"
  | "CANCELLED"
  | "UNKNOWN";

// ==========================================
// 3. 오류 분석 결과
// ==========================================

export type GeminiErrorInfo = {
  status: number | null;
  category: GeminiErrorCategory;
  retryable: boolean;
  message: string;
};

// ==========================================
// 4. 재시도 기록
// ==========================================

export type GeminiRetryLog = {
  operation: string;

  attempt: number;

  max_attempts: number;

  status:
    | "RETRYING"
    | "RECOVERED"
    | "FAILED";

  error_category: GeminiErrorCategory | null;

  http_status: number | null;

  delay_ms: number;

  elapsed_ms: number;

  message: string;

  created_at: string;
};

// ==========================================
// 5. 재시도 설정
// ==========================================

export type GeminiRetryOptions = {
  operationName?: string;

  maxRetries?: number;

  baseDelayMs?: number;

  maxDelayMs?: number;

  jitterMs?: number;

  totalTimeoutMs?: number;

  deadlineAt?: number;

  signal?: AbortSignal;

  onLog?: (log: GeminiRetryLog) => void;
};

// ==========================================
// 6. 재시도 실행 결과
// ==========================================

export type GeminiRetryResult<T> = {
  data: T;

  attempts: number;

  retryCount: number;

  recovered: boolean;

  elapsedMs: number;

  logs: GeminiRetryLog[];
};

// ==========================================
// 7. Gemini API 전용 오류 클래스
// ==========================================

export class GeminiRetryError extends Error {
  public readonly status: number;

  public readonly category: GeminiErrorCategory;

  public readonly attempts: number;

  public readonly logs: GeminiRetryLog[];

  constructor(
    message: string,
    status: number,
    category: GeminiErrorCategory,
    attempts: number,
    logs: GeminiRetryLog[]
  ) {
    super(message);

    this.name = "GeminiRetryError";

    this.status = status;

    this.category = category;

    this.attempts = attempts;

    this.logs = [...logs];
  }
}

// ==========================================
// 8. 오류 객체 안전 변환
// ==========================================

function toRecord(
  value: unknown
): Record<string, unknown> {
  if (
    typeof value === "object" &&
    value !== null
  ) {
    return value as Record<string, unknown>;
  }

  return {};
}

// ==========================================
// 9. HTTP 상태 코드 추출
// ==========================================

function extractStatus(
  error: unknown
): number | null {
  const candidate = toRecord(error);

  const response = toRecord(
    candidate.response
  );

  const cause = toRecord(
    candidate.cause
  );

  const nestedError = toRecord(
    candidate.error
  );

  const possibleStatuses = [
    candidate.status,

    candidate.statusCode,

    candidate.code,

    response.status,

    cause.status,

    nestedError.code,
  ];

  for (const value of possibleStatuses) {
    if (
      typeof value !== "number" &&
      typeof value !== "string"
    ) {
      continue;
    }

    const status = Number(value);

    if (
      Number.isInteger(status) &&
      status >= 400 &&
      status <= 599
    ) {
      return status;
    }
  }

  const message =
    typeof candidate.message === "string"
      ? candidate.message
      : typeof error === "string"
      ? error
      : "";

  // Gemini SDK의 JSON 형태 오류 메시지 처리

  try {
    const parsed = JSON.parse(message);

    const parsedRecord = toRecord(parsed);

    const parsedError = toRecord(
      parsedRecord.error
    );

    const status = Number(
      parsedError.code ??
      parsedRecord.status ??
      parsedRecord.code
    );

    if (
      Number.isInteger(status) &&
      status >= 400 &&
      status <= 599
    ) {
      return status;
    }
  } catch {
    // 일반 문자열 오류 메시지인 경우 계속 진행
  }

  const statusMatch = message.match(
    /(?:HTTP\s+|status(?:\s+code)?\s*[:=]?\s*|code["']?\s*[:=]\s*)([45]\d{2})\b/i
  );

  if (statusMatch) {
    return Number(statusMatch[1]);
  }

  return null;
}

// ==========================================
// 10. 오류 메시지 추출
// ==========================================

function extractMessage(
  error: unknown
): string {
  if (typeof error === "string") {
    return error;
  }

  const candidate = toRecord(error);

  const cause = toRecord(candidate.cause);

  const message =
    typeof candidate.message === "string"
      ? candidate.message
      : "";

  const causeMessage =
    typeof cause.message === "string"
      ? cause.message
      : "";

  const causeCode =
    typeof cause.code === "string"
      ? cause.code
      : "";

  const name =
    typeof candidate.name === "string"
      ? candidate.name
      : "";

  return [
    name,
    message,
    causeMessage,
    causeCode,
  ]
    .filter(Boolean)
    .join(" ");
}

// ==========================================
// 11. 오류 유형 분류
// ==========================================

export function classifyGeminiError(
  error: unknown
): GeminiErrorInfo {
  const status = extractStatus(error);

  const message = extractMessage(error);

  // API 사용량 및 요청 제한
  // 무료 API 할당량 문제일 수 있으므로
  // 자동 재시도하지 않음

  if (
    status === 429 ||
    /RESOURCE_EXHAUSTED|rate limit|quota exceeded/i.test(
      message
    )
  ) {
    return {
      status: 429,

      category: "RATE_LIMIT",

      retryable: false,

      message:
        "Gemini API 사용량 또는 요청 제한에 도달했습니다.",
    };
  }

  // 인증 오류

  if (
    status === 401 ||
    status === 403 ||
    /UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_INVALID/i.test(
      message
    )
  ) {
    return {
      status: status ?? 403,

      category: "AUTHENTICATION_ERROR",

      retryable: false,

      message:
        "Gemini API 인증 또는 접근 권한을 확인해주세요.",
    };
  }

  // 잘못된 요청

  if (
    status === 400 ||
    status === 404 ||
    status === 422 ||
    /INVALID_ARGUMENT|NOT_FOUND/i.test(
      message
    )
  ) {
    return {
      status: status ?? 400,

      category: "INVALID_REQUEST",

      retryable: false,

      message:
        "Gemini API 요청 형식 또는 모델 설정이 올바르지 않습니다.",
    };
  }

  // 서버 과부하

  if (
    status === 503 ||
    /UNAVAILABLE|high demand|overloaded/i.test(
      message
    )
  ) {
    return {
      status: 503,

      category: "SERVICE_UNAVAILABLE",

      retryable: true,

      message:
        "Gemini API 서버가 일시적으로 과부하 상태입니다.",
    };
  }

  // 게이트웨이 오류

  if (status === 502) {
    return {
      status: 502,

      category: "BAD_GATEWAY",

      retryable: true,

      message:
        "Gemini API 게이트웨이 연결 오류가 발생했습니다.",
    };
  }

  // 게이트웨이 시간 초과

  if (
    status === 504 ||
    /DEADLINE_EXCEEDED/i.test(message)
  ) {
    return {
      status: 504,

      category: "GATEWAY_TIMEOUT",

      retryable: true,

      message:
        "Gemini API 응답 제한 시간이 초과되었습니다.",
    };
  }

  // 서버 내부 오류

  if (status === 500) {
    return {
      status: 500,

      category: "INTERNAL_SERVER_ERROR",

      retryable: true,

      message:
        "Gemini API 내부 서버 오류가 발생했습니다.",
    };
  }

  // 요청 취소

  if (
    /AbortError|ABORT_ERR|request aborted/i.test(
      message
    )
  ) {
    return {
      status: 499,

      category: "CANCELLED",

      retryable: false,

      message:
        "Gemini API 요청이 취소되었습니다.",
    };
  }

  // 응답 시간 초과

  if (
    status === 408 ||
    /TimeoutError|ETIMEDOUT|timeout|timed out/i.test(
      message
    )
  ) {
    return {
      status: 504,

      category: "TIMEOUT",

      retryable: true,

      message:
        "Gemini API 응답 시간이 초과되었습니다.",
    };
  }

  // 일시적인 네트워크 연결 오류

  if (
    /ECONNRESET|ECONNREFUSED|EAI_AGAIN|EPIPE|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|fetch failed|network error|socket hang up/i.test(
      message
    )
  ) {
    return {
      status: 503,

      category: "NETWORK_ERROR",

      retryable: true,

      message:
        "Gemini API 네트워크 연결 오류가 발생했습니다.",
    };
  }

  // 분류되지 않은 오류

  return {
    status,

    category: "UNKNOWN",

    retryable: false,

    message:
      "Gemini API 실행 중 알 수 없는 오류가 발생했습니다.",
  };
}

// ==========================================
// 12. 설정값 검증
// ==========================================

function normalizeInteger(
  value: number | undefined,

  fallback: number,

  minimum: number,

  maximum: number
): number {
  if (
    value === undefined ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    return fallback;
  }

  return value;
}

// ==========================================
// 13. Exponential Backoff + Jitter
// ==========================================

export function calculateRetryDelay(
  retryNumber: number,

  baseDelayMs: number =
    DEFAULT_BASE_DELAY_MS,

  maxDelayMs: number =
    DEFAULT_MAX_DELAY_MS,

  jitterMs: number =
    DEFAULT_JITTER_MS
): number {
  const safeRetryNumber =
    normalizeInteger(
      retryNumber,
      1,
      1,
      10
    );

  const safeBaseDelay =
    normalizeInteger(
      baseDelayMs,
      DEFAULT_BASE_DELAY_MS,
      0,
      60000
    );

  const safeMaxDelay =
    normalizeInteger(
      maxDelayMs,
      DEFAULT_MAX_DELAY_MS,
      0,
      120000
    );

  const safeJitter =
    normalizeInteger(
      jitterMs,
      DEFAULT_JITTER_MS,
      0,
      10000
    );

  const exponentialDelay =
    safeBaseDelay *
    Math.pow(
      2,
      safeRetryNumber - 1
    );

  const jitter =
    Math.floor(
      Math.random() *
      (safeJitter + 1)
    );

  return Math.min(
    safeMaxDelay,
    exponentialDelay + jitter
  );
}

// ==========================================
// 14. 취소 가능한 대기 함수
// ==========================================

function sleep(
  milliseconds: number,

  signal?: AbortSignal
): Promise<void> {
  return new Promise(
    (resolve, reject) => {
      if (signal?.aborted) {
        const error = new Error(
          "Request aborted"
        );

        error.name = "AbortError";

        reject(error);

        return;
      }

      const onAbort = () => {
        clearTimeout(timer);

        signal?.removeEventListener(
          "abort",
          onAbort
        );

        const error = new Error(
          "Request aborted"
        );

        error.name = "AbortError";

        reject(error);
      };

      const timer = setTimeout(
        () => {
          signal?.removeEventListener(
            "abort",
            onAbort
          );

          resolve();
        },

        milliseconds
      );

      signal?.addEventListener(
        "abort",

        onAbort,

        { once: true }
      );
    }
  );
}

// ==========================================
// 15. 실행 시간 및 요청 취소 제어
// ==========================================

async function executeWithinDeadline<T>(
  operation: (
    signal: AbortSignal
  ) => Promise<T>,

  deadlineAt: number,

  externalSignal?: AbortSignal
): Promise<T> {
  const remainingTime =
    deadlineAt - Date.now();

  if (remainingTime <= 0) {
    const error = new Error(
      "Total execution timeout"
    );

    error.name = "TimeoutError";

    throw error;
  }

  if (externalSignal?.aborted) {
    const error = new Error(
      "Request aborted"
    );

    error.name = "AbortError";

    throw error;
  }

  const controller =
    new AbortController();

  let timer:
    ReturnType<typeof setTimeout>;

  let onAbort:
    (() => void) | undefined;

  const interruption =
    new Promise<never>(
      (_, reject) => {
        timer = setTimeout(
          () => {
            const error = new Error(
              "Total execution timeout"
            );

            error.name = "TimeoutError";

            reject(error);

            controller.abort();
          },

          remainingTime
        );

        onAbort = () => {
          const error = new Error(
            "Request aborted"
          );

          error.name = "AbortError";

          reject(error);

          controller.abort();
        };

        externalSignal?.addEventListener(
          "abort",

          onAbort,

          { once: true }
        );
      }
    );

  try {
    return await Promise.race([
      interruption,

      Promise.resolve().then(
        () => operation(
          controller.signal
        )
      ),
    ]);
  } finally {
    clearTimeout(timer!);

    if (onAbort) {
      externalSignal?.removeEventListener(
        "abort",

        onAbort
      );
    }
  }
}

// ==========================================
// 16. 기본 재시도 로그 출력
// ==========================================

function printRetryLog(
  log: GeminiRetryLog
): void {
  const prefix =
    `[Gemini Retry] [${log.operation}]`;

  if (log.status === "RETRYING") {
    console.warn(
      `${prefix} 요청 실패`
    );

    console.warn(
      `${prefix} 오류 유형: ${log.error_category}`
    );

    console.warn(
      `${prefix} HTTP 상태: ${log.http_status ?? "UNKNOWN"}`
    );

    console.warn(
      `${prefix} ${log.delay_ms}ms 후 자동 재시도`
    );

    console.warn(
      `${prefix} 다음 요청: ${log.attempt + 1}/${log.max_attempts}`
    );

    return;
  }

  if (log.status === "RECOVERED") {
    console.log(
      `${prefix} API 장애 복구 성공`
    );

    console.log(
      `${prefix} 총 요청 시도: ${log.attempt}회`
    );

    console.log(
      `${prefix} 기존 Agent 작업을 계속 진행합니다.`
    );

    return;
  }

  console.error(
    `${prefix} 최종 요청 실패`
  );

  console.error(
    `${prefix} 오류 유형: ${log.error_category}`
  );

  console.error(
    `${prefix} HTTP 상태: ${log.http_status ?? "UNKNOWN"}`
  );

  console.error(
    `${prefix} ${log.message}`
  );
}

// ==========================================
// 17. Gemini API 자동 재시도 엔진
// ==========================================

export async function executeGeminiWithRetry<T>(
  operation: (
    signal: AbortSignal
  ) => Promise<T>,

  options: GeminiRetryOptions = {}
): Promise<GeminiRetryResult<T>> {
  const startedAt = Date.now();

  const operationName =
    options.operationName ??
    "generateContent";

  const maxRetries =
    normalizeInteger(
      options.maxRetries,

      DEFAULT_MAX_RETRIES,

      0,

      5
    );

  const baseDelayMs =
    normalizeInteger(
      options.baseDelayMs,

      DEFAULT_BASE_DELAY_MS,

      0,

      60000
    );

  const maxDelayMs =
    normalizeInteger(
      options.maxDelayMs,

      DEFAULT_MAX_DELAY_MS,

      0,

      120000
    );

  const jitterMs =
    normalizeInteger(
      options.jitterMs,

      DEFAULT_JITTER_MS,

      0,

      10000
    );

  const totalTimeoutMs =
    normalizeInteger(
      options.totalTimeoutMs,

      DEFAULT_TOTAL_TIMEOUT_MS,

      1,

      600000
    );

  const localDeadline =
    startedAt + totalTimeoutMs;

  const deadlineAt =
    typeof options.deadlineAt === "number" &&
    Number.isFinite(options.deadlineAt)
      ? Math.min(
          localDeadline,

          options.deadlineAt
        )
      : localDeadline;

  const maxAttempts =
    maxRetries + 1;

  const logs: GeminiRetryLog[] = [];

  let attempts = 0;

  // ========================================
  // 17-1. 실행 기록 저장
  // ========================================

  function addLog(
    status: GeminiRetryLog["status"],

    errorInfo: GeminiErrorInfo | null,

    delayMs: number,

    message: string
  ): void {
    const log: GeminiRetryLog = {
      operation: operationName,

      attempt: attempts,

      max_attempts: maxAttempts,

      status,

      error_category:
        errorInfo?.category ?? null,

      http_status:
        errorInfo?.status ?? null,

      delay_ms: delayMs,

      elapsed_ms:
        Date.now() - startedAt,

      message,

      created_at:
        new Date().toISOString(),
    };

    logs.push(log);

    printRetryLog(log);

    try {
      options.onLog?.(log);
    } catch {
      console.warn(
        "[Gemini Retry] 외부 로그 처리 중 오류가 발생했습니다."
      );
    }
  }

  // ========================================
  // 17-2. 최종 오류 반환
  // ========================================

  function fail(
    errorInfo: GeminiErrorInfo,

    message: string
  ): never {
    addLog(
      "FAILED",

      errorInfo,

      0,

      message
    );

    throw new GeminiRetryError(
      message,

      errorInfo.status ?? 502,

      errorInfo.category,

      attempts,

      logs
    );
  }

  // ========================================
  // 17-3. 자동 재시도 반복문
  // ========================================

  while (attempts < maxAttempts) {
    if (options.signal?.aborted) {
      fail(
        {
          status: 499,

          category: "CANCELLED",

          retryable: false,

          message: "요청 취소",
        },

        "AI Agent 요청이 취소되었습니다."
      );
    }

    if (Date.now() >= deadlineAt) {
      fail(
        {
          status: 504,

          category: "TIMEOUT",

          retryable: false,

          message: "전체 실행 시간 초과",
        },

        "AI Agent의 전체 실행 제한 시간이 초과되었습니다."
      );
    }

    attempts++;

    console.log(
      `[Gemini Retry] [${operationName}] 요청 ${attempts}/${maxAttempts}`
    );

    try {
      const data =
        await executeWithinDeadline(
          operation,

          deadlineAt,

          options.signal
        );

      const retryCount =
        attempts - 1;

      const recovered =
        retryCount > 0;

      if (recovered) {
        addLog(
          "RECOVERED",

          null,

          0,

          "자동 재시도를 통해 Gemini API 연결을 복구했습니다."
        );
      }

      return {
        data,

        attempts,

        retryCount,

        recovered,

        elapsedMs:
          Date.now() - startedAt,

        logs: [...logs],
      };
    } catch (error) {
      const errorInfo =
        classifyGeminiError(error);

      // 외부 요청 취소 확인

      if (options.signal?.aborted) {
        fail(
          {
            status: 499,

            category: "CANCELLED",

            retryable: false,

            message: "요청 취소",
          },

          "AI Agent 요청이 취소되었습니다."
        );
      }

      // 전체 제한 시간 확인

      if (Date.now() >= deadlineAt) {
        fail(
          {
            status: 504,

            category: "TIMEOUT",

            retryable: false,

            message: "전체 실행 시간 초과",
          },

          "AI Agent의 전체 실행 제한 시간이 초과되었습니다."
        );
      }

      // 재시도할 수 없는 오류

      if (!errorInfo.retryable) {
        fail(
          errorInfo,

          errorInfo.message
        );
      }

      // 최대 재시도 횟수 도달

      if (attempts >= maxAttempts) {
        fail(
          errorInfo,

          `${errorInfo.message} 최대 재시도 횟수에 도달했습니다. 잠시 후 다시 실행해주세요.`
        );
      }

      // Exponential Backoff 계산

      const delayMs =
        calculateRetryDelay(
          attempts,

          baseDelayMs,

          maxDelayMs,

          jitterMs
        );

      const remainingTime =
        deadlineAt - Date.now();

      // 대기 시간 이후 추가 실행이 불가능한 경우

      if (remainingTime <= delayMs) {
        fail(
          {
            status: 504,

            category: "TIMEOUT",

            retryable: false,

            message: "재시도 가능 시간 부족",
          },

          "남은 실행 시간이 부족하여 추가 재시도를 중단했습니다."
        );
      }

      addLog(
        "RETRYING",

        errorInfo,

        delayMs,

        errorInfo.message
      );

      try {
        await sleep(
          delayMs,

          options.signal
        );
      } catch {
        fail(
          {
            status: 499,

            category: "CANCELLED",

            retryable: false,

            message: "재시도 대기 취소",
          },

          "API 재시도 대기 중 요청이 취소되었습니다."
        );
      }
    }
  }

  // 예상하지 못한 반복문 종료 방지

  return fail(
    {
      status: 502,

      category: "UNKNOWN",

      retryable: false,

      message: "재시도 엔진 실행 종료",
    },

    "Gemini API 요청을 완료하지 못했습니다."
  );
}