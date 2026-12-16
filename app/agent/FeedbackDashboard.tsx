"use client";

import { useState } from "react";

import type {
  AgentFeedbackResult,
  FeedbackStrategyType,
  FeedbackPreferenceConfidence,
  RetrievedFeedback,
} from "../../lib/agentFeedback";

// ========================================
// 1. 컴포넌트 타입
// ========================================

type FeedbackDashboardProps = {
  result: AgentFeedbackResult | null;
};

// ========================================
// 2. 공통 유틸리티
// ========================================

function formatMoney(
  value: number | null
): string {
  if (value === null) {
    return "해당 없음";
  }

  return `${Math.round(value).toLocaleString("ko-KR")}원`;
}

function formatPercent(
  value: number | null
): string {
  if (value === null) {
    return "해당 없음";
  }

  return `${value.toFixed(2)}%`;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "날짜 확인 불가";
  }

  return date.toLocaleString("ko-KR");
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function getStrategyName(
  type: FeedbackStrategyType | null
): string {
  switch (type) {
    case "ORIGINAL_OPTIMIZATION":
      return "기존 목표 최적화 전략";

    case "MINIMUM_BUDGET":
      return "최소 예산 전략";

    case "BALANCED_BUDGET":
      return "비용과 서비스 가치 균형 전략";

    case "VALUE_PRESERVATION":
      return "서비스 가치 보존 전략";

    default:
      return "선택된 전략 없음";
  }
}

function getConfidenceName(
  confidence: FeedbackPreferenceConfidence
): string {
  switch (confidence) {
    case "INSUFFICIENT_DATA":
      return "데이터 부족";

    case "LOW":
      return "낮음";

    case "MODERATE":
      return "보통";

    default:
      return "판단 보류";
  }
}

// ========================================
// 3. 통계 카드
// ========================================

function StatCard({
  label,
  value,
  color = "text-white",
  description,
}: {
  label: string;
  value: string;
  color?: string;
  description?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-4">
      <p className="text-xs text-slate-400">
        {label}
      </p>

      <p className={`mt-2 text-2xl font-bold ${color}`}>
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

// ========================================
// 4. 점수 표시 컴포넌트
// ========================================

function ScoreBar({
  label,
  score,
  maximum,
  color,
}: {
  label: string;
  score: number;
  maximum: number;
  color: string;
}) {
  const percentage =
    maximum > 0
      ? clampPercent((score / maximum) * 100)
      : 0;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-xs text-slate-400">
          {label}
        </span>

        <span className="text-xs font-semibold text-slate-200">
          {score.toFixed(2)} / {maximum}
        </span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

// ========================================
// 5. 개별 피드백 카드
// ========================================

function FeedbackCard({
  item,
  index,
}: {
  item: RetrievedFeedback;
  index: number;
}) {
  const [expanded, setExpanded] = useState(false);

  const isApproved = item.status === "APPROVED";

  return (
    <article className="rounded-xl border border-slate-700 bg-slate-900/70 p-5">

      <div className="flex flex-wrap items-start justify-between gap-4">

        <div className="flex items-start gap-3">

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 font-bold text-violet-300">
            {index + 1}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">

              <h4 className="font-semibold text-white">
                {isApproved
                  ? getStrategyName(item.strategy_type)
                  : "제안된 전략 거절"}
              </h4>

              <span
                className={`rounded-full px-2 py-1 text-xs font-semibold ${
                  isApproved
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-rose-500/15 text-rose-300"
                }`}
              >
                {isApproved ? "APPROVED" : "REJECTED"}
              </span>

            </div>

            <p className="mt-2 text-xs text-slate-400">
              {formatDate(item.decided_at)}
            </p>
          </div>

        </div>

        <div className="text-right">
          <p className="text-xs text-slate-400">
            관련성 점수
          </p>

          <p className="mt-1 text-2xl font-bold text-violet-300">
            {item.score.total_score.toFixed(2)}
          </p>

          <p className="text-xs text-slate-500">
            / 100점
          </p>
        </div>

      </div>

      {isApproved ? (
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">

          <StatCard
            label="기존 목표 예산"
            value={formatMoney(
              item.original_target_budget
            )}
          />

          <StatCard
            label="승인 목표 예산"
            value={formatMoney(
              item.approved_target_budget
            )}
            color="text-violet-300"
          />

          <StatCard
            label="예상 월 구독료"
            value={formatMoney(item.monthly_cost)}
          />

          <StatCard
            label="월 예상 절약액"
            value={formatMoney(item.monthly_savings)}
            color="text-emerald-400"
          />

        </div>
      ) : (
        <div className="mt-5 rounded-lg border border-rose-500/20 bg-rose-500/5 p-4">

          <p className="text-sm text-rose-300">
            해당 실행에서 제안된 전략을 거절했습니다.
          </p>

          <p className="mt-2 text-xs text-slate-400">
            기존 목표 예산:{" "}
            {formatMoney(item.original_target_budget)}
          </p>

          <p className="mt-1 text-xs text-slate-400">
            거절된 제안 전략:{" "}
            {item.rejected_strategy_count}개
          </p>

          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            실행 전체에 대한 거절이며 특정 전략 유형을
            영구적으로 선호하지 않는다는 의미는 아닙니다.
          </p>

        </div>
      )}

      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="mt-4 w-full rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:bg-slate-800"
      >
        {expanded
          ? "상세 분석 접기 ▲"
          : "관련성 점수 및 상세 정보 보기 ▼"}
      </button>

      {expanded && (
        <div className="mt-4 space-y-4 rounded-xl border border-slate-700 bg-slate-950/70 p-4">

          <ScoreBar
            label="예산 유사도"
            score={item.score.budget_similarity}
            maximum={70}
            color="bg-violet-500"
          />

          <ScoreBar
            label="최근 의사결정"
            score={item.score.recency_score}
            maximum={30}
            color="bg-teal-500"
          />

          {isApproved && (
            <div className="space-y-2 border-t border-slate-800 pt-4 text-sm">

              <div className="flex justify-between gap-4">
                <span className="text-slate-400">
                  추가 승인 예산
                </span>

                <span className="text-violet-300">
                  {formatMoney(
                    item.additional_approved_budget
                  )}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-slate-400">
                  연간 예상 절약액
                </span>

                <span className="text-emerald-400">
                  {formatMoney(item.yearly_savings)}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-slate-400">
                  기존 목표 달성
                </span>

                <span
                  className={
                    item.original_goal_achieved
                      ? "text-emerald-400"
                      : "text-amber-400"
                  }
                >
                  {item.original_goal_achieved
                    ? "달성 가능"
                    : "미달성"}
                </span>
              </div>

              <div className="flex justify-between gap-4">
                <span className="text-slate-400">
                  승인 전략 목표 검증
                </span>

                <span className="text-emerald-400">
                  {item.alternative_goal_achieved
                    ? "달성 가능"
                    : "미달성"}
                </span>
              </div>

            </div>
          )}

          <div className="border-t border-slate-800 pt-3">
            <p className="text-xs text-slate-500">
              과거 Agent 실행 ID
            </p>

            <p className="mt-1 break-all font-mono text-xs text-slate-400">
              {item.run_id}
            </p>
          </div>

        </div>
      )}

    </article>
  );
}

// ========================================
// 6. 메인 피드백 대시보드
// ========================================

export default function FeedbackDashboard({
  result,
}: FeedbackDashboardProps) {

  if (!result) {
    return null;
  }

  // ----------------------------------------
  // 피드백 조회 실패
  // ----------------------------------------

  if (!result.success) {
    return (
      <section className="rounded-2xl border border-amber-500/30 bg-slate-950 p-6">

        <p className="text-xs font-semibold tracking-widest text-amber-400">
          AGENT FEEDBACK INTELLIGENCE
        </p>

        <h3 className="mt-2 text-lg font-bold text-white">
          사용자 피드백 검색 실패
        </h3>

        <p className="mt-3 text-sm text-slate-400">
          {result.error ??
            "사용자 피드백을 조회하지 못했습니다."}
        </p>

        <p className="mt-2 text-sm text-amber-300">
          과거 피드백 없이 현재 데이터를 기준으로
          기존 Agent 분석을 진행합니다.
        </p>

      </section>
    );
  }

  const statistics = result.statistics;

  const approvalRate = clampPercent(
    statistics.approval_rate ?? 0
  );

  const rejectionRate = clampPercent(
    statistics.rejection_rate ?? 0
  );

  const insufficientData =
    statistics.preference_confidence ===
    "INSUFFICIENT_DATA";

  const hasPreference =
    statistics.preferred_alternative_strategy !== null;

  // ----------------------------------------
  // 메인 UI
  // ----------------------------------------

  return (
    <section className="space-y-6 rounded-2xl border border-violet-500/20 bg-slate-950 p-5 text-white shadow-xl md:p-7">

      {/* 헤더 */}

      <div className="flex flex-wrap items-start justify-between gap-4">

        <div>

          <p className="text-xs font-semibold tracking-widest text-violet-400">
            HUMAN-IN-THE-LOOP FEEDBACK
          </p>

          <h2 className="mt-2 text-2xl font-bold text-violet-300">
            🧠 Agent Feedback Intelligence
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            과거 사용자 승인 및 거절 경험을 검색하고
            현재 분석에 참고할 수 있는 의사결정 정보를 제공합니다.
          </p>

        </div>

        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          검색 성공
        </span>

      </div>

      {/* 검색 통계 */}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

        <StatCard
          label="전체 후보 피드백"
          value={`${result.candidate_count}건`}
          description="최근 최대 50건"
        />

        <StatCard
          label="유효 피드백"
          value={`${result.valid_feedback_count}건`}
          color="text-emerald-400"
          description="저장 데이터 검증 통과"
        />

        <StatCard
          label="관련 피드백"
          value={`${result.retrieved_count}건`}
          color="text-violet-300"
          description="관련성 기준 Top-K 검색"
        />

        <StatCard
          label="검색 소요 시간"
          value={`${result.elapsed_ms.toLocaleString()}ms`}
          color="text-sky-300"
          description="피드백 조회 및 분석"
        />

      </div>

      {/* 유효하지 않은 기록 */}

      {result.invalid_feedback_count > 0 && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-300">
          유효하지 않은 피드백{" "}
          {result.invalid_feedback_count}건을
          분석에서 제외했습니다.
        </div>
      )}

      {/* 사용자 의사결정 분포 */}

      <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-5">

        <h3 className="font-semibold text-white">
          사용자 의사결정 분포
        </h3>

        <p className="mt-1 text-xs text-slate-400">
          검색된 관련 피드백뿐 아니라 전체 유효 기록을
          기준으로 집계합니다.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">

          <StatCard
            label="승인 경험"
            value={`${statistics.approved_count}건`}
            color="text-emerald-400"
          />

          <StatCard
            label="거절 경험"
            value={`${statistics.rejected_count}건`}
            color="text-rose-400"
          />

        </div>

        {statistics.total_decisions > 0 ? (
          <div className="mt-5">

            <div className="mb-2 flex justify-between gap-2 text-xs">

              <span className="text-emerald-400">
                승인 {formatPercent(statistics.approval_rate)}
              </span>

              <span className="text-rose-400">
                거절 {formatPercent(statistics.rejection_rate)}
              </span>

            </div>

            <div className="flex h-3 overflow-hidden rounded-full bg-slate-800">

              <div
                className="bg-emerald-500"
                style={{ width: `${approvalRate}%` }}
              />

              <div
                className="bg-rose-500"
                style={{ width: `${rejectionRate}%` }}
              />

            </div>

          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-400">
            아직 저장된 사용자 의사결정 기록이 없습니다.
          </p>
        )}

      </div>

      {/* 전략 승인 통계 */}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

        <StatCard
          label="기존 목표 전략 승인"
          value={`${statistics.original_strategy_approval_count}건`}
          color="text-sky-300"
        />

        <StatCard
          label="대안 전략 승인"
          value={`${statistics.alternative_strategy_approval_count}건`}
          color="text-violet-300"
        />

        <StatCard
          label="예산 증가 승인"
          value={`${statistics.increased_budget_approval_count}건`}
          color="text-amber-300"
        />

      </div>

      {/* 사용자 선호도 */}

      <div
        className={`rounded-xl border p-5 ${
          insufficientData
            ? "border-amber-500/30 bg-amber-500/5"
            : hasPreference
              ? "border-violet-500/30 bg-violet-500/5"
              : "border-slate-700 bg-slate-900/60"
        }`}
      >

        <p className="text-xs font-semibold tracking-wider text-slate-400">
          USER PREFERENCE ANALYSIS
        </p>

        <h3
          className={`mt-2 text-lg font-bold ${
            insufficientData
              ? "text-amber-300"
              : "text-violet-300"
          }`}
        >
          {hasPreference
            ? getStrategyName(
                statistics.preferred_alternative_strategy
              )
            : "사용자 선호도 판단 보류"}
        </h3>

        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          {statistics.preference_message}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">

          <StatCard
            label="선호도 신뢰 수준"
            value={getConfidenceName(
              statistics.preference_confidence
            )}
            color={
              insufficientData
                ? "text-amber-300"
                : "text-violet-300"
            }
          />

          <StatCard
            label="대안 전략 승인 표본"
            value={`${statistics.alternative_strategy_approval_count}건`}
            description="선호도 판단 최소 표본: 3건"
          />

        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          선호도 신뢰 수준은 의사결정 표본 수와
          전략 선택 비율을 기준으로 판단하며,
          AI 모델의 정확도나 통계적 신뢰구간을
          의미하지 않습니다.
        </p>

      </div>

      {/* 승인 전략 분포 */}

      <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-5">

        <h3 className="font-semibold text-white">
          전략 유형별 승인 분포
        </h3>

        <p className="mt-1 text-xs text-slate-400">
          전체 승인 기록 중 각 전략이 차지하는 비율입니다.
        </p>

        <div className="mt-5 space-y-5">

          {statistics.strategy_preferences.map(
            (strategy) => (
              <div key={strategy.strategy_type}>

                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">

                  <span className="text-sm text-slate-300">
                    {getStrategyName(strategy.strategy_type)}
                  </span>

                  <span className="text-xs font-semibold text-violet-300">
                    {strategy.approved_count}건 ·{" "}
                    {formatPercent(strategy.approval_share)}
                  </span>

                </div>

                <div className="h-2 overflow-hidden rounded-full bg-slate-800">

                  <div
                    className="h-full rounded-full bg-violet-500"
                    style={{
                      width: `${clampPercent(
                        strategy.approval_share
                      )}%`,
                    }}
                  />

                </div>

              </div>
            )
          )}

        </div>

      </div>

      {/* 승인 전략 금액 통계 */}

      <div>

        <h3 className="mb-3 font-semibold text-white">
          과거 승인 전략 금액 분석
        </h3>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

          <StatCard
            label="평균 추가 승인 예산"
            value={formatMoney(
              statistics.average_additional_approved_budget
            )}
            color="text-amber-300"
            description="예산 증가 승인 기록 기준"
          />

          <StatCard
            label="평균 승인 월 구독료"
            value={formatMoney(
              statistics.average_approved_monthly_cost
            )}
          />

          <StatCard
            label="평균 월 예상 절약액"
            value={formatMoney(
              statistics.average_expected_monthly_savings
            )}
            color="text-emerald-400"
          />

          <StatCard
            label="평균 연간 예상 절약액"
            value={formatMoney(
              statistics.average_expected_yearly_savings
            )}
            color="text-emerald-400"
          />

        </div>

        <p className="mt-3 text-xs text-slate-500">
          과거 승인 전략의 예상 금액이며 실제 절약 실적이나
          누적 절약액을 의미하지 않습니다.
        </p>

      </div>

      {/* 관련 피드백 목록 */}

      <div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">

          <h3 className="text-lg font-semibold text-white">
            현재 분석과 관련된 과거 피드백
          </h3>

          <span className="rounded-full bg-violet-500/10 px-3 py-1 text-xs text-violet-300">
            {result.retrieved_count}건 검색
          </span>

        </div>

        {result.feedback_available &&
        result.feedback.length > 0 ? (

          <div className="space-y-4">

            {result.feedback.map((item, index) => (
              <FeedbackCard
                key={item.run_id}
                item={item}
                index={index}
              />
            ))}

          </div>

        ) : (

          <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-5">

            <h4 className="font-semibold text-slate-300">
              관련 피드백 없음
            </h4>

            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              현재 목표 예산과 충분히 관련된 과거 의사결정
              기록을 찾지 못했습니다. 현재 사용자 목표와
              최신 구독 데이터를 기준으로 분석합니다.
            </p>

          </div>

        )}

      </div>

      {/* 검색 알고리즘 */}

      <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-5">

        <h3 className="font-semibold text-white">
          피드백 검색 알고리즘
        </h3>

        <p className="mt-2 break-all font-mono text-xs text-violet-300">
          {result.retrieval_method}
        </p>

        <div className="mt-5 space-y-4">

          <ScoreBar
            label="예산 유사도 가중치"
            score={70}
            maximum={100}
            color="bg-violet-500"
          />

          <ScoreBar
            label="최근 의사결정 가중치"
            score={30}
            maximum={100}
            color="bg-teal-500"
          />

        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">

          <StatCard
            label="최소 관련성 점수"
            value={`${result.minimum_score}점`}
          />

          <StatCard
            label="최대 검색 결과"
            value="5건"
          />

          <StatCard
            label="최대 조회 기록"
            value="50건"
          />

          <StatCard
            label="선호 전략 최소 비율"
            value="60%"
          />

        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          예산 유사도와 의사결정 시점의 가중합으로
          관련성 점수를 계산합니다. 자연어 의미 유사도나
          모델 재학습을 수행하는 방식은 아닙니다.
        </p>

      </div>

      {/* 경고 및 제한 사항 */}

      {result.warnings.length > 0 && (

        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-5">

          <h3 className="font-semibold text-amber-300">
            피드백 분석 참고 사항
          </h3>

          <div className="mt-3 space-y-2">

            {result.warnings.map((warning, index) => (
              <p
                key={index}
                className="text-sm leading-relaxed text-slate-400"
              >
                • {warning}
              </p>
            ))}

          </div>

        </div>

      )}

      {/* 피드백 활용 상태 */}

      <div
        className={`rounded-xl border p-5 ${
          result.feedback_available
            ? "border-emerald-500/20 bg-emerald-500/5"
            : "border-slate-700 bg-slate-900/60"
        }`}
      >

        <h3
          className={`font-semibold ${
            result.feedback_available
              ? "text-emerald-300"
              : "text-slate-300"
          }`}
        >
          {result.feedback_available
            ? "✓ 관련 피드백 컨텍스트 제공 대상"
            : "현재 분석에 참고할 관련 피드백 없음"}
        </h3>

        <div className="mt-3 space-y-2 text-sm text-slate-400">

          <p>✓ 현재 사용자 목표 및 제약 조건 우선</p>

          <p>✓ 과거 승인 기록으로 현재 승인 대체 금지</p>

          <p>✓ 독립적인 최적화 결과 검증 유지</p>

          <p>✓ 과거 승인 사유 및 자유 형식 문장 전달 제외</p>

          <p>✓ 실제 외부 구독 자동 해지 및 결제 변경 금지</p>

        </div>

      </div>

      {/* 푸터 */}

      <div className="border-t border-slate-800 pt-4">

        <p className="text-xs font-semibold text-slate-400">
          Human-in-the-Loop Feedback Memory
        </p>

        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          의사결정 기록 저장 · 관련 피드백 검색 ·
          사용자 선택 경향 분석 · 현재 전략 설명 및 비교 ·
          새로운 사용자 의사결정
        </p>

      </div>

    </section>
  );
}