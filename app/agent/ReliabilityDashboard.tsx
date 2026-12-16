"use client";

import type {
  GeminiRetryLog,
  GeminiErrorCategory,
} from "../../lib/geminiRetry";

// ==========================================
// SubGuard AI 2.0
// API Reliability Dashboard
// ==========================================

// ==========================================
// 1. API 안정성 데이터 타입
// ==========================================

export type ReliabilityResult = {
  logical_api_calls: number;

  total_api_attempts: number;

  retry_count: number;

  recovered_api_calls: number;

  failed_api_calls: number;

  recovery_occurred: boolean;

  max_retries_per_call: number;

  total_timeout_ms: number;

  elapsed_ms: number;

  logs: GeminiRetryLog[];
};

type ReliabilityDashboardProps = {
  result: ReliabilityResult | null;
};

type MetricCardProps = {
  title: string;

  value: string;

  description: string;

  color?: string;
};

// ==========================================
// 2. 숫자 및 시간 변환
// ==========================================

function formatNumber(
  value: number
): string {
  return value.toLocaleString("ko-KR");
}

function formatDuration(
  milliseconds: number
): string {
  const seconds = milliseconds / 1000;

  if (seconds < 60) {
    return `${seconds.toFixed(2)}초`;
  }

  const minutes = Math.floor(
    seconds / 60
  );

  const remainingSeconds =
    seconds % 60;

  return `${minutes}분 ${remainingSeconds.toFixed(1)}초`;
}

function formatDate(
  value: string
): string {
  const date = new Date(value);

  if (
    !Number.isFinite(date.getTime())
  ) {
    return "-";
  }

  return date.toLocaleString(
    "ko-KR"
  );
}

function formatPercentage(
  value: number | null
): string {
  if (value === null) {
    return "해당 없음";
  }

  return `${value.toFixed(2)}%`;
}

function getPercentage(
  numerator: number,

  denominator: number
): number | null {
  if (denominator <= 0) {
    return null;
  }

  return Math.min(
    100,

    Math.max(
      0,

      (numerator / denominator) * 100
    )
  );
}

// ==========================================
// 3. 오류 유형 한글 변환
// ==========================================

const errorCategoryNames: Record<
  GeminiErrorCategory,
  string
> = {
  SERVICE_UNAVAILABLE:
    "API 서버 과부하",

  BAD_GATEWAY:
    "게이트웨이 오류",

  GATEWAY_TIMEOUT:
    "게이트웨이 응답 시간 초과",

  INTERNAL_SERVER_ERROR:
    "API 내부 서버 오류",

  NETWORK_ERROR:
    "네트워크 연결 오류",

  TIMEOUT:
    "실행 시간 초과",

  RATE_LIMIT:
    "API 사용량 제한",

  AUTHENTICATION_ERROR:
    "API 인증 오류",

  INVALID_REQUEST:
    "잘못된 API 요청",

  CANCELLED:
    "사용자 요청 취소",

  UNKNOWN:
    "알 수 없는 오류",
};

// ==========================================
// 4. 로그 상태 디자인
// ==========================================

const logStatusConfig = {
  RETRYING: {
    title: "자동 재시도",

    icon: "↻",

    badge:
      "bg-amber-100 text-amber-700",

    border:
      "border-amber-200",

    background:
      "bg-amber-50",

    iconStyle:
      "bg-amber-100 text-amber-700",
  },

  RECOVERED: {
    title: "장애 복구 성공",

    icon: "✓",

    badge:
      "bg-emerald-100 text-emerald-700",

    border:
      "border-emerald-200",

    background:
      "bg-emerald-50",

    iconStyle:
      "bg-emerald-100 text-emerald-700",
  },

  FAILED: {
    title: "최종 요청 실패",

    icon: "!",

    badge:
      "bg-red-100 text-red-700",

    border:
      "border-red-200",

    background:
      "bg-red-50",

    iconStyle:
      "bg-red-100 text-red-700",
  },
};

// ==========================================
// 5. 통계 카드 컴포넌트
// ==========================================

function MetricCard({
  title,

  value,

  description,

  color = "text-slate-900",
}: MetricCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">
        {title}
      </p>

      <p
        className={`mt-3 text-2xl font-bold ${color}`}
      >
        {value}
      </p>

      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        {description}
      </p>
    </div>
  );
}

// ==========================================
// 6. 성공률 그래프
// ==========================================

function PercentageBar({
  title,

  value,

  color,

  description,
}: {
  title: string;

  value: number | null;

  color: string;

  description: string;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-slate-700">
          {title}
        </span>

        <span className="text-lg font-bold text-slate-900">
          {formatPercentage(value)}
        </span>
      </div>

      <div
        className="h-3 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={
          value ?? undefined
        }
      >
        <div
          className={`h-full rounded-full transition-all duration-700 ${color}`}
          style={{
            width: `${value ?? 0}%`,
          }}
        />
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        {description}
      </p>
    </div>
  );
}

// ==========================================
// 7. 장애 복구 로그 카드
// ==========================================

function RetryLogCard({
  log,
}: {
  log: GeminiRetryLog;
}) {
  const config =
    logStatusConfig[log.status];

  const errorName =
    log.error_category !== null
      ? errorCategoryNames[
          log.error_category
        ] ?? log.error_category
      : null;

  return (
    <div
      className={`rounded-2xl border p-5 ${config.border} ${config.background}`}
    >
      <div className="flex items-start gap-4">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl font-bold ${config.iconStyle}`}
        >
          {config.icon}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-bold text-slate-900">
              {log.operation}
            </h4>

            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${config.badge}`}
            >
              {config.title}
            </span>
          </div>

          <p className="mt-2 text-sm text-slate-600">
            {log.message}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-xl bg-white/80 p-3">
              <p className="text-xs text-slate-500">
                요청 시도
              </p>

              <p className="mt-1 font-bold text-slate-800">
                {log.attempt} /{" "}
                {log.max_attempts}
              </p>
            </div>

            <div className="rounded-xl bg-white/80 p-3">
              <p className="text-xs text-slate-500">
                HTTP 상태
              </p>

              <p className="mt-1 font-bold text-slate-800">
                {log.http_status ??
                  "-"}
              </p>
            </div>

            <div className="rounded-xl bg-white/80 p-3">
              <p className="text-xs text-slate-500">
                재시도 대기
              </p>

              <p className="mt-1 font-bold text-slate-800">
                {formatNumber(
                  log.delay_ms
                )}
                ms
              </p>
            </div>

            <div className="rounded-xl bg-white/80 p-3">
              <p className="text-xs text-slate-500">
                호출 경과 시간
              </p>

              <p className="mt-1 font-bold text-slate-800">
                {formatDuration(
                  log.elapsed_ms
                )}
              </p>
            </div>
          </div>

          {errorName && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white/80 p-3">
              <p className="text-xs font-semibold text-slate-500">
                오류 분류
              </p>

              <p className="mt-1 text-sm font-bold text-slate-800">
                {errorName}
              </p>

              <p className="mt-1 break-all text-xs text-slate-500">
                {log.error_category}
              </p>
            </div>
          )}

          {log.status ===
            "RETRYING" && (
            <p className="mt-3 text-sm font-medium text-amber-700">
              {formatNumber(
                log.delay_ms
              )}
              ms 후{" "}
              {log.attempt + 1}번째
              요청을 실행합니다.
            </p>
          )}

          {log.status ===
            "RECOVERED" && (
            <p className="mt-3 text-sm font-medium text-emerald-700">
              자동 재시도를 통해 API
              연결을 복구했습니다.
            </p>
          )}

          {log.status ===
            "FAILED" && (
            <p className="mt-3 text-sm font-medium text-red-700">
              해당 API 호출을 완료하지
              못했습니다.
            </p>
          )}

          <p className="mt-4 text-xs text-slate-500">
            {formatDate(
              log.created_at
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 8. 안정성 데이터 검증
// ==========================================

function isValidReliabilityResult(
  result: ReliabilityResult
): boolean {
  const counts = [
    result.logical_api_calls,

    result.total_api_attempts,

    result.retry_count,

    result.recovered_api_calls,

    result.failed_api_calls,

    result.max_retries_per_call,

    result.total_timeout_ms,

    result.elapsed_ms,
  ];

  if (
    !counts.every(
      (value) =>
        Number.isSafeInteger(value) &&
        value >= 0
    )
  ) {
    return false;
  }

  if (
    result.total_timeout_ms <= 0
  ) {
    return false;
  }

  if (
    result.failed_api_calls >
    result.logical_api_calls
  ) {
    return false;
  }

  if (
    result.recovered_api_calls >
    result.logical_api_calls -
      result.failed_api_calls
  ) {
    return false;
  }

  if (
    result.recovered_api_calls >
    result.retry_count
  ) {
    return false;
  }

  if (
    result.retry_count >
    result.total_api_attempts
  ) {
    return false;
  }

  if (
    result.total_api_attempts >
    result.logical_api_calls *
      (result.max_retries_per_call + 1)
  ) {
    return false;
  }

  if (
    result.recovery_occurred !==
    (result.recovered_api_calls > 0)
  ) {
    return false;
  }

  if (!Array.isArray(result.logs)) {
    return false;
  }

  return true;
}

// ==========================================
// 9. 메인 대시보드
// ==========================================

export default function ReliabilityDashboard({
  result,
}: ReliabilityDashboardProps) {
  // 아직 실행 결과가 없는 경우

  if (result === null) {
    return null;
  }

  // 잘못된 통계 데이터 표시 방지

  if (
    !isValidReliabilityResult(result)
  ) {
    return (
      <section className="mt-8 rounded-3xl border border-red-200 bg-red-50 p-6">
        <h2 className="text-lg font-bold text-red-700">
          API 안정성 데이터 오류
        </h2>

        <p className="mt-2 text-sm text-red-600">
          서버에서 반환한 안정성 통계가
          올바르지 않아 분석 결과를
          표시하지 않습니다.
        </p>
      </section>
    );
  }

  // ========================================
  // 9-1. 통계 계산
  // ========================================

  const logicalCalls =
    result.logical_api_calls;

  const totalAttempts =
    result.total_api_attempts;

  const failedCalls =
    result.failed_api_calls;

  const recoveredCalls =
    result.recovered_api_calls;

  const successfulCalls =
    logicalCalls - failedCalls;

  const firstAttemptSuccesses =
    successfulCalls - recoveredCalls;

  const firstAttemptSuccessRate =
    getPercentage(
      firstAttemptSuccesses,

      logicalCalls
    );

  const finalSuccessRate =
    getPercentage(
      successfulCalls,

      logicalCalls
    );

  const affectedCalls =
    recoveredCalls + failedCalls;

  const recoveryRate =
    getPercentage(
      recoveredCalls,

      affectedCalls
    );

  const successRateImprovement =
    firstAttemptSuccessRate !== null &&
    finalSuccessRate !== null
      ? finalSuccessRate -
        firstAttemptSuccessRate
      : null;

  const timeoutUsageRate =
    getPercentage(
      result.elapsed_ms,

      result.total_timeout_ms
    );

  const remainingTime = Math.max(
    0,

    result.total_timeout_ms -
      result.elapsed_ms
  );

  const retryLogs =
    result.logs.filter(
      (log) =>
        log.status === "RETRYING"
    );

  const totalRetryDelay =
    retryLogs.reduce(
      (sum, log) =>
        sum + log.delay_ms,

      0
    );

  const hasFailures =
    failedCalls > 0;

  const hasRecovery =
    recoveredCalls > 0;

  const hasApiCalls =
    logicalCalls > 0;

  // ========================================
  // 9-2. 전체 상태 디자인
  // ========================================

  const statusTitle =
    hasFailures
      ? "API 요청 실패 발생"
      : hasRecovery
      ? "장애 복구 성공"
      : hasApiCalls
      ? "API 정상 작동"
      : "API 호출 없음";

  const statusStyle =
    hasFailures
      ? "bg-red-100 text-red-700"
      : hasRecovery
      ? "bg-emerald-100 text-emerald-700"
      : hasApiCalls
      ? "bg-blue-100 text-blue-700"
      : "bg-slate-100 text-slate-600";

  // ========================================
  // 9-3. 화면 구성
  // ========================================

  return (
    <section className="mt-8 space-y-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-8">

      {/* 대시보드 제목 */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-7 w-7"
              aria-hidden="true"
            >
              <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />

              <path d="m9 12 2 2 4-4" />
            </svg>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              API Reliability Analysis
            </p>

            <h2 className="mt-1 text-xl font-bold text-slate-900 md:text-2xl">
              AI Agent API 안정성 분석
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              외부 API 요청, 자동 재시도,
              장애 복구 및 실행 시간을
              분석합니다.
            </p>
          </div>
        </div>

        <span
          className={`rounded-full px-4 py-2 text-sm font-bold ${statusStyle}`}
        >
          {statusTitle}
        </span>
      </div>

      {/* 핵심 통계 */}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <MetricCard
          title="논리적 API 호출"
          value={`${formatNumber(
            logicalCalls
          )}회`}
          description="Agent가 요청한 Gemini API 호출 수"
          color="text-blue-600"
        />

        <MetricCard
          title="전체 API 요청 시도"
          value={`${formatNumber(
            totalAttempts
          )}회`}
          description="최초 요청 및 재시도 포함"
        />

        <MetricCard
          title="자동 재시도"
          value={`${formatNumber(
            result.retry_count
          )}회`}
          description="일시적인 장애에 대한 추가 요청"
          color="text-amber-600"
        />

        <MetricCard
          title="장애 복구 성공"
          value={`${formatNumber(
            recoveredCalls
          )}회`}
          description="재시도를 통해 복구된 API 호출"
          color="text-emerald-600"
        />

        <MetricCard
          title="최종 API 실패"
          value={`${formatNumber(
            failedCalls
          )}회`}
          description="최종적으로 완료하지 못한 API 호출"
          color={
            hasFailures
              ? "text-red-600"
              : "text-emerald-600"
          }
        />

        <MetricCard
          title="전체 실행 시간"
          value={formatDuration(
            result.elapsed_ms
          )}
          description="서버 요청 시작부터 통계 생성까지"
        />
      </div>

      {/* API 성공률 분석 */}

      <div className="space-y-6 rounded-2xl border border-slate-200 bg-slate-50 p-5 md:p-6">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            API 호출 성공률 비교
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            자동 재시도 적용 전후의
            논리적 API 호출 성공률을
            비교합니다.
          </p>
        </div>

        <PercentageBar
          title="최초 요청 성공률"
          value={
            firstAttemptSuccessRate
          }
          color="bg-blue-500"
          description={`${firstAttemptSuccesses}개의 호출이 재시도 없이 성공했습니다.`}
        />

        <PercentageBar
          title="자동 재시도 적용 후 성공률"
          value={finalSuccessRate}
          color="bg-emerald-500"
          description={`${logicalCalls}개의 논리적 호출 중 ${successfulCalls}개가 최종 성공했습니다.`}
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-medium text-emerald-700">
              성공률 개선
            </p>

            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {successRateImprovement !==
              null
                ? `+${successRateImprovement.toFixed(
                    2
                  )}%p`
                : "해당 없음"}
            </p>

            <p className="mt-1 text-xs text-emerald-600">
              최초 요청 대비 최종 성공률
              증가 폭
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <p className="text-sm font-medium text-blue-700">
              실패 영향 호출 복구율
            </p>

            <p className="mt-2 text-2xl font-bold text-blue-700">
              {formatPercentage(
                recoveryRate
              )}
            </p>

            <p className="mt-1 text-xs text-blue-600">
              복구된 호출 수 / 복구 또는
              최종 실패한 호출 수
            </p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-slate-500">
          성공률은 현재 실행의 API 호출
          통계를 기준으로 계산되며,
          전체 서비스의 장기적인
          가용성이나 AI 모델의 정확도를
          의미하지 않습니다.
        </p>
      </div>

      {/* 실행 시간 분석 */}

      <div className="rounded-2xl border border-slate-200 p-5 md:p-6">
        <h3 className="text-lg font-bold text-slate-900">
          실행 시간 및 제한 관리
        </h3>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs text-slate-500">
              실행 제한 시간
            </p>

            <p className="mt-2 text-lg font-bold text-slate-900">
              {formatDuration(
                result.total_timeout_ms
              )}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs text-slate-500">
              실제 실행 시간
            </p>

            <p className="mt-2 text-lg font-bold text-slate-900">
              {formatDuration(
                result.elapsed_ms
              )}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs text-slate-500">
              남은 제한 시간
            </p>

            <p className="mt-2 text-lg font-bold text-emerald-600">
              {formatDuration(
                remainingTime
              )}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs text-slate-500">
              예정된 재시도 대기 합계
            </p>

            <p className="mt-2 text-lg font-bold text-amber-600">
              {formatDuration(
                totalRetryDelay
              )}
            </p>
          </div>
        </div>

        <div className="mt-6">
          <PercentageBar
            title="전체 실행 제한 시간 사용률"
            value={timeoutUsageRate}
            color={
              result.elapsed_ms >=
              result.total_timeout_ms
                ? "bg-red-500"
                : "bg-blue-500"
            }
            description="서버에 설정된 전체 Agent 실행 시간 예산 대비 경과 시간입니다."
          />
        </div>

        {result.elapsed_ms >=
          result.total_timeout_ms && (
          <div className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            설정된 실행 제한 시간에
            도달했거나 초과했습니다.
          </div>
        )}
      </div>

      {/* 자동 재시도 정책 */}

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 md:p-6">
        <h3 className="text-lg font-bold text-slate-900">
          자동 장애 대응 정책
        </h3>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-800">
              Automatic Retry
            </p>

            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              API 호출당 최대{" "}
              {result.max_retries_per_call}
              회 재시도를 허용합니다.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-800">
              Exponential Backoff
            </p>

            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              연속적인 장애 발생 시
              재시도 대기 시간을
              단계적으로 증가시킵니다.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-800">
              Jitter
            </p>

            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              무작위 지연 시간을 추가하여
              동시 재요청 집중 현상을
              완화합니다.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-800">
              State Preservation
            </p>

            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              기존 도구 실행 결과를
              유지하면서 실패한 Gemini
              호출을 재시도하도록
              설계되었습니다.
            </p>
          </div>
        </div>
      </div>

      {/* 장애 복구 타임라인 */}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              API 장애 복구 상세 기록
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              실제 서버에서 기록한
              재시도 및 복구 이벤트입니다.
            </p>
          </div>

          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            총 {result.logs.length}개
            이벤트
          </span>
        </div>

        {result.logs.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-2xl font-bold text-slate-600">
              {hasApiCalls &&
              !hasFailures
                ? "✓"
                : "–"}
            </div>

            <h4 className="mt-4 font-bold text-slate-800">
              {hasApiCalls &&
              !hasFailures
                ? "기록된 API 장애 없음"
                : "장애 상세 기록 없음"}
            </h4>

            <p className="mt-2 text-sm text-slate-500">
              {hasApiCalls &&
              !hasFailures
                ? "현재 실행에서 기록된 재시도 또는 장애 복구 이벤트가 없습니다."
                : "표시할 API 장애 이벤트가 없습니다."}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {result.logs.map(
              (log, index) => (
                <RetryLogCard
                  key={`${log.operation}-${log.created_at}-${index}`}
                  log={log}
                />
              )
            )}
          </div>
        )}
      </div>

      {/* 최종 안정성 분석 */}

      <div
        className={`rounded-2xl border p-5 ${
          hasFailures
            ? "border-red-200 bg-red-50"
            : hasRecovery
            ? "border-emerald-200 bg-emerald-50"
            : "border-blue-200 bg-blue-50"
        }`}
      >
        <h3
          className={`font-bold ${
            hasFailures
              ? "text-red-700"
              : hasRecovery
              ? "text-emerald-700"
              : "text-blue-700"
          }`}
        >
          최종 API 안정성 분석
        </h3>

        <p className="mt-3 text-sm leading-relaxed text-slate-700">
          {hasFailures
            ? `총 ${failedCalls}개의 API 호출을 최종적으로 완료하지 못했습니다. 오류 분류 및 상세 기록을 확인해주세요.`
            : hasRecovery
            ? `일시적인 API 장애가 발생했지만 자동 재시도를 통해 ${recoveredCalls}개의 API 호출을 복구했습니다. 최종 API 실패는 0회입니다.`
            : hasApiCalls
            ? "현재 실행에서 모든 논리적 API 호출이 최종적으로 성공했습니다."
            : "현재 실행에서 Gemini API 호출이 수행되지 않았습니다."}
        </p>

        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          API 안정성 분석은 외부 API 호출의
          성공 및 복구 여부를 평가합니다.
          사용자 목표 달성 여부는 독립적인
          목표 검증 결과에서 별도로
          확인해야 합니다.
        </p>
      </div>

      {/* 하단 안내 */}

      <div className="border-t border-slate-200 pt-4">
        <p className="text-xs leading-relaxed text-slate-400">
          SubGuard AI 2.0 · API Fault
          Tolerance · Automatic Retry ·
          Exponential Backoff · Jitter ·
          Agent State Preservation
        </p>
      </div>
    </section>
  );
}