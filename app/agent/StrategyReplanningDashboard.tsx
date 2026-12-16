
"use client";

import type {
  StrategyAlternative,
  StrategyReplanningResult,
  ReplanningStatus,
} from "../../lib/strategyReplanner";

// ==========================================
// 1. 공통 유틸리티
// ==========================================

function formatMoney(value: number | null | undefined) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "-";
  }

  return `${value.toLocaleString("ko-KR")}원`;
}

function formatPercent(value: number) {
  return `${value.toFixed(2)}%`;
}

function formatDate(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleString("ko-KR");
}

function getBarWidth(value: number, maximum: number) {
  if (maximum <= 0) {
    return 0;
  }

  return Math.max(
    0,
    Math.min(100, (value / maximum) * 100)
  );
}

// ==========================================
// 2. 전략 재수립 상태 설정
// ==========================================

const statusConfig: Record<
  ReplanningStatus,
  {
    title: string;
    color: string;
    icon: string;
  }
> = {
  NOT_REQUIRED: {
    title: "전략 재수립 불필요",
    color: "bg-emerald-100 text-emerald-700",
    icon: "✓",
  },

  ALTERNATIVES_FOUND: {
    title: "대안 전략 탐색 완료",
    color: "bg-blue-100 text-blue-700",
    icon: "🔄",
  },

  NO_ALTERNATIVE: {
    title: "유효한 대안 없음",
    color: "bg-amber-100 text-amber-700",
    icon: "!",
  },

  FAILED: {
    title: "전략 재수립 실패",
    color: "bg-red-100 text-red-700",
    icon: "×",
  },
};

const actionNames: Record<string, string> = {
  VALIDATE_INPUT: "입력 데이터 검사",
  RECHECK_ORIGINAL_RESULT: "기존 결과 재검증",
  CHECK_REPLANNING_REQUIRED: "재수립 필요 여부 판단",
  ANALYZE_FAILURE: "목표 미달성 원인 분석",
  GENERATE_STRATEGIES: "대안 전략 후보 생성",
  REOPTIMIZE: "구독 조합 재최적화",
  REVERIFY: "대안 전략 독립 검증",
  REMOVE_DUPLICATES: "중복 전략 제거",
  SELECT_RECOMMENDATION: "최종 추천 전략 선택",
  REQUIRE_USER_APPROVAL: "사용자 승인 조건 확인",
  REPLANNING_ERROR: "전략 재수립 오류",
};

// ==========================================
// 3. 공통 지표 카드
// ==========================================

function MetricCard({
  title,
  value,
  description,
  tone = "default",
}: {
  title: string;
  value: string;
  description?: string;
  tone?: "default" | "blue" | "green" | "amber";
}) {
  const color =
    tone === "blue"
      ? "text-blue-600"
      : tone === "green"
      ? "text-emerald-600"
      : tone === "amber"
      ? "text-amber-600"
      : "text-slate-900";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">
        {title}
      </p>

      <p className={`mt-2 break-words text-xl font-bold ${color}`}>
        {value}
      </p>

      {description && (
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          {description}
        </p>
      )}
    </div>
  );
}

// ==========================================
// 4. 대안 전략 카드
// ==========================================

function StrategyCard({
  strategy,
  recommended,
  currentMonthlyCost,
}: {
  strategy: StrategyAlternative;
  recommended: boolean;
  currentMonthlyCost: number;
}) {
  const verificationPassed =
    strategy.verification.success &&
    strategy.verification.is_valid &&
    strategy.verification.status === "PASS" &&
    strategy.verification.goal_achieved &&
    strategy.alternative_goal_achieved;

  const keptIds = new Set(
    strategy.optimization.keep_services.map(
      (service) => service.subscription_id
    )
  );

  const protectedServicesKept =
    strategy.protected_service_ids.every(
      (id) => keptIds.has(id)
    );

  const icon =
    strategy.type === "MINIMUM_BUDGET"
      ? "💰"
      : strategy.type === "BALANCED_BUDGET"
      ? "⚖️"
      : "💎";

  return (
    <article
      className={`rounded-2xl border bg-white p-6 shadow-sm ${
        recommended
          ? "border-blue-400 ring-2 ring-blue-100"
          : "border-slate-200"
      }`}
    >
      {/* 전략 제목 */}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold tracking-wider text-slate-400">
            {strategy.type}
          </p>

          <h3 className="mt-2 text-xl font-bold text-slate-900">
            {icon} {strategy.title}
          </h3>
        </div>

        {recommended && (
          <span className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-bold text-white">
            AI Agent 우선 추천
          </span>
        )}
      </div>

      <p className="mt-3 text-sm leading-relaxed text-slate-600">
        {strategy.description}
      </p>

      {/* 예산 변경 제안 */}

      <div className="mt-5 rounded-xl bg-slate-50 p-4">
        <p className="text-sm font-bold text-slate-700">
          목표 예산 변경 제안
        </p>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-slate-500">
              기존 목표 예산
            </p>

            <p className="mt-2 text-lg font-bold text-slate-700">
              {formatMoney(strategy.original_target_budget)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              제안 목표 예산
            </p>

            <p className="mt-2 text-lg font-bold text-blue-600">
              {formatMoney(strategy.proposed_target_budget)}
            </p>
          </div>
        </div>

        <p className="mt-4 border-t border-slate-200 pt-3 text-sm font-semibold text-amber-700">
          추가 필요 예산:{" "}
          {formatMoney(strategy.additional_required_budget)}
        </p>
      </div>

      {/* 절약 금액 */}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <MetricCard
          title="예상 월 구독료"
          value={formatMoney(strategy.monthly_cost)}
          tone="blue"
        />

        <MetricCard
          title="예상 연간 구독료"
          value={formatMoney(strategy.yearly_cost)}
        />

        <MetricCard
          title="월 예상 절약액"
          value={formatMoney(strategy.monthly_savings)}
          tone="green"
        />

        <MetricCard
          title="연간 예상 절약액"
          value={formatMoney(strategy.yearly_savings)}
          tone="green"
        />
      </div>

      {/* 비용 비교 그래프 */}

      <div className="mt-5 space-y-4 rounded-xl bg-slate-50 p-4">
        <h4 className="text-sm font-bold text-slate-800">
          구독 지출 비교
        </h4>

        <div>
          <div className="mb-2 flex justify-between gap-2 text-xs">
            <span className="text-slate-600">
              현재 월 구독료
            </span>

            <span className="font-bold">
              {formatMoney(currentMonthlyCost)}
            </span>
          </div>

          <div className="h-3 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-slate-400"
              style={{
                width: `${
                  currentMonthlyCost > 0 ? 100 : 0
                }%`,
              }}
            />
          </div>
        </div>

        <div>
          <div className="mb-2 flex justify-between gap-2 text-xs">
            <span className="text-slate-600">
              대안 적용 시 월 구독료
            </span>

            <span className="font-bold text-blue-600">
              {formatMoney(strategy.monthly_cost)}
            </span>
          </div>

          <div className="h-3 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-blue-500"
              style={{
                width: `${getBarWidth(
                  strategy.monthly_cost,
                  currentMonthlyCost
                )}%`,
              }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 pt-3">
          <span className="text-sm text-slate-600">
            예상 절약률
          </span>

          <span className="text-lg font-bold text-emerald-600">
            {formatPercent(strategy.savings_percentage)}
          </span>
        </div>
      </div>

      {/* 서비스 가치 보존율 */}

      <div className="mt-5 rounded-xl border border-violet-100 bg-violet-50 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-violet-800">
            서비스 가치 보존율
          </span>

          <span className="text-xl font-bold text-violet-700">
            {strategy.optimization.total_value_score > 0
              ? formatPercent(
                  strategy.value_retention_percentage
                )
              : "계산 불가"}
          </span>
        </div>

        <div className="mt-3 h-3 overflow-hidden rounded-full bg-violet-100">
          <div
            className="h-full rounded-full bg-violet-500"
            style={{
              width: `${getBarWidth(
                strategy.value_retention_percentage,
                100
              )}%`,
            }}
          />
        </div>

        <p className="mt-3 text-xs leading-relaxed text-violet-700">
          기존 전체 서비스의 가치 점수 대비
          대안 전략에서 유지되는 서비스의 가치 점수 비율입니다.
        </p>
      </div>

      {/* 유지 추천 서비스 */}

      <div className="mt-5">
        <h4 className="font-bold text-emerald-700">
          ✓ 유지 추천 서비스
          ({strategy.optimization.keep_services.length}개)
        </h4>

        <div className="mt-3 space-y-2">
          {strategy.optimization.keep_services.length === 0 ? (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
              유지 추천 서비스가 없습니다.
            </p>
          ) : (
            strategy.optimization.keep_services.map(
              (service) => (
                <div
                  key={service.subscription_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      {service.service_name}
                    </p>

                    {service.is_protected && (
                      <p className="mt-1 text-xs text-blue-600">
                        🔒 필수 유지 서비스
                      </p>
                    )}
                  </div>

                  <p className="text-sm font-bold text-emerald-700">
                    {formatMoney(service.monthly_price)}
                  </p>
                </div>
              )
            )
          )}
        </div>
      </div>

      {/* 해지 검토 서비스 */}

      <div className="mt-5">
        <h4 className="font-bold text-amber-700">
          ⚠ 해지 검토 서비스
          ({strategy.optimization.cancel_review_services.length}개)
        </h4>

        <div className="mt-3 space-y-2">
          {strategy.optimization.cancel_review_services.length === 0 ? (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
              해지 검토 서비스가 없습니다.
            </p>
          ) : (
            strategy.optimization.cancel_review_services.map(
              (service) => (
                <div
                  key={service.subscription_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      {service.service_name}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      가치 점수: {service.total_score}/100
                    </p>
                  </div>

                  <p className="text-sm font-bold text-amber-700">
                    {formatMoney(service.monthly_price)}
                  </p>
                </div>
              )
            )
          )}
        </div>
      </div>

      {/* 대안 전략 독립 검증 */}

      <div className="mt-5 rounded-xl border border-slate-200 p-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-slate-800">
            🛡️ 독립 검증 결과
          </h4>

          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              verificationPassed
                ? "bg-emerald-100 text-emerald-700"
                : "bg-red-100 text-red-700"
            }`}
          >
            {verificationPassed ? "PASS" : "검증 미통과"}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <MetricCard
            title="검증 점수"
            value={formatPercent(
              strategy.verification.verification_score
            )}
            tone={verificationPassed ? "green" : "amber"}
          />

          <MetricCard
            title="검증 통과 항목"
            value={`${strategy.verification.passed_checks}/${strategy.verification.total_checks}`}
          />

          <MetricCard
            title="검증 실패 항목"
            value={`${strategy.verification.failed_checks}개`}
          />

          <MetricCard
            title="검증 생략 항목"
            value={`${strategy.verification.skipped_checks}개`}
          />
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          검증 점수는 독립 검증 항목의 통과 비율이며
          AI 모델의 정확도를 의미하지 않습니다.
        </p>

        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">
              원래 목표 달성
            </span>

            <span
              className={`font-bold ${
                strategy.original_goal_achieved
                  ? "text-emerald-600"
                  : "text-amber-600"
              }`}
            >
              {strategy.original_goal_achieved
                ? "달성"
                : "미달성"}
            </span>
          </div>

          <div className="flex justify-between gap-2">
            <span className="text-slate-600">
              대안 목표 달성
            </span>

            <span
              className={`font-bold ${
                verificationPassed
                  ? "text-emerald-600"
                  : "text-red-600"
              }`}
            >
              {verificationPassed ? "달성 가능" : "미달성"}
            </span>
          </div>

          <div className="flex justify-between gap-2">
            <span className="text-slate-600">
              필수 유지 조건 보존
            </span>

            <span
              className={`font-bold ${
                protectedServicesKept
                  ? "text-emerald-600"
                  : "text-red-600"
              }`}
            >
              {protectedServicesKept ? "충족" : "미충족"}
            </span>
          </div>
        </div>

        <details className="mt-4 border-t border-slate-100 pt-4">
          <summary className="cursor-pointer text-sm font-semibold text-blue-600">
            세부 검증 항목 확인
          </summary>

          <div className="mt-3 space-y-2">
            {strategy.verification.checks.map((check) => (
              <div
                key={check.id}
                className="rounded-lg bg-slate-50 p-3"
              >
                <div className="flex justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {check.title}
                  </p>

                  <span
                    className={`text-xs font-bold ${
                      check.status === "PASS"
                        ? "text-emerald-600"
                        : check.status === "FAIL"
                        ? "text-red-600"
                        : "text-slate-500"
                    }`}
                  >
                    {check.status}
                  </span>
                </div>

                <p className="mt-2 break-words text-xs text-slate-500">
                  기대값: {check.expected}
                </p>

                <p className="mt-1 break-words text-xs text-slate-500">
                  실제값: {check.actual}
                </p>

                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {check.message}
                </p>
              </div>
            ))}
          </div>
        </details>
      </div>

      {/* 사용자 승인 상태 */}

      {strategy.requires_user_approval && (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="font-bold text-amber-800">
            🔒 사용자 승인 필요
          </p>

          <p className="mt-2 text-xs leading-relaxed text-amber-700">
            이 전략은 기존 목표 예산의 변경을 제안합니다.
            사용자 승인 전에는 목표 예산 변경이나 실제 구독
            해지가 이루어지지 않습니다.
          </p>
        </div>
      )}

      <p className="mt-4 text-right text-xs text-slate-400">
        전략 생성: {formatDate(strategy.created_at)}
      </p>
    </article>
  );
}

// ==========================================
// 5. 전략 재수립 메인 대시보드
// ==========================================

export default function StrategyReplanningDashboard({
  result,
}: {
  result: StrategyReplanningResult;
}) {
  const status = statusConfig[result.status];

  const validAlternatives = result.alternatives.filter(
    (strategy) =>
      strategy.optimization.success &&
      strategy.optimization.feasible &&
      strategy.optimization.optimal &&
      strategy.verification.success &&
      strategy.verification.is_valid &&
      strategy.verification.status === "PASS" &&
      strategy.verification.goal_achieved &&
      strategy.alternative_goal_achieved
  );

  const visibleAlternatives =
    result.success &&
    result.status === "ALTERNATIVES_FOUND"
      ? validAlternatives
      : [];

  const recommendedStrategy =
    visibleAlternatives.find(
      (strategy) =>
        strategy.id === result.recommended_strategy_id
    ) ?? null;

  return (
    <section className="space-y-6">

      {/* 상단 제목 */}

      <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
              Strategy Replanning Engine
            </p>

            <h2 className="mt-2 text-2xl font-bold text-slate-900">
              🔄 AI Agent 전략 재수립
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              목표 미달성 원인 분석 및 대안 전략 탐색
            </p>
          </div>

          <span
            className={`rounded-full px-4 py-2 text-sm font-semibold ${status.color}`}
          >
            {status.icon} {status.title}
          </span>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-slate-700">
          {result.message}
        </p>

        <p className="mt-3 text-xs text-slate-500">
          기존 검증 상태: {result.original_verification_status}
          {" · "}
          원래 목표:{" "}
          {result.original_goal_achieved ? "달성" : "미달성"}
        </p>
      </div>

      {/* 기존 목표 달성 성공 */}

      {result.status === "NOT_REQUIRED" && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
          <h3 className="font-bold text-emerald-800">
            ✓ 기존 전략 유지
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-emerald-700">
            기존 최적화 결과가 독립 검증을 통과했으므로
            목표 예산을 변경하거나 새로운 대안 전략을
            생성할 필요가 없습니다.
          </p>
        </div>
      )}

      {/* 재수립 실패 */}

      {result.status === "FAILED" && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <h3 className="font-bold text-red-800">
            전략 재수립 과정에서 오류가 발생했습니다.
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-red-700">
            검증되지 않은 대안 전략은 추천하지 않습니다.
            실행 기록과 오류 내용을 확인해주세요.
          </p>
        </div>
      )}

      {/* 유효한 대안 없음 */}

      {result.status === "NO_ALTERNATIVE" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h3 className="font-bold text-amber-800">
            유효한 대안 전략을 찾지 못했습니다.
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-amber-700">
            탐색한 후보 범위에서 제안 가능한 전략이 없습니다.
            사용자 목표 및 제약 조건을 다시 확인해주세요.
          </p>
        </div>
      )}

      {/* 목표 충돌 분석 */}

      {result.original_verification_status === "INFEASIBLE" &&
        result.status !== "FAILED" && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <h3 className="text-lg font-bold text-amber-800">
              ⚠ 기존 목표 미달성 원인
            </h3>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                title="기존 목표 예산"
                value={formatMoney(result.original_target_budget)}
              />

              <MetricCard
                title="최소 필요 예산"
                value={formatMoney(result.minimum_required_budget)}
                tone="blue"
              />

              <MetricCard
                title="현재 월 구독료"
                value={formatMoney(result.current_monthly_cost)}
              />

              <MetricCard
                title="부족한 예산"
                value={formatMoney(result.budget_gap)}
                tone="amber"
              />
            </div>

            <div className="mt-5 space-y-2">
              {result.failure_analysis.map((reason, index) => (
                <p
                  key={index}
                  className="text-sm leading-relaxed text-amber-800"
                >
                  • {reason}
                </p>
              ))}
            </div>
          </div>
        )}

      {/* 재수립 실행 통계 */}

      {result.replanning_required && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900">
            📊 전략 재수립 실행 통계
          </h3>

          <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <MetricCard
              title="탐색한 전략 후보"
              value={`${result.attempted_strategy_count}개`}
            />

            <MetricCard
              title="검증 통과 후보"
              value={`${result.successful_strategy_count}개`}
              tone="green"
            />

            <MetricCard
              title="실행 실패 후보"
              value={`${result.failed_strategy_count}개`}
              tone="amber"
            />

            <MetricCard
              title="최종 대안 전략"
              value={`${visibleAlternatives.length}개`}
              tone="blue"
            />
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            동일한 구독 조합은 중복 제거되므로
            검증 통과 후보 수와 최종 대안 전략 수는
            서로 다를 수 있습니다.
          </p>
        </div>
      )}

      {/* 추천 전략 요약 */}

      {recommendedStrategy && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-6">
          <p className="text-xs font-bold tracking-wider text-blue-600">
            RECOMMENDED STRATEGY
          </p>

          <h3 className="mt-2 text-xl font-bold text-blue-900">
            ⭐ {recommendedStrategy.title}
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-blue-800">
            기존 목표를 최대한 존중하기 위해
            추가 필요 예산이 가장 적은 검증된 전략을
            우선 추천합니다. 추가 예산이 동일하면
            가치 보존율과 월 예상 절약액을 비교합니다.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <MetricCard
              title="제안 목표 예산"
              value={formatMoney(
                recommendedStrategy.proposed_target_budget
              )}
              tone="blue"
            />

            <MetricCard
              title="예상 월 구독료"
              value={formatMoney(
                recommendedStrategy.monthly_cost
              )}
            />

            <MetricCard
              title="연간 예상 절약액"
              value={formatMoney(
                recommendedStrategy.yearly_savings
              )}
              tone="green"
            />
          </div>

          <p className="mt-4 text-xs font-semibold text-blue-700">
            사용자 승인 전까지 추천 상태로만 유지됩니다.
          </p>
        </div>
      )}

      {/* 대안 전략 비교표 */}

      {visibleAlternatives.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900">
            📋 대안 전략 비교
          </h3>

          <p className="mt-2 text-sm text-slate-500">
            독립 검증을 통과한 실제 대안 전략입니다.
          </p>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[850px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  {[
                    "전략",
                    "제안 예산",
                    "월 구독료",
                    "월 절약액",
                    "가치 보존율",
                    "독립 검증",
                  ].map((title) => (
                    <th
                      key={title}
                      className="whitespace-nowrap p-3 text-xs font-semibold text-slate-600"
                    >
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {visibleAlternatives.map((strategy) => (
                  <tr
                    key={strategy.id}
                    className={`border-b border-slate-100 ${
                      strategy.id === result.recommended_strategy_id
                        ? "bg-blue-50"
                        : ""
                    }`}
                  >
                    <td className="p-3 font-semibold">
                      {strategy.title}

                      {strategy.id === result.recommended_strategy_id && (
                        <span className="ml-2 text-xs text-blue-600">
                          추천
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap p-3">
                      {formatMoney(strategy.proposed_target_budget)}
                    </td>

                    <td className="whitespace-nowrap p-3">
                      {formatMoney(strategy.monthly_cost)}
                    </td>

                    <td className="whitespace-nowrap p-3 font-semibold text-emerald-600">
                      {formatMoney(strategy.monthly_savings)}
                    </td>

                    <td className="p-3 text-violet-600">
                      {strategy.optimization.total_value_score > 0
                        ? formatPercent(
                            strategy.value_retention_percentage
                          )
                        : "-"}
                    </td>

                    <td className="p-3 font-bold text-emerald-600">
                      PASS
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 개별 대안 전략 */}

      {visibleAlternatives.length > 0 && (
        <div className="space-y-5">
          <h3 className="text-xl font-bold text-slate-900">
            대안 전략 상세 분석
          </h3>

          {visibleAlternatives.map((strategy) => (
            <StrategyCard
              key={strategy.id}
              strategy={strategy}
              recommended={
                strategy.id === result.recommended_strategy_id
              }
              currentMonthlyCost={result.current_monthly_cost}
            />
          ))}
        </div>
      )}

      {result.status === "ALTERNATIVES_FOUND" &&
        visibleAlternatives.length !== result.alternatives.length && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            검증 조건을 충족하지 못한 대안 전략은
            화면에서 제외되었습니다.
          </div>
        )}

      {/* 실패 원인 상세 */}

      {result.status === "FAILED" &&
        result.failure_analysis.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5">
            <h3 className="font-bold text-red-800">
              실패 원인 상세
            </h3>

            <div className="mt-3 space-y-2">
              {result.failure_analysis.map((reason, index) => (
                <p
                  key={index}
                  className="text-sm leading-relaxed text-red-700"
                >
                  • {reason}
                </p>
              ))}
            </div>
          </div>
        )}

      {/* 전략 재수립 실행 기록 */}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900">
          🧠 전략 재수립 실행 기록
        </h3>

        <p className="mt-2 text-sm text-slate-500">
          전략 재수립 엔진이 실제로 수행한 작업 기록입니다.
        </p>

        <div className="mt-6 space-y-4">
          {result.steps.length === 0 && (
            <p className="text-sm text-slate-500">
              실행 기록이 없습니다.
            </p>
          )}

          {result.steps.map((step) => (
            <div
              key={step.step}
              className="flex items-start gap-3 rounded-xl border border-slate-200 p-4"
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  step.status === "success"
                    ? "bg-emerald-100 text-emerald-700"
                    : step.status === "error"
                    ? "bg-red-100 text-red-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {step.step}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-800">
                    {actionNames[step.action] ?? step.action}
                  </p>

                  <span
                    className={`text-xs font-bold ${
                      step.status === "success"
                        ? "text-emerald-600"
                        : step.status === "error"
                        ? "text-red-600"
                        : "text-slate-500"
                    }`}
                  >
                    {step.status === "success"
                      ? "SUCCESS"
                      : step.status === "error"
                      ? "ERROR"
                      : "SKIPPED"}
                  </span>
                </div>

                <p className="mt-2 break-words text-sm leading-relaxed text-slate-600">
                  {step.description}
                </p>

                <p className="mt-2 text-xs text-slate-400">
                  {formatDate(step.created_at)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 주의사항 */}

      {result.warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h3 className="font-bold text-amber-800">
            ⚠ 전략 재수립 주의사항
          </h3>

          <div className="mt-3 space-y-2">
            {result.warnings.map((warning, index) => (
              <p
                key={index}
                className="text-sm leading-relaxed text-amber-800"
              >
                • {warning}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* 최종 승인 안내 */}

      {result.requires_user_approval &&
        visibleAlternatives.length > 0 && (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-6">
            <h3 className="text-lg font-bold text-indigo-900">
              🔒 사용자 승인 대기
            </h3>

            <p className="mt-3 text-sm leading-relaxed text-indigo-800">
              AI Agent는 기존 목표의 미달성 원인을 분석하고
              필수 유지 조건을 보존하는 대안 전략을 생성했습니다.
              그러나 사용자의 기존 목표 예산을 임의로
              변경하지 않습니다.
            </p>

            <p className="mt-3 text-sm font-semibold text-indigo-700">
              현재 상태: 대안 전략 제안 완료 · 승인 필요
            </p>

            <p className="mt-2 text-xs text-indigo-600">
              실제 승인 및 전략 적용 기능은 아직 구현되지 않았습니다.
              실제 구독 해지나 결제 변경도 실행되지 않습니다.
            </p>
          </div>
        )}

      <p className="text-right text-xs text-slate-400">
        전략 재수립 완료: {formatDate(result.completed_at)}
      </p>
    </section>
  );
}
