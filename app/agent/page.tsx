"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { createClient } from "../../lib/supabase/client";

import {
  getSubscriptions,
  type Subscription,
} from "../../lib/subscriptions";

import type {
  OptimizationResult,
  ServiceScore,
} from "../../lib/subscriptionOptimizer";

import type {
  VerificationResult,
} from "../../lib/goalVerifier";

import type {
  StrategyReplanningResult,
} from "../../lib/strategyReplanner";

import VerificationDashboard from "./VerificationDashboard";
import StrategyReplanningDashboard from "./StrategyReplanningDashboard";
import ReliabilityDashboard, { type ReliabilityResult } from "./ReliabilityDashboard";
import MemoryDashboard, {
  type MemoryRetrievalResult,
} from "./MemoryDashboard";

import ApprovalDashboard from "./ApprovalDashboard";
import FeedbackDashboard from "./FeedbackDashboard";
import type { AgentFeedbackResult } from "../../lib/agentFeedback";

import type {
  SaveAgentMemoryResult,
} from "../../lib/agentMemory";

// ==========================================
// 1. 기본 설정 및 타입
// ==========================================

const REQUEST_TIMEOUT_MS = 390000;

type AgentStep = {
  step: number;
  tool: string;
  title: string;
  status: "success" | "error";
  description: string;
  created_at: string;
};

type Constraints = {
  target_budget: number | null;
  protected_service_ids: string[];
};

type AgentResult = {
  goal: string;
  answer: string;
  steps: AgentStep[];

  tool_call_count: number;
  successful_tool_count: number;
  failed_tool_count: number;

  completed_at: string;

  constraints: Constraints;
  effective_constraints: Constraints | null;

  optimization: OptimizationResult | null;

  verification: VerificationResult | null;

  verification_status:
    | "PASS"
    | "FAIL"
    | "INFEASIBLE"
    | "NOT_EXECUTED";

  goal_achieved: boolean | null;

  replanning: StrategyReplanningResult | null;

  replanning_status?: string;
  replanning_required?: boolean;
  alternative_count?: number;
  recommended_strategy_id?: string | null;
    requires_user_approval?: boolean;
    reliability?: ReliabilityResult | null;
  memory_retrieval?: MemoryRetrievalResult | null;
  memory?: SaveAgentMemoryResult | null;
  feedback?: AgentFeedbackResult | null;
};

type AgentResponse =
  | {
      success: true;
      result: AgentResult;
    }
  | {
      success: false;
      error: string;
      steps?: AgentStep[];
      verification?: VerificationResult | null;
      replanning?: StrategyReplanningResult | null;
      reliability?: ReliabilityResult | null;
      memory_retrieval?: MemoryRetrievalResult | null;
      feedback?: AgentFeedbackResult | null;
    };

// ==========================================
// 2. 사이드바 메뉴
// ==========================================

const menuItems = [
  { name: "대시보드", href: "/", icon: "📊" },
  { name: "구독 관리", href: "/", icon: "💳" },
  { name: "결제내역 분석", href: "/upload", icon: "📷" },
  { name: "결제 내역 관리", href: "/transactions", icon: "🧾" },
  { name: "사용량 진단", href: "/survey", icon: "📋" },
  { name: "AI 추천", href: "/recommendations", icon: "✨" },
  { name: "AI Agent", href: "/agent", icon: "🤖" },
  { name: "SMS 알림 설정", href: "/sms-settings", icon: "🔔" },
];

// ==========================================
// 3. 추천 목표
// ==========================================

const recommendedGoals = [
  {
    icon: "💰",
    title: "월 구독료 절약",
    description: "불필요한 구독을 분석하여 월 구독료를 절약합니다.",
    goal: "현재 구독 서비스와 사용량 설문을 분석하고 불필요한 구독 서비스를 추천해줘.",
    budget: "",
  },
  {
    icon: "🎯",
    title: "월 30,000원 이하",
    description: "목표 예산 내에서 최적의 구독 조합을 탐색합니다.",
    goal: "구독 조합 최적화 알고리즘을 실행하여 월 구독료를 30,000원 이하로 줄여줘.",
    budget: "30000",
  },
  {
    icon: "📉",
    title: "구독료 30% 절약",
    description: "현재 월 구독료 대비 30% 절약을 목표로 분석합니다.",
    goal: "현재 월 구독료를 계산하고 구독 조합 최적화 알고리즘을 실행하여 구독료를 최소 30% 절약할 수 있는 전략을 알려줘.",
    budget: "",
  },
  {
    icon: "🔍",
    title: "구독 가치 분석",
    description: "서비스별 이용 빈도와 필요성을 분석합니다.",
    goal: "현재 구독 서비스별 이용 횟수, 필요성, 향후 이용 계획을 분석하고 비용 대비 가치가 낮은 서비스를 알려줘.",
    budget: "",
  },
];

// ==========================================
// 4. Function Calling 도구
// ==========================================

const availableTools = [
  {
    icon: "📦",
    name: "get_subscriptions",
    title: "활성 구독 정보 조회",
    description: "현재 로그인한 사용자의 활성 구독 서비스를 조회합니다.",
  },
  {
    icon: "📋",
    name: "get_usage_surveys",
    title: "사용량 설문 조회",
    description: "구독 서비스별 최신 사용량 설문을 조회합니다.",
  },
  {
    icon: "🧮",
    name: "calculate_expenses",
    title: "구독 지출 계산",
    description: "월간 및 연간 구독 지출을 정확하게 계산합니다.",
  },
  {
    icon: "⚙️",
    name: "optimize_subscriptions",
    title: "구독 조합 최적화",
    description: "Knapsack과 Dynamic Programming을 이용하여 최적 구독 조합을 계산합니다.",
  },
  {
    icon: "🛡️",
    name: "verify_optimization",
    title: "독립적인 목표 달성 검증",
    description: "원본 데이터와 사용자 제약 조건을 기반으로 최적화 결과를 검증합니다.",
  },
  {
    icon: "🔄",
    name: "replan_strategy",
    title: "자율적인 전략 재수립",
    description: "목표 미달성 원인을 분석하고 대안 전략을 생성하여 재최적화 및 독립 재검증을 수행합니다.",
  },
];

// ==========================================
// 5. 공통 유틸리티
// ==========================================

function formatMoney(value: number | null | undefined) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "계산 불가";
  }

  return `${value.toLocaleString("ko-KR")}원`;
}

function formatNumber(value: number | null | undefined) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "-";
  }

  return value.toLocaleString("ko-KR");
}

function formatPercent(value: number | null | undefined) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "-";
  }

  return `${value.toFixed(2)}%`;
}

function formatDate(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleString("ko-KR");
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return minutes > 0
    ? `${minutes}분 ${remainingSeconds}초`
    : `${remainingSeconds}초`;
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
// 6. 공통 통계 카드
// ==========================================

function StatCard({
  title,
  value,
  description,
  tone = "default",
}: {
  title: string;
  value: string;
  description?: string;
  tone?: "default" | "blue" | "green" | "amber" | "violet";
}) {
  const colors = {
    default: "text-slate-900",
    blue: "text-blue-600",
    green: "text-emerald-600",
    amber: "text-amber-600",
    violet: "text-violet-600",
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">
        {title}
      </p>

      <p className={`mt-3 break-words text-2xl font-bold ${colors[tone]}`}>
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
// 7. 점수 그래프
// ==========================================

function ScoreBar({
  title,
  score,
  maximum,
  color,
}: {
  title: string;
  score: number | null;
  maximum: number;
  color: string;
}) {
  return (
    <div>
      <div className="mb-2 flex justify-between gap-2 text-xs">
        <span className="text-slate-600">{title}</span>

        <span className="font-semibold text-slate-700">
          {score === null ? "설문 없음" : `${score}/${maximum}`}
        </span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div
          className={`h-full rounded-full ${color}`}
          style={{
            width: `${getBarWidth(score ?? 0, maximum)}%`,
          }}
        />
      </div>
    </div>
  );
}

// ==========================================
// 8. 서비스 가치 점수 카드
// ==========================================

function ServiceScoreCard({
  service,
}: {
  service: ServiceScore;
}) {
  const isKeep = service.recommendation === "keep";

  const isCancelReview =
    service.recommendation === "cancel_review";

  const recommendationText = isKeep
    ? "유지 추천"
    : isCancelReview
    ? "해지 검토"
    : "판단 보류";

  const recommendationColor = isKeep
    ? "bg-emerald-100 text-emerald-700"
    : isCancelReview
    ? "bg-amber-100 text-amber-700"
    : "bg-slate-100 text-slate-600";

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-lg font-bold text-slate-900">
            {service.service_name}
          </h4>

          <p className="mt-1 text-sm text-slate-500">
            월 {formatMoney(service.monthly_price)}
          </p>
        </div>

        <span className={`rounded-full px-3 py-1 text-xs font-bold ${recommendationColor}`}>
          {recommendationText}
        </span>
      </div>

      {service.is_protected && (
        <p className="mt-3 rounded-lg bg-blue-50 p-2 text-xs font-semibold text-blue-700">
          🔒 필수 유지 서비스
        </p>
      )}

      <div className="mt-5 flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-600">
          종합 가치 점수
        </span>

        <span className="text-2xl font-bold text-blue-600">
          {service.total_score}
          <span className="text-sm text-slate-400">/100</span>
        </span>
      </div>

      <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-blue-500"
          style={{
            width: `${getBarWidth(service.total_score, 100)}%`,
          }}
        />
      </div>

      <div className="mt-5 space-y-4">
        <ScoreBar
          title="이용 빈도 점수"
          score={service.usage_score}
          maximum={40}
          color="bg-blue-500"
        />

        <ScoreBar
          title="필요성 점수"
          score={service.necessity_score}
          maximum={35}
          color="bg-violet-500"
        />

        <ScoreBar
          title="향후 이용 점수"
          score={service.future_score}
          maximum={25}
          color="bg-emerald-500"
        />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
        <div>
          <p className="text-xs text-slate-500">이용 횟수</p>
          <p className="mt-1 font-semibold">
            {service.usage_count === null
              ? "-"
              : `${service.usage_count}회`}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">필요성</p>
          <p className="mt-1 font-semibold">
            {service.usage_level ?? "-"}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">향후 이용 계획</p>
          <p className="mt-1 font-semibold">
            {service.answer ?? "-"}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">1,000원당 가치</p>
          <p className="mt-1 font-semibold">
            {service.value_per_1000won === null
              ? "-"
              : service.value_per_1000won.toFixed(2)}
          </p>
        </div>
      </div>

      {!service.has_survey && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-700">
          유효한 설문 데이터가 없어 임시 가치 점수가 적용되었습니다.
        </p>
      )}

      <p className="mt-4 text-sm leading-relaxed text-slate-600">
        {service.reason}
      </p>
    </article>
  );
}

// ==========================================
// 9. 제약 조건 검사 행
// ==========================================

function ValidationRow({
  title,
  passed,
  description,
}: {
  title: string;
  passed: boolean;
  description: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl bg-slate-50 p-4">
      <div>
        <p className="text-sm font-semibold text-slate-800">
          {title}
        </p>

        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {description}
        </p>
      </div>

      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
        passed
          ? "bg-emerald-100 text-emerald-700"
          : "bg-amber-100 text-amber-700"
      }`}>
        {passed ? "PASS" : "미충족"}
      </span>
    </div>
  );
}

// ==========================================
// 10. 구독 조합 최적화 대시보드
// ==========================================

function OptimizationDashboard({
  result,
}: {
  result: OptimizationResult;
}) {
  const maximumCost = Math.max(
    result.current_monthly_cost,
    result.optimized_monthly_cost ?? 0,
    result.target_budget,
    1
  );

  const valueRetention =
    result.total_value_score > 0 &&
    result.optimized_value_score !== null
      ? (result.optimized_value_score /
          result.total_value_score) * 100
      : null;

  const budgetGap = Math.max(
    0,
    result.protected_monthly_cost - result.target_budget
  );

  const costRows = [
    {
      title: "현재 월 구독료",
      value: result.current_monthly_cost,
      color: "bg-slate-400",
    },
    {
      title: "최적화 후 월 구독료",
      value: result.optimized_monthly_cost,
      color: "bg-blue-500",
    },
    {
      title: "목표 예산",
      value: result.target_budget,
      color: "bg-emerald-500",
    },
  ];

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              Optimization Engine
            </p>

            <h2 className="mt-2 text-2xl font-bold text-slate-900">
              ⚙️ 구독 조합 최적화 결과
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              {result.algorithm}
            </p>
          </div>

          <span className={`rounded-full px-4 py-2 text-sm font-bold ${
            result.feasible
              ? "bg-emerald-100 text-emerald-700"
              : "bg-amber-100 text-amber-700"
          }`}>
            {result.feasible ? "최적화 성공" : "목표 달성 불가능"}
          </span>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-slate-600">
          {result.message}
        </p>
      </div>

      {!result.feasible && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h3 className="text-lg font-bold text-amber-800">
            ⚠ 사용자 제약 조건 충돌
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-amber-700">
            필수 유지 서비스의 월 구독료가 목표 예산을 초과합니다.
            기존 조건을 동시에 충족하는 구독 조합이 없습니다.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <StatCard
              title="목표 예산"
              value={formatMoney(result.target_budget)}
            />

            <StatCard
              title="최소 필요 예산"
              value={formatMoney(result.protected_monthly_cost)}
              tone="blue"
            />

            <StatCard
              title="부족한 예산"
              value={formatMoney(budgetGap)}
              tone="amber"
            />
          </div>

          <p className="mt-4 text-sm font-semibold text-amber-800">
            독립 검증 및 전략 재수립 결과를 아래에서 확인해주세요.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="현재 월 구독료"
          value={formatMoney(result.current_monthly_cost)}
        />

        <StatCard
          title="최적화 후 월 구독료"
          value={formatMoney(result.optimized_monthly_cost)}
          tone="blue"
        />

        <StatCard
          title="월 예상 절약액"
          value={formatMoney(result.monthly_savings)}
          tone="green"
        />

        <StatCard
          title="연간 예상 절약액"
          value={formatMoney(result.yearly_savings)}
          tone="green"
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900">
          📊 구독 지출 비교
        </h3>

        <div className="mt-6 space-y-5">
          {costRows.map((row) => (
            <div key={row.title}>
              <div className="mb-2 flex justify-between gap-3 text-sm">
                <span className="text-slate-600">
                  {row.title}
                </span>

                <span className="font-bold">
                  {formatMoney(row.value)}
                </span>
              </div>

              <div className="h-4 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${row.color}`}
                  style={{
                    width: `${getBarWidth(
                      row.value ?? 0,
                      maximumCost
                    )}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <StatCard
            title="현재 연간 구독료"
            value={formatMoney(result.current_yearly_cost)}
          />

          <StatCard
            title="최적화 후 연간 구독료"
            value={formatMoney(result.optimized_yearly_cost)}
            tone="blue"
          />

          <StatCard
            title="예상 절약률"
            value={formatPercent(result.savings_percentage)}
            tone="green"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900">
          알고리즘 실행 통계
        </h3>

        <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard
            title="전체 서비스"
            value={`${result.total_service_count}개`}
          />

          <StatCard
            title="유지 추천"
            value={result.feasible
              ? `${result.keep_service_count}개`
              : "-"}
            tone="green"
          />

          <StatCard
            title="해지 검토"
            value={result.feasible
              ? `${result.cancel_review_count}개`
              : "-"}
            tone="amber"
          />

          <StatCard
            title="설문 미작성"
            value={`${result.missing_survey_count}개`}
          />

          <StatCard
            title="탐색 상태 수"
            value={formatNumber(result.evaluated_states)}
            tone="blue"
          />

          <StatCard
            title="전체 가치 점수"
            value={formatNumber(result.total_value_score)}
          />

          <StatCard
            title="최적화 가치 점수"
            value={formatNumber(result.optimized_value_score)}
            tone="violet"
          />

          <StatCard
            title="가치 보존율"
            value={formatPercent(valueRetention)}
            tone="violet"
          />
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          최적성은 설정된 가치 점수와 알고리즘의 탐색 조건을 기준으로 판단합니다.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900">
          사용자 제약 조건 검사
        </h3>

        <div className="mt-5 space-y-3">
          <ValidationRow
            title="목표 예산 충족"
            passed={result.budget_satisfied}
            description={`목표 예산: ${formatMoney(result.target_budget)}`}
          />

          <ValidationRow
            title="필수 유지 서비스 보존"
            passed={result.protected_services_satisfied}
            description={`필수 유지 서비스 비용: ${formatMoney(
              result.protected_monthly_cost
            )}`}
          />

          <ValidationRow
            title="알고리즘 최적 조합 탐색"
            passed={result.optimal}
            description="설정된 가치 점수를 최대화하는 구독 조합 탐색 결과입니다."
          />
        </div>

        <p className="mt-4 text-xs text-slate-500">
          위 항목은 최적화 엔진의 내부 검사 결과이며 독립 검증 결과는 별도 대시보드에서 제공합니다.
        </p>
      </div>

      {result.feasible ? (
        <>
          <div>
            <h3 className="mb-4 text-xl font-bold text-emerald-700">
              ✓ 유지 추천 서비스 ({result.keep_services.length}개)
            </h3>

            {result.keep_services.length === 0 ? (
              <p className="rounded-xl bg-white p-5 text-sm text-slate-500">
                유지 추천 서비스가 없습니다.
              </p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {result.keep_services.map((service) => (
                  <ServiceScoreCard
                    key={service.subscription_id}
                    service={service}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="mb-4 text-xl font-bold text-amber-700">
              ⚠ 해지 검토 서비스 ({result.cancel_review_services.length}개)
            </h3>

            {result.cancel_review_services.length === 0 ? (
              <p className="rounded-xl bg-white p-5 text-sm text-slate-500">
                해지 검토 서비스가 없습니다.
              </p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {result.cancel_review_services.map((service) => (
                  <ServiceScoreCard
                    key={service.subscription_id}
                    service={service}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div>
          <h3 className="mb-4 text-xl font-bold text-slate-900">
            전체 서비스 가치 분석
          </h3>

          <p className="mb-4 text-sm text-slate-500">
            기존 목표 조건이 충돌하여 유지 및 해지 추천은 확정하지 않습니다.
          </p>

          <div className="grid gap-4 lg:grid-cols-2">
            {result.all_services.map((service) => (
              <ServiceScoreCard
                key={service.subscription_id}
                service={service}
              />
            ))}
          </div>
        </div>
      )}

      {result.warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h3 className="font-bold text-amber-800">
            ⚠ 최적화 주의사항
          </h3>

          <div className="mt-3 space-y-2">
            {result.warnings.map((warning, index) => (
              <p
                key={index}
                className="text-sm leading-relaxed text-amber-700"
              >
                • {warning}
              </p>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-slate-500">
        예상 절약액은 추천 구독 조합을 실제로 적용할 경우의 예상 금액입니다.
        실제 구독 해지 또는 결제 변경은 수행하지 않습니다.
      </p>
    </section>
  );
}

// ==========================================
// 11. AI Agent 메인 페이지
// ==========================================

export default function AgentPage() {
  const router = useRouter();

  const [supabase] = useState(() => createClient());

  const [userEmail, setUserEmail] = useState("");

  const [subscriptions, setSubscriptions] =
    useState<Subscription[]>([]);

  const [dataLoading, setDataLoading] = useState(true);

  const [dataError, setDataError] = useState("");

  const [goal, setGoal] = useState("");

  const [targetBudget, setTargetBudget] = useState("");

  const [protectedServices, setProtectedServices] =
    useState<string[]>([]);

  const [isRunning, setIsRunning] = useState(false);

  const [agentResult, setAgentResult] =
    useState<AgentResult | null>(null);

  const [verificationResult, setVerificationResult] =
    useState<VerificationResult | null>(null);

  const [replanningResult, setReplanningResult] =
    useState<StrategyReplanningResult | null>(null);

  const [reliabilityResult, setReliabilityResult] =
    useState<ReliabilityResult | null>(null);

    const [memoryRetrievalResult, setMemoryRetrievalResult] =
    useState<MemoryRetrievalResult | null>(null);

    const [feedbackResult, setFeedbackResult] =
    useState<AgentFeedbackResult | null>(null);

  const [agentSteps, setAgentSteps] =
    useState<AgentStep[]>([]);

  const [errorMessage, setErrorMessage] = useState("");

  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [copyMessage, setCopyMessage] = useState("");

  const runningRef = useRef(false);

  const controllerRef = useRef<AbortController | null>(null);

  const resultRef = useRef<HTMLDivElement | null>(null);

  // ========================================
  // 12. 로그인 및 구독 데이터 조회
  // ========================================

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      try {
        setDataLoading(true);
        setDataError("");

        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (!mounted) {
          return;
        }

        if (error || !user) {
          router.replace("/login");
          return;
        }

        setUserEmail(user.email ?? "");

        const subscriptionData = await getSubscriptions();

        if (mounted) {
          setSubscriptions(subscriptionData ?? []);
        }
      } catch (error) {
        console.error("구독 데이터 조회 오류:", error);

        if (mounted) {
          setDataError("구독 데이터를 불러오지 못했습니다.");
        }
      } finally {
        if (mounted) {
          setDataLoading(false);
        }
      }
    }

    void initialize();

    return () => {
      mounted = false;
      controllerRef.current?.abort();
    };
  }, [router, supabase]);

  // ========================================
  // 13. 실행 시간 측정
  // ========================================

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const startedAt = Date.now();

    const timer = window.setInterval(() => {
      setElapsedSeconds(
        Math.floor((Date.now() - startedAt) / 1000)
      );
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isRunning]);

  // ========================================
  // 14. 구독 현황 및 제약 조건 계산
  // ========================================

  const activeSubscriptions = subscriptions.filter(
    (subscription) => subscription.is_active
  );

  const currentMonthly = activeSubscriptions.reduce(
    (sum, subscription) =>
      sum + Number(subscription.monthly_price),
    0
  );

  const currentYearly = currentMonthly * 12;

  const protectedMonthly = activeSubscriptions
    .filter((subscription) =>
      protectedServices.includes(subscription.id)
    )
    .reduce(
      (sum, subscription) =>
        sum + Number(subscription.monthly_price),
      0
    );

  const budgetValue =
    targetBudget.trim() === ""
      ? null
      : Number(targetBudget);

  const invalidBudget =
    budgetValue !== null &&
    (
      !Number.isSafeInteger(budgetValue) ||
      budgetValue < 0 ||
      budgetValue > 2147483647
    );

  const budgetConflict =
    budgetValue !== null &&
    !invalidBudget &&
    protectedMonthly > budgetValue;

  // ========================================
  // 15. 로그아웃
  // ========================================

  async function handleLogout() {
    controllerRef.current?.abort();

    const { error } = await supabase.auth.signOut();

    if (error) {
      setErrorMessage("로그아웃에 실패했습니다.");
      return;
    }

    router.replace("/login");
  }

  // ========================================
  // 16. 추천 목표 선택
  // ========================================

  function selectRecommendedGoal(
    recommendedGoal: string,
    recommendedBudget: string
  ) {
    if (isRunning) {
      return;
    }

    setGoal(recommendedGoal);
    setTargetBudget(recommendedBudget);
    setErrorMessage("");
  }

  // ========================================
  // 17. 필수 유지 서비스 선택
  // ========================================

  function toggleProtectedService(id: string) {
    if (isRunning) {
      return;
    }

    setProtectedServices((previous) =>
      previous.includes(id)
        ? previous.filter((serviceId) => serviceId !== id)
        : [...previous, id]
    );
  }

  // ========================================
  // 18. 결과 화면 이동
  // ========================================

  function scrollToResult() {
    window.setTimeout(() => {
      resultRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
  }

  // ========================================
  // 19. AI Agent 실행
  // ========================================

  async function handleRunAgent() {
    if (runningRef.current) {
      return;
    }

    const trimmedGoal = goal.trim();

    setErrorMessage("");
    setCopyMessage("");

    if (dataLoading || dataError) {
      setErrorMessage("구독 데이터를 먼저 확인해주세요.");
      return;
    }

    if (!userEmail) {
      setErrorMessage("로그인이 필요합니다.");
      return;
    }

    if (activeSubscriptions.length === 0) {
      setErrorMessage("활성 구독 서비스를 먼저 등록해주세요.");
      return;
    }

    if (!trimmedGoal) {
      setErrorMessage("AI Agent에게 전달할 목표를 입력해주세요.");
      return;
    }

    if (trimmedGoal.length > 1000) {
      setErrorMessage("목표는 1000자 이하로 입력해주세요.");
      return;
    }

    if (invalidBudget) {
      setErrorMessage("목표 예산은 올바른 정수로 입력해주세요.");
      return;
    }

    const activeIds = new Set(
      activeSubscriptions.map((subscription) => subscription.id)
    );

    if (
      protectedServices.some((id) => !activeIds.has(id))
    ) {
      setErrorMessage("필수 유지 서비스 목록을 다시 확인해주세요.");
      return;
    }

    // 제약 조건 충돌이 발생하더라도 실행을 허용합니다.
    // 전략 재수립 엔진에서 대안 전략을 생성합니다.

    runningRef.current = true;

    setIsRunning(true);
    setElapsedSeconds(0);

    // 이전 실행 결과 초기화

    setAgentResult(null);
    setAgentSteps([]);
    setVerificationResult(null);
    setReplanningResult(null);
    setReliabilityResult(null);
    setMemoryRetrievalResult(null);
    setFeedbackResult(null);

    const controller = new AbortController();

    controllerRef.current = controller;

    let timedOut = false;

    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        throw new Error("로그인 세션이 만료되었습니다.");
      }

      const response = await fetch("/api/agent", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },

        body: JSON.stringify({
          goal: trimmedGoal,
          targetBudget: budgetValue,
          protectedServiceIds: protectedServices,
        }),

        signal: controller.signal,
      });

      let data: AgentResponse;

      try {
        data = await response.json();
      } catch {
        throw new Error("서버 응답을 처리하지 못했습니다.");
      }

            if (data.success === false) {
        setReliabilityResult(data.reliability ?? null);

        setMemoryRetrievalResult(
          data.memory_retrieval ?? null
        );

        setFeedbackResult(
  data.feedback ?? null
);

        setAgentSteps(data.steps ?? []);

        setVerificationResult(
          data.verification ?? null
        );

        // 오류 응답의 전략은 정상 추천으로 표시하지 않습니다.

        setReplanningResult(null);

        throw new Error(
          data.error || "AI Agent 실행에 실패했습니다."
        );
      }

      if (!response.ok) {
        throw new Error("AI Agent 서버 오류가 발생했습니다.");
      }

      if (!data.result) {
        throw new Error("AI Agent 분석 결과가 없습니다.");
      }

            // 서버에서 반환한 실제 결과 저장

      setAgentResult(data.result);
      setReliabilityResult(data.result.reliability ?? null);

      setMemoryRetrievalResult(
        data.result.memory_retrieval ?? null
      );

      setFeedbackResult(
  data.result.feedback ?? null
);

      setAgentSteps(data.result.steps ?? []);

      setVerificationResult(
        data.result.verification ?? null
      );

      // 전략 재수립 결과 저장

      setReplanningResult(
        data.result.replanning ?? null
      );

      scrollToResult();
    } catch (error) {
      if (controller.signal.aborted) {
        setErrorMessage(
          timedOut
            ? "AI Agent 응답 시간이 초과되었습니다. 잠시 후 다시 시도해주세요."
            : "AI Agent 응답 대기를 취소했습니다. 서버 작업은 계속될 수 있습니다."
        );
      } else {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "AI Agent 실행 중 오류가 발생했습니다."
        );
      }

      scrollToResult();
    } finally {
      window.clearTimeout(timeout);

      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }

      runningRef.current = false;

      setIsRunning(false);
    }
  }

  // ========================================
  // 20. 실행 취소
  // ========================================

  function handleCancelAgent() {
    controllerRef.current?.abort();
  }

  // ========================================
  // 21. 결과 복사
  // ========================================

  async function handleCopyResult() {
    if (!agentResult?.answer) {
      return;
    }

    try {
      await navigator.clipboard.writeText(agentResult.answer);

      setCopyMessage("복사 완료");
    } catch {
      setCopyMessage("복사에 실패했습니다.");
    }
  }

  // ========================================
  // 22. 독립 검증 및 전략 재수립 상태
  // ========================================

  const verification =
    agentResult?.verification ??
    verificationResult;

  const validStatus =
    verification !== null &&
    verification.success &&
    verification.is_valid &&
    (
      verification.status === "PASS" ||
      verification.status === "INFEASIBLE"
    );

  const canShowOptimization =
    agentResult?.optimization !== null &&
    agentResult?.optimization !== undefined &&
    validStatus &&
    (
      agentResult.optimization.feasible
        ? verification?.status === "PASS" &&
          verification.goal_achieved
        : verification?.status === "INFEASIBLE" &&
          !verification.goal_achieved
    );

  const canShowReplanning =
    Boolean(agentResult) &&
    validStatus &&
    verification?.status === "INFEASIBLE" &&
    replanningResult !== null &&
    replanningResult.original_verification_status === "INFEASIBLE" &&
    !replanningResult.original_goal_achieved &&
    replanningResult.original_target_budget === verification.target_budget;

    const canShowAnswer =
    Boolean(agentResult) &&
    (
      !agentResult?.optimization ||
      canShowOptimization
    );

  // ========================================
  // Human-in-the-Loop 승인 가능 여부 판단
  // ========================================

  const approvalRunId =
    agentResult?.memory?.success === true
      ? agentResult.memory.run_id
      : null;

  // 기존 목표를 달성한 정상 최적화 전략

  const hasApprovableOriginalStrategy =
    Boolean(agentResult) &&
    canShowOptimization &&
    verification?.status === "PASS" &&
    verification.goal_achieved === true &&
    agentResult?.optimization?.success === true &&
    agentResult.optimization.feasible === true &&
    agentResult.optimization.optimal === true;

  // 기존 목표 달성 불가능 시 검증된 대안 전략

  const hasApprovableAlternativeStrategy =
    canShowReplanning &&
    replanningResult?.success === true &&
    replanningResult.status === "ALTERNATIVES_FOUND" &&
    replanningResult.requires_user_approval === true &&
    replanningResult.alternatives.length > 0 &&
    replanningResult.alternatives.some(
      (alternative) =>
        alternative.verification?.status === "PASS" &&
        alternative.verification?.success === true &&
        alternative.verification?.is_valid === true &&
        alternative.verification?.goal_achieved === true
    );

  // 승인할 수 있는 전략 존재 여부

  const hasApprovableStrategy =
    hasApprovableOriginalStrategy ||
    hasApprovableAlternativeStrategy;

  // 승인 대시보드 표시 조건

  const canShowApproval =
    !isRunning &&
    hasApprovableStrategy &&
    Boolean(approvalRunId);

  const successfulToolCount = agentSteps.filter(
    (step) => step.status === "success"
  ).length;

  const failedToolCount = agentSteps.filter(
    (step) => step.status === "error"
  ).length;

  function getServiceName(id: string) {
    return (
      subscriptions.find(
        (subscription) => subscription.id === id
      )?.service_name ?? id
    );
  }

  // ========================================
  // 23. 메인 화면
  // ========================================

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">

      {/* 사이드바 */}

      
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col overflow-y-auto bg-slate-950 p-6 text-white lg:flex">

        {/* 서비스 로고 */}

        <div>
          <Link
            href="/"
            className="text-2xl font-bold text-white"
          >
            SubGuard{" "}
            <span className="text-blue-400">
              AI 2.0
            </span>
          </Link>

          <p className="mt-2 text-sm text-slate-400">
            스마트 구독 관리 서비스
          </p>
        </div>

        {/* 사이드바 메뉴 */}

        <nav className="mt-8 space-y-2">

          {menuItems.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className={`block w-full rounded-lg px-4 py-3 text-left text-sm transition ${
                item.href === "/agent"
                  ? "bg-violet-600 font-semibold text-white"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              {item.name === "AI Agent"
                ? "Agentic AI"
                : item.name === "AI 추천"
                  ? "기본 AI 추천"
                  : item.name === "결제내역 분석"
                    ? "결제 내역 분석"
                    : item.name}
            </Link>
          ))}

        </nav>

        {/* 사용자 정보 */}

        <div className="mt-6 border-t border-slate-700 pt-5">

          <p className="truncate text-xs text-slate-400">
            {userEmail || "로그인 확인 중"}
          </p>

          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full rounded-lg bg-slate-800 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-slate-700"
          >
            로그아웃
          </button>

        </div>

        {/* AI 서비스 안내 */}

        <div className="mt-10 rounded-xl bg-slate-800 p-4">

          <p className="text-sm font-semibold text-violet-300">
            Agentic AI 구독 관리
          </p>

          <p className="mt-2 text-xs leading-5 text-slate-400">
            목표 기반 최적화와 자율적인 전략
            수립을 통해 구독 지출을 관리합니다.
          </p>

        </div>

      </aside>


      {/* 모바일 메뉴 */}

      <header className="border-b border-slate-200 bg-white p-4 lg:hidden">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-xl font-bold text-blue-600">
            SubGuard AI
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="text-sm font-semibold text-slate-600"
          >
            로그아웃
          </button>
        </div>

        <nav className="mt-4 flex gap-2 overflow-x-auto">
          {menuItems.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium ${
                item.href === "/agent"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {item.icon} {item.name}
            </Link>
          ))}
        </nav>
      </header>

      {/* 메인 콘텐츠 */}

      <main className="lg:ml-64">
        <div className="mx-auto max-w-7xl space-y-8 p-5 md:p-8">

          {/* 상단 소개 */}

          <section className="rounded-3xl bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-700 p-7 text-white shadow-lg md:p-10">
            <span className="rounded-full bg-white/15 px-4 py-2 text-xs font-semibold">
              SubGuard AI 2.0 · Agentic AI
            </span>

            <h1 className="mt-5 text-3xl font-extrabold md:text-4xl">
              🤖 AI Agent
            </h1>

            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-blue-100 md:text-base">
  사용자의 목표를 이해하고 실제 구독 데이터를 분석합니다.
  구독 조합 최적화, 독립적인 목표 달성 검증 및 자율적인 전략
  재수립을 통해 검증된 구독 관리 전략을 제공합니다.
</p>

{/* Agent 실행 이력 이동 버튼 */}

<div className="mt-5">
  <Link
    href="/agent/history"
    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/15 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/25"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>

    Agent 실행 이력
  </Link>
</div>


            <div className="mt-6 flex flex-wrap gap-2">
                            {[
                "Function Calling",
                "Goal-Based Agent",
                "Dynamic Programming",
                "Independent Verification",
                "Strategy Replanning",
                "Long-Term Memory",
                "Fault Tolerance",
                "Human-in-the-Loop",
                "Feedback Intelligence",
              ].map((label) => (
                <span
                  key={label}
                  className="rounded-full border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium"
                >
                  {label}
                </span>
              ))}
            </div>
          </section>

          {/* 구독 데이터 오류 */}

          {dataError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {dataError}
            </div>
          )}

          {/* 현재 구독 현황 */}

          <section className="grid gap-4 md:grid-cols-3">
            <StatCard
              title="현재 월 구독료"
              value={dataLoading
                ? "불러오는 중..."
                : dataError
                ? "-"
                : formatMoney(currentMonthly)}
              tone="blue"
            />

            <StatCard
              title="활성 구독 서비스"
              value={dataLoading
                ? "불러오는 중..."
                : dataError
                ? "-"
                : `${activeSubscriptions.length}개`}
            />

            <StatCard
              title="현재 연간 구독료"
              value={dataLoading
                ? "불러오는 중..."
                : dataError
                ? "-"
                : formatMoney(currentYearly)}
              tone="violet"
            />
          </section>

          {/* 사용자 목표 입력 */}

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900">
              🎯 AI Agent 목표 설정
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              원하는 구독 관리 목표를 자연어로 입력해주세요.
            </p>

            <textarea
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              disabled={isRunning}
              maxLength={1000}
              rows={5}
              placeholder="예: 필수 유지 서비스를 보존하면서 월 구독료를 30,000원 이하로 줄여줘."
              className="mt-5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
            />

            <p className="mt-2 text-right text-xs text-slate-400">
              {goal.length}/1000
            </p>

            <h3 className="mt-5 font-semibold text-slate-800">
              추천 목표
            </h3>

            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {recommendedGoals.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  disabled={isRunning}
                  onClick={() =>
                    selectRecommendedGoal(item.goal, item.budget)
                  }
                  className="rounded-xl border border-slate-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50 disabled:opacity-50"
                >
                  <span className="text-2xl">{item.icon}</span>

                  <p className="mt-3 text-sm font-bold">
                    {item.title}
                  </p>

                  <p className="mt-2 text-xs leading-relaxed text-slate-500">
                    {item.description}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* 구조화된 사용자 제약 조건 */}

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900">
              🔒 사용자 제약 조건
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              목표 예산과 반드시 유지할 서비스를 설정할 수 있습니다.
            </p>

            <div className="mt-6">
              <label
                htmlFor="target-budget"
                className="text-sm font-semibold text-slate-700"
              >
                목표 월 구독료
              </label>

              <div className="mt-3 flex items-center gap-3">
                <input
                  id="target-budget"
                  type="number"
                  min={0}
                  max={2147483647}
                  step={1}
                  value={targetBudget}
                  disabled={isRunning}
                  onChange={(event) =>
                    setTargetBudget(event.target.value)
                  }
                  placeholder="예: 30000"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-blue-500 disabled:opacity-50"
                />

                <span className="text-sm font-semibold text-slate-500">
                  원
                </span>
              </div>

              <p className="mt-2 text-xs text-slate-500">
                비워두면 AI Agent가 자연어 목표를 분석합니다.
                직접 입력한 예산은 우선 적용됩니다.
              </p>

              {invalidBudget && (
                <p className="mt-2 text-xs font-semibold text-red-600">
                  목표 예산은 0원 이상의 올바른 정수로 입력해주세요.
                </p>
              )}
            </div>

            <div className="mt-7">
              <h3 className="text-sm font-semibold text-slate-700">
                필수 유지 서비스
              </h3>

              <p className="mt-2 text-xs text-slate-500">
                선택한 서비스는 원래 목표 및 대안 전략에서 유지해야 합니다.
              </p>

              {dataLoading ? (
                <p className="mt-4 text-sm text-slate-500">
                  구독 데이터를 불러오는 중입니다.
                </p>
              ) : activeSubscriptions.length === 0 ? (
                <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                  등록된 활성 구독 서비스가 없습니다.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {activeSubscriptions.map((subscription) => {
                    const selected = protectedServices.includes(
                      subscription.id
                    );

                    return (
                      <label
                        key={subscription.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${
                          selected
                            ? "border-blue-400 bg-blue-50"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={isRunning}
                          onChange={() =>
                            toggleProtectedService(subscription.id)
                          }
                          className="h-4 w-4 accent-blue-600"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-800">
                            {subscription.service_name}
                          </p>

                          <p className="mt-1 text-xs text-slate-500">
                            월 {formatMoney(Number(subscription.monthly_price))}
                          </p>
                        </div>

                        {selected && <span>🔒</span>}
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() =>
                    setProtectedServices(
                      activeSubscriptions.map((subscription) => subscription.id)
                    )
                  }
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  전체 선택
                </button>

                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => setProtectedServices([])}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  전체 해제
                </button>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <StatCard
                  title="필수 유지 서비스"
                  value={`${protectedServices.length}개`}
                />

                <StatCard
                  title="필수 유지 월 구독료"
                  value={formatMoney(protectedMonthly)}
                  tone="blue"
                />
              </div>
            </div>

            {/* 제약 조건 충돌 안내 */}

            {budgetConflict && (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="font-bold text-amber-800">
                  ⚠ 목표 예산과 필수 유지 조건이 충돌합니다.
                </p>

                <p className="mt-2 text-sm leading-relaxed text-amber-700">
                  필수 유지 서비스 비용은 {formatMoney(protectedMonthly)}이며,
                  목표 예산은 {formatMoney(budgetValue)}입니다.
                </p>

                <p className="mt-2 text-sm font-semibold text-amber-800">
                  AI Agent 실행 시 목표 미달성 원인을 검증하고
                  필수 유지 조건을 보존하는 대안 전략을 탐색합니다.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleRunAgent}
              disabled={
                isRunning ||
                dataLoading ||
                Boolean(dataError) ||
                invalidBudget ||
                !goal.trim() ||
                activeSubscriptions.length === 0
              }
              className="mt-6 w-full rounded-xl bg-blue-600 px-5 py-4 font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {isRunning
                ? "AI Agent 분석 진행 중..."
                : "🤖 AI Agent 실행"}
            </button>
          </section>

          {/* Function Calling 도구 목록 */}

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900">
                🧰 AI Agent 사용 가능 도구
              </h2>

              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                {availableTools.length}개 도구
              </span>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {availableTools.map((tool) => (
                <div
                  key={tool.name}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                >
                  <span className="text-2xl">{tool.icon}</span>

                  <h3 className="mt-3 text-sm font-bold text-slate-800">
                    {tool.title}
                  </h3>

                  <p className="mt-2 break-all font-mono text-xs text-blue-600">
                    {tool.name}
                  </p>

                  <p className="mt-2 text-xs leading-relaxed text-slate-500">
                    {tool.description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 실행 중 상태 */}

          {isRunning && (
            <section className="rounded-2xl border border-blue-200 bg-white p-7 text-center shadow-sm">
              <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />

              <h2 className="mt-5 text-xl font-bold text-slate-900">
                AI Agent가 목표를 분석하고 있습니다.
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-slate-500">
                데이터 조회, 최적화, 독립 검증 및 필요한 경우
                전략 재수립을 수행합니다.
              </p>

              <p className="mt-4 text-2xl font-bold text-blue-600">
                {formatDuration(elapsedSeconds)}
              </p>

              <p className="mt-3 text-xs text-slate-400">
                Gemini API 응답 및 실행 도구 수에 따라 시간이 달라질 수 있습니다.
              </p>

              <button
                type="button"
                onClick={handleCancelAgent}
                className="mt-5 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                응답 대기 취소
              </button>
            </section>
          )}

          {/* 분석 결과 영역 */}

          <div ref={resultRef} className="scroll-mt-6 space-y-6">

            {/* 오류 메시지 */}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 p-5"
              >
                <h3 className="font-bold text-red-800">
                  AI Agent 실행 안내
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-red-700">
                  {errorMessage}
                </p>
              </div>
            )}

            {/* 실행 통계 */}

            {(agentResult || agentSteps.length > 0) && (
              <section className="space-y-4">
                <h2 className="text-xl font-bold text-slate-900">
                  📊 AI Agent 실행 통계
                </h2>

                <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                  <StatCard
                    title="전체 도구 실행"
                    value={`${agentResult?.tool_call_count ?? agentSteps.length}회`}
                    tone="blue"
                  />

                  <StatCard
                    title="성공한 도구"
                    value={`${agentResult?.successful_tool_count ?? successfulToolCount}회`}
                    tone="green"
                  />

                  <StatCard
                    title="실패한 도구"
                    value={`${agentResult?.failed_tool_count ?? failedToolCount}회`}
                    tone="amber"
                  />

                  <StatCard
                    title="실행 시간"
                    value={formatDuration(elapsedSeconds)}
                  />
                </div>
              </section>
            )}

            {/* 실제 도구 실행 기록 */}

            {agentSteps.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900">
                  🧠 AI Agent 실행 기록
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  AI Agent 및 서버가 실제로 수행한 도구 실행 기록입니다.
                </p>

                <div className="mt-6 space-y-4">
                  {agentSteps.map((step, index) => (
                    <div
                      key={`${step.step}-${index}`}
                      className="flex items-start gap-4 rounded-xl border border-slate-200 p-4"
                    >
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        step.status === "success"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-red-100 text-red-700"
                      }`}>
                        {step.step}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-bold text-slate-800">
                            {step.title}
                          </h3>

                          <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                            step.status === "success"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-red-100 text-red-700"
                          }`}>
                            {step.status === "success"
                              ? "SUCCESS"
                              : "ERROR"}
                          </span>
                        </div>

                        <p className="mt-2 break-all font-mono text-xs text-blue-600">
                          {step.tool}
                        </p>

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
              </section>
            )}

            {/* 사용자 목표 및 실제 적용 조건 */}

            {agentResult && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900">
                  🎯 사용자 목표 및 적용 조건
                </h2>

                <div className="mt-4 rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    사용자 입력 목표
                  </p>

                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {agentResult.goal}
                  </p>
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="font-bold text-slate-800">
                      직접 입력한 제약 조건
                    </h3>

                    <p className="mt-3 text-sm text-slate-600">
                      목표 예산:{" "}
                      {agentResult.constraints.target_budget === null
                        ? "별도 입력 없음"
                        : formatMoney(
                            agentResult.constraints.target_budget
                          )}
                    </p>

                    <p className="mt-3 text-sm text-slate-600">
                      필수 유지 서비스:
                    </p>

                    <div className="mt-2 flex flex-wrap gap-2">
                      {agentResult.constraints.protected_service_ids.length === 0
                        ? <span className="text-xs text-slate-400">선택 없음</span>
                        : agentResult.constraints.protected_service_ids.map(
                            (id) => (
                              <span
                                key={id}
                                className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700"
                              >
                                {getServiceName(id)}
                              </span>
                            )
                          )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                    <h3 className="font-bold text-blue-900">
                      최적화에 실제 적용된 조건
                    </h3>

                    {agentResult.effective_constraints ? (
                      <>
                        <p className="mt-3 text-sm text-blue-800">
                          목표 예산:{" "}
                          {formatMoney(
                            agentResult.effective_constraints.target_budget
                          )}
                        </p>

                        <p className="mt-3 text-sm text-blue-800">
                          필수 유지 서비스:
                        </p>

                        <div className="mt-2 flex flex-wrap gap-2">
                          {agentResult.effective_constraints.protected_service_ids.length === 0
                            ? <span className="text-xs text-blue-500">선택 없음</span>
                            : agentResult.effective_constraints.protected_service_ids.map(
                                (id) => (
                                  <span
                                    key={id}
                                    className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-blue-700"
                                  >
                                    {getServiceName(id)}
                                  </span>
                                )
                              )}
                        </div>
                      </>
                    ) : (
                      <p className="mt-3 text-sm text-blue-700">
                        최적화가 실행되지 않았습니다.
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

                        {/* AI Agent 장기 기억 분석 대시보드 */}

            {/* AI Agent 장기 기억 분석 대시보드 */}

<MemoryDashboard
  result={memoryRetrievalResult}
/>

{/* 사용자 의사결정 기반 피드백 대시보드 */}

<FeedbackDashboard
  result={feedbackResult}
/>

            {/* 기존 최적화 대시보드 */}

            {canShowOptimization && agentResult?.optimization && (
              <OptimizationDashboard
                result={agentResult.optimization}
              />
            )}

            {agentResult && !agentResult.optimization && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="font-bold text-slate-800">
                  최적화 미실행
                </h3>

                <p className="mt-2 text-sm text-slate-500">
                  이번 목표에서는 구독 조합 최적화 도구가 실행되지 않았습니다.
                </p>
              </div>
            )}

            {agentResult?.optimization && !canShowOptimization && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
                <h3 className="font-bold text-red-800">
                  최적화 결과 표시 제한
                </h3>

                <p className="mt-2 text-sm text-red-700">
                  독립 검증이 완료되지 않았거나 결과가 유효하지 않아
                  최적화 추천을 표시하지 않습니다.
                </p>
              </div>
            )}

            {/* 독립 검증 대시보드 */}

            {verification && (
              <VerificationDashboard
                result={verification}
              />
            )}

            {agentResult && !verification && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="font-bold text-slate-800">
                  🛡️ 독립 검증 미실행
                </h3>

                <p className="mt-2 text-sm text-slate-500">
                  이번 요청에서는 독립 검증 도구가 실행되지 않았습니다.
                </p>
              </div>
            )}

            {/* ==================================
                신규 전략 재수립 대시보드
                ================================== */}

            {canShowReplanning && replanningResult && (
              <StrategyReplanningDashboard
                result={replanningResult}
              />
            )}

            {/* 기존 목표 달성: 전략 재수립 불필요 */}

            {agentResult &&
              verification?.status === "PASS" &&
              validStatus &&
              verification.goal_achieved &&
              !replanningResult && (
                <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">
                    Strategy Replanning
                  </p>

                  <h2 className="mt-2 text-xl font-bold text-emerald-800">
                    ✓ 전략 재수립 불필요
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-emerald-700">
                    기존 최적화 결과가 독립 검증을 통과했습니다.
                    사용자의 원래 목표와 필수 유지 조건을 충족하므로
                    새로운 대안 전략을 생성할 필요가 없습니다.
                  </p>

                  <div className="mt-4 rounded-xl bg-white p-4">
                    <p className="text-sm font-semibold text-emerald-700">
                      원래 목표: 달성
                    </p>

                    <p className="mt-2 text-sm text-slate-600">
                      전략 재수립 상태: NOT_EXECUTED
                    </p>
                  </div>
                </section>
              )}

            {/* 전략 재수립 결과 누락 또는 불일치 */}

            {agentResult &&
              verification?.status === "INFEASIBLE" &&
              !canShowReplanning && (
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
                  <h2 className="text-xl font-bold text-amber-800">
                    ⚠ 전략 재수립 결과 확인 필요
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-amber-700">
                    기존 목표가 달성 불가능한 상태이지만
                    유효한 전략 재수립 결과를 확인하지 못했습니다.
                    검증되지 않은 대안은 표시하지 않습니다.
                  </p>
                </section>
              )}

            {/* 최적화 미실행 시 재수립 안내 */}

            {agentResult &&
              !agentResult.optimization &&
              !replanningResult && (
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h3 className="font-bold text-slate-800">
                    🔄 전략 재수립 미실행
                  </h3>

                  <p className="mt-2 text-sm text-slate-500">
                    이번 요청에서는 최적화 및 전략 재수립이 실행되지 않았습니다.
                  </p>
                </section>
              )}

            {/* 독립 검증 실패 시 전략 차단 */}

            {verification?.status === "FAIL" && (
              <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
                <h3 className="font-bold text-red-800">
                  전략 재수립 및 추천 결과 차단
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-red-700">
                  독립 검증에서 오류가 발견되었습니다.
                  검증 오류를 숨기기 위한 목표 예산 변경이나
                  대안 전략 적용은 수행하지 않습니다.
                </p>
              </section>
            )}

            <ReliabilityDashboard result={reliabilityResult} />

            {/* Gemini 최종 답변 */}

            {canShowAnswer && agentResult && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
                      AI Agent Final Report
                    </p>

                    <h2 className="mt-2 text-xl font-bold text-slate-900">
                      ✨ AI Agent 최종 분석 결과
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyResult}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    {copyMessage || "📋 결과 복사"}
                  </button>
                </div>

                <div className="mt-5 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-5 text-sm leading-8 text-slate-700">
                  {agentResult.answer}
                </div>

                <p className="mt-4 text-right text-xs text-slate-400">
                  분석 완료: {formatDate(agentResult.completed_at)}
                </p>
              </section>
            )}

                        {/* ==================================
                Human-in-the-Loop 승인 대시보드
                ================================== */}

            {canShowApproval && approvalRunId && (
              <ApprovalDashboard
                key={approvalRunId}
                runId={approvalRunId}
              />
            )}

            {/* 실행 이력 저장 실패 시 승인 차단 */}

            {!isRunning &&
              hasApprovableStrategy &&
              !approvalRunId && (
                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-600">
                    Human-in-the-Loop
                  </p>

                  <h2 className="mt-2 text-xl font-bold text-amber-800">
                    ⚠ 사용자 승인 기능 이용 불가
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-amber-700">
                    검증된 구독 관리 전략이 존재하지만
                    AI Agent 실행 이력을 정상적으로
                    저장하지 못했습니다.
                  </p>

                  <p className="mt-3 text-sm leading-relaxed text-amber-700">
                    안전한 의사결정 기록을 위해
                    실행 ID가 없는 전략은 승인하거나
                    거절할 수 없습니다.
                  </p>

                  <p className="mt-4 text-sm font-semibold text-amber-800">
                    AI Agent 분석을 다시 실행해주세요.
                  </p>
                </section>
              )}

            {/* 승인 가능한 전략이 없는 경우 */}

            {!isRunning &&
              agentResult &&
              !hasApprovableStrategy && (
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Human-in-the-Loop
                  </p>

                  <h3 className="mt-2 font-bold text-slate-800">
                    사용자 의사결정 미실행
                  </h3>

                  <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    이번 분석에서는 사용자가 승인할 수 있는
                    검증된 구독 최적화 전략이 생성되지 않았습니다.
                  </p>
                </section>
              )}

            {/* 사용자 승인 및 안전성 안내 */}

            {agentResult && (
              <section className="rounded-2xl border border-indigo-100 bg-indigo-50 p-6">
                <h3 className="font-bold text-indigo-900">
                  🔒 사용자 승인 및 안전성
                </h3>

                <p className="mt-3 text-sm leading-relaxed text-indigo-800">
                  AI Agent는 실제 구독 데이터를 기반으로
                  최적화 결과와 대안 전략을 제안합니다.
                  사용자는 검증된 전략을 직접 선택하고
                  승인하거나 거절할 수 있습니다.
                </p>

                <div className="mt-4 space-y-2 rounded-xl bg-white p-4 text-sm text-indigo-800">
                  <p>
                    ✓ 독립 검증을 통과한 전략만 승인 가능
                  </p>

                  <p>
                    ✓ 사용자 인증 및 실행 이력 소유권 검사
                  </p>

                  <p>
                    ✓ 최종 승인 직전 독립 재검증
                  </p>

                  <p>
                    ✓ 중복 의사결정 저장 방지
                  </p>

                  <p>
                    ✓ 사용자 의사결정 기록 저장
                  </p>
                </div>

                <p className="mt-4 text-xs leading-relaxed text-indigo-600">
                  전략 승인은 구독 관리 계획에 대한
                  사용자 의사결정을 의미합니다.
                  실제 외부 구독 서비스의 자동 해지,
                  결제 변경 또는 구독 상태 변경은
                  수행하지 않습니다.
                  표시된 절약액은 예상 금액입니다.
                </p>
              </section>
            )}
          </div>

          {/* 하단 안내 */}

          <footer className="border-t border-slate-200 py-6 text-center">
            <p className="text-sm font-semibold text-slate-600">
              SubGuard AI 2.0
            </p>

                        <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Goal-Based Agent · Function Calling · Optimization ·
              Independent Verification · Strategy Replanning ·
              Fault Tolerance · Long-Term Memory · Human-in-the-Loop
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}