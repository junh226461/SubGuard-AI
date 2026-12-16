
"use client";

import type {
  VerificationResult,
} from "../../lib/goalVerifier";

// ==========================================
// 1. 공통 유틸리티
// ==========================================

function formatMoney(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return "계산 불가";
  }

  return `${value.toLocaleString("ko-KR")}원`;
}

function formatDate(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleString("ko-KR");
}

// ==========================================
// 2. 검증 통계 카드
// ==========================================

function MetricCard({
  title,
  value,
  color = "text-slate-900",
}: {
  title: string;
  value: string;
  color?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">
        {title}
      </p>

      <p className={`mt-2 break-words text-xl font-bold ${color}`}>
        {value}
      </p>
    </div>
  );
}

// ==========================================
// 3. 원형 검증 점수 그래프
// ==========================================

function VerificationGauge({
  score,
  status,
}: {
  score: number;
  status: VerificationResult["status"];
}) {
  const safeScore = Number.isFinite(score)
    ? Math.max(0, Math.min(100, score))
    : 0;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const offset =
    circumference * (1 - safeScore / 100);

  const color =
    status === "PASS"
      ? "#059669"
      : status === "INFEASIBLE"
      ? "#d97706"
      : "#dc2626";

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-40 w-40">
        <svg
          viewBox="0 0 140 140"
          className="h-full w-full"
          role="img"
          aria-label={`검증 점수 ${safeScore}점`}
        >
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="11"
          />

          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            transform="rotate(-90 70 70)"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-4xl font-bold"
            style={{ color }}
          >
            {Number(safeScore.toFixed(2))}
          </span>

          <span className="mt-1 text-xs text-slate-500">
            / 100점
          </span>
        </div>
      </div>

      <p className="text-sm font-semibold text-slate-600">
        독립 검증 점수
      </p>
    </div>
  );
}

// ==========================================
// 4. 독립 검증 대시보드
// ==========================================

export default function VerificationDashboard({
  result,
}: {
  result: VerificationResult;
}) {
  const isPass = result.status === "PASS";

  const isFail = result.status === "FAIL";

  const isInfeasible =
    result.status === "INFEASIBLE";

  const canRecommend =
    isPass &&
    result.success &&
    result.is_valid &&
    result.goal_achieved;

  const statusColor = isPass
    ? "bg-emerald-100 text-emerald-700"
    : isInfeasible
    ? "bg-amber-100 text-amber-700"
    : "bg-red-100 text-red-700";

  const statusTitle = isPass
    ? "독립적인 목표 검증 통과"
    : isInfeasible
    ? "현재 조건으로 목표 달성 불가능"
    : "독립적인 목표 검증 실패";

  return (
    <section className="space-y-6">

      {/* 검증 결과 소개 */}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
              Goal Verification Engine
            </p>

            <h2 className="mt-2 text-2xl font-bold text-slate-900">
              🛡️ 독립적인 목표 달성 검증
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              원본 구독 데이터와 사용자 제약 조건을
              기반으로 최적화 결과를 독립적으로 검증합니다.
            </p>
          </div>

          <span
            className={`rounded-full px-4 py-2 text-sm font-bold ${statusColor}`}
          >
            {result.status}
          </span>
        </div>

        <div className="mt-7 grid items-center gap-6 md:grid-cols-[200px_1fr]">

          <VerificationGauge
            score={result.verification_score}
            status={result.status}
          />

          <div>
            <h3 className="text-xl font-bold text-slate-900">
              {statusTitle}
            </h3>

            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              {result.message}
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <MetricCard
                title="목표 달성 여부"
                value={
                  result.goal_achieved
                    ? "달성"
                    : "미달성"
                }
                color={
                  result.goal_achieved
                    ? "text-emerald-600"
                    : "text-amber-600"
                }
              />

              <MetricCard
                title="결과 유효성"
                value={
                  result.is_valid
                    ? "유효"
                    : "유효하지 않음"
                }
                color={
                  result.is_valid
                    ? "text-emerald-600"
                    : "text-red-600"
                }
              />
            </div>
          </div>
        </div>

        <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
          검증 점수는 수행된 검증 항목의 통과율입니다.
          AI 모델의 정확도나 최적화 알고리즘의
          수학적 최적성을 의미하지 않습니다.
        </p>
      </div>

      {/* 검증 항목 통계 */}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <MetricCard
          title="전체 검증 항목"
          value={`${result.total_checks}개`}
        />

        <MetricCard
          title="검증 통과"
          value={`${result.passed_checks}개`}
          color="text-emerald-600"
        />

        <MetricCard
          title="검증 실패"
          value={`${result.failed_checks}개`}
          color="text-red-600"
        />

        <MetricCard
          title="검증 제외"
          value={`${result.skipped_checks}개`}
          color="text-slate-500"
        />
      </div>

      {/* 검증 통과 시 금액 표시 */}

      {canRecommend && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900">
            💰 독립 검증된 구독 지출
          </h3>

          <p className="mt-2 text-sm text-slate-500">
            원본 구독 정보를 기준으로 다시 계산한 금액입니다.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard
              title="현재 월 구독료"
              value={formatMoney(
                result.verified_current_monthly_cost
              )}
            />

            <MetricCard
              title="목표 예산"
              value={formatMoney(result.target_budget)}
              color="text-blue-600"
            />

            <MetricCard
              title="검증된 최적화 후 월 구독료"
              value={formatMoney(
                result.verified_optimized_monthly_cost
              )}
              color="text-emerald-600"
            />

            <MetricCard
              title="월 예상 절약액"
              value={formatMoney(
                result.verified_monthly_savings
              )}
              color="text-emerald-600"
            />

            <MetricCard
              title="연간 예상 절약액"
              value={formatMoney(
                result.verified_yearly_savings
              )}
              color="text-emerald-600"
            />

            <MetricCard
              title="예상 절약률"
              value={
                result.verified_savings_percentage === null
                  ? "계산 불가"
                  : `${result.verified_savings_percentage.toFixed(2)}%`
              }
              color="text-emerald-600"
            />
          </div>

          <p className="mt-4 text-xs text-slate-500">
            실제 구독 해지나 결제 변경은 수행되지 않았습니다.
            표시된 절약액은 추천 조합 적용 시 예상되는 금액입니다.
          </p>
        </div>
      )}

      {/* 목표 달성 불가능 상태 */}

      {isInfeasible && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h3 className="text-lg font-bold text-amber-800">
            ⚠️ 사용자 제약 조건 충돌
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-amber-800">
            필수 유지 서비스와 목표 예산을 동시에
            충족할 수 없습니다. 사용자 조건을 임의로
            변경하지 않고 분석을 완료했습니다.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <MetricCard
              title="현재 목표 예산"
              value={formatMoney(result.target_budget)}
            />

            <MetricCard
              title="필수 유지 최소 예산"
              value={formatMoney(
                result.minimum_required_budget
              )}
              color="text-amber-600"
            />

            <MetricCard
              title="추가 필요 예산"
              value={formatMoney(
                Math.max(
                  0,
                  result.minimum_required_budget -
                    result.target_budget
                )
              )}
              color="text-amber-600"
            />
          </div>

          <p className="mt-4 text-xs leading-relaxed text-amber-800">
            목표 달성 불가능 상태를 올바르게 검증한 경우
            검증 점수가 100점일 수도 있습니다.
            이는 목표 달성 성공을 의미하지 않습니다.
          </p>
        </div>
      )}

      {/* 검증 실패 상태 */}

      {isFail && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <h3 className="text-lg font-bold text-red-800">
            ❌ 최적화 결과 확정 중단
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-red-700">
            독립 검증 과정에서 오류가 발견되었습니다.
            잘못된 추천이나 예상 절약액을 제공하지 않도록
            최적화 결과를 확정하지 않았습니다.
          </p>
        </div>
      )}

      {/* 세부 검증 항목 */}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900">
          📋 세부 검증 결과
        </h3>

        <p className="mt-2 text-sm text-slate-500">
          각 검증 항목의 기대값과 실제값을 비교합니다.
        </p>

        <div className="mt-5 space-y-3">
          {result.checks.map((check) => {
            const passed = check.status === "PASS";

            const failed = check.status === "FAIL";

            const color = passed
              ? "bg-emerald-100 text-emerald-700"
              : failed
              ? "bg-red-100 text-red-700"
              : "bg-slate-100 text-slate-600";

            return (
              <div
                key={check.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold ${color}`}
                    >
                      {passed ? "✓" : failed ? "!" : "–"}
                    </span>

                    <h4 className="font-semibold text-slate-800">
                      {check.title}
                    </h4>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${color}`}
                  >
                    {check.status}
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">
                      기대값
                    </p>

                    <p className="mt-1 break-words text-sm font-semibold text-slate-800">
                      {check.expected}
                    </p>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">
                      실제값
                    </p>

                    <p className="mt-1 break-words text-sm font-semibold text-slate-800">
                      {check.actual}
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600">
                  {check.message}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 검증 실패 원인 */}

      {result.failure_reasons.length > 0 && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <h3 className="font-bold text-red-800">
            검증 실패 원인
          </h3>

          <ul className="mt-4 space-y-2">
            {result.failure_reasons.map(
              (reason, index) => (
                <li
                  key={index}
                  className="text-sm leading-relaxed text-red-700"
                >
                  • {reason}
                </li>
              )
            )}
          </ul>
        </div>
      )}

      {/* 개선 및 재수립 제안 */}

      {result.suggestions.length > 0 && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-6">
          <h3 className="font-bold text-blue-800">
            💡 개선 및 전략 재수립 제안
          </h3>

          <ul className="mt-4 space-y-3">
            {result.suggestions.map(
              (suggestion, index) => (
                <li
                  key={index}
                  className="text-sm leading-relaxed text-blue-800"
                >
                  • {suggestion}
                </li>
              )
            )}
          </ul>

          <p className="mt-4 text-xs text-blue-700">
            위 내용은 검증 엔진이 반환한 제안이며,
            사용자 제약 조건을 자동으로 변경하지 않습니다.
          </p>
        </div>
      )}

      {/* 검증 완료 시간 */}

      <div className="rounded-xl bg-slate-100 p-4 text-xs leading-relaxed text-slate-600">
        <p>
          검증 완료 시간: {formatDate(result.verified_at)}
        </p>

        <p className="mt-2">
          본 검증 엔진은 Gemini의 자연어 답변과 별도로
          원본 데이터, 계산 결과 및 제약 조건의 일치 여부를
          검사합니다.
        </p>
      </div>
    </section>
  );
}
