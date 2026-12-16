
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";

type AgentServiceScore = {
  subscription_id: string;
  service_name: string;
  monthly_price: number;
  total_score: number;
  is_protected: boolean;
  has_survey: boolean;
  recommendation: "keep" | "cancel_review" | "undecided";
  reason: string;
};

type Optimization = {
  current_monthly_cost: number;
  optimized_monthly_cost: number | null;
  monthly_savings: number | null;
  yearly_savings: number | null;
  savings_percentage: number | null;
  target_budget: number;
  all_services: AgentServiceScore[];
};

type Alternative = {
  id: string;
  title: string;
  proposed_target_budget: number;
  monthly_cost: number;
  monthly_savings: number;
  yearly_savings: number;
  optimization: Optimization;
  verification: {
    status: string;
  };
};

type StoredResult = {
  optimization: Optimization | null;
  verification_status: string;
  goal_achieved: boolean | null;
  replanning_status: string;
  replanning?: {
    alternatives: Alternative[];
    recommended_strategy_id: string | null;
  } | null;
};

type AgentRun = {
  id: string;
  goal: string;
  created_at: string;
  result: StoredResult;
};

type Approval = {
  status: string;
  strategy_title: string | null;
  approved_target_budget: number | null;
  monthly_cost: number | null;
  monthly_savings: number | null;
  yearly_savings: number | null;
  strategy_snapshot: {
    optimization?: Optimization;
  } | null;
};

type Props = {
  currentMonthly: number;
  dataLoading: boolean;
};

const money = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value)
    ? `${value.toLocaleString("ko-KR")}원`
    : "-";

function Metric({
  title,
  value,
  highlight = false,
}: {
  title: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-800/80 p-5">
      <p className="text-sm text-slate-400">
        {title}
      </p>

      <p
        className={`mt-3 text-2xl font-bold ${
          highlight
            ? "text-emerald-400"
            : "text-white"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

export default function AgentOverview({
  currentMonthly,
  dataLoading,
}: Props) {
  const [run, setRun] =
    useState<AgentRun | null>(null);

  const [approval, setApproval] =
    useState<Approval | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [refreshKey, setRefreshKey] =
    useState(0);

  useEffect(() => {
    const supabase = createClient();

    let active = true;

    async function loadOverview() {
      setLoading(true);
      setError("");
      setRun(null);
      setApproval(null);

      try {
        const {
          data: authData,
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !authData.user) {
          throw new Error(
            "로그인이 필요합니다."
          );
        }

        const {
          data: runs,
          error: runError,
        } = await supabase
          .from("agent_runs")
          .select(
            "id, goal, created_at, result"
          )
          .eq("user_id", authData.user.id)
          .eq("status", "completed")
          .order("created_at", {
            ascending: false,
          })
          .limit(50);

        if (runError) {
          throw new Error(runError.message);
        }

        if (!active) return;

        const records =
          (runs ?? []) as AgentRun[];

        const latest = records.find(
          (item) =>
            item.result?.optimization &&
            (
              item.result.verification_status ===
                "PASS" ||
              item.result.verification_status ===
                "INFEASIBLE"
            )
        );

        if (!latest) return;

        const {
          data: approvalData,
          error: approvalError,
        } = await supabase
          .from("agent_approvals")
          .select(
  `
  status,
  strategy_title,
  approved_target_budget,
  monthly_cost,
  monthly_savings,
  yearly_savings,
  strategy_snapshot
  `
)
          .eq("user_id", authData.user.id)
          .eq("run_id", latest.id)
          .maybeSingle();

        if (approvalError) {
          throw new Error(
            approvalError.message
          );
        }

        if (!active) return;

        setRun(latest);

        setApproval(
          approvalData as Approval | null
        );
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Agent 분석 기록을 불러오지 못했습니다."
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadOverview();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const result = run?.result;

  const optimization =
    result?.optimization;

  const originalPassed =
    result?.verification_status === "PASS" &&
    result?.goal_achieved === true;

  const originalInfeasible =
    result?.verification_status ===
    "INFEASIBLE";

  const recommendedAlternative =
    result?.replanning?.alternatives.find(
      (item) =>
        item.id ===
          result.replanning?.recommended_strategy_id &&
        item.verification.status === "PASS"
    );

  const approved =
    approval?.status === "APPROVED";

  const rejected =
    approval?.status === "REJECTED";

  const previousMonthly =
    optimization?.current_monthly_cost ?? null;

  const optimizedMonthly = approved
    ? approval.monthly_cost
    : originalPassed
      ? optimization?.optimized_monthly_cost ?? null
      : recommendedAlternative?.monthly_cost ?? null;

  const monthlySavings = approved
    ? approval.monthly_savings
    : originalPassed
      ? optimization?.monthly_savings ?? null
      : recommendedAlternative?.monthly_savings ?? null;

  const yearlySavings = approved
    ? approval.yearly_savings
    : originalPassed
      ? optimization?.yearly_savings ?? null
      : recommendedAlternative?.yearly_savings ?? null;

  const strategyTitle = approved
    ? approval.strategy_title ??
      "사용자 승인 전략"
    : originalPassed
      ? "원래 목표 최적화 전략"
      : recommendedAlternative?.title ??
        "검증된 대안 없음";

  const targetBudget = approved
    ? approval.approved_target_budget
    : originalPassed
      ? optimization?.target_budget ?? null
      : recommendedAlternative?.proposed_target_budget ??
        null;

  const savingsRate =
    previousMonthly !== null &&
    previousMonthly > 0 &&
    monthlySavings !== null
      ? (monthlySavings / previousMonthly) * 100
      : null;

  const costChanged =
    !dataLoading &&
    previousMonthly !== null &&
    previousMonthly !== currentMonthly;

  const hasStrategy =
    optimizedMonthly !== null &&
    monthlySavings !== null &&
    yearlySavings !== null;

  // 현재 표시할 AI 최적화 전략 선택
  const selectedOptimization = approved
    ? approval?.strategy_snapshot?.optimization ?? null
    : originalPassed
      ? optimization
      : recommendedAlternative?.optimization ?? null;

  // 서비스별 최적화 결과
  const agentServices =
    selectedOptimization?.all_services ?? [];

  const agentKeepCount = agentServices.filter(
    (item) => item.recommendation === "keep"
  ).length;

  const agentCancelCount = agentServices.filter(
    (item) => item.recommendation === "cancel_review"
  ).length;

  const agentUndecidedCount = agentServices.filter(
    (item) => item.recommendation === "undecided"
  ).length;

  const approvalLabel = approved
    ? "사용자 승인 완료"
    : rejected
      ? "사용자 거절"
      : hasStrategy
        ? "사용자 승인 대기"
        : "승인 대상 없음";

  return (
    <section className="mt-8 overflow-hidden rounded-3xl bg-slate-950 p-6 text-white shadow-lg md:p-8">

      {/* 상단 헤더 */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-widest text-violet-400">
            SUBGUARD AI 2.0
          </p>

          <h2 className="mt-3 text-2xl font-bold md:text-3xl">
            🤖 Agentic AI Intelligence
          </h2>

          <p className="mt-3 text-sm leading-6 text-slate-400">
            자율적인 구독 최적화와 목표 검증,
            전략 재수립 결과를 확인합니다.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() =>
            setRefreshKey((value) => value + 1)
          }
          className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          {loading
            ? "불러오는 중..."
            : "새로고침"}
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-slate-400">
          AI Agent 분석 기록을 불러오는 중...
        </div>
      ) : error ? (
        <div className="mt-6 rounded-xl border border-red-900 bg-red-950/50 p-5">
          <p className="font-semibold text-red-300">
            분석 기록 조회 실패
          </p>

          <p className="mt-2 text-sm text-red-300">
            {error}
          </p>
        </div>
      ) : !run ? (
        <div className="mt-6 rounded-2xl bg-slate-800 p-8 text-center">
          <div className="text-4xl">🧠</div>

          <h3 className="mt-4 text-xl font-bold">
            아직 검증된 최적화 기록이 없습니다.
          </h3>

          <p className="mt-3 text-sm text-slate-400">
            AI Agent에서 목표 예산과 유지 조건을
            설정하고 구독 최적화를 시작해보세요.
          </p>

          <Link
            href="/agent"
            className="mt-6 inline-block rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold hover:bg-violet-500"
          >
            AI Agent 시작하기 →
          </Link>
        </div>
      ) : (
        <>
          {/* 분석 목표 */}

          <div className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-violet-300">
                최근 저장된 최적화 분석
              </p>

              <p className="text-xs text-slate-400">
                {new Date(
                  run.created_at
                ).toLocaleString("ko-KR")}
              </p>
            </div>

            <p className="mt-3 break-words text-sm leading-7 text-slate-200">
              {run.goal}
            </p>
          </div>

          {/* 과거 결과 안내 */}

          <div className="mt-4 rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm leading-6 text-slate-300">
            저장 당시 구독 및 설문 데이터를
            기준으로 계산한 예상 결과입니다.
            현재 데이터와 다를 수 있습니다.
          </div>

          {costChanged && (
            <div className="mt-4 rounded-xl border border-amber-800 bg-amber-950/50 p-4 text-sm leading-6 text-amber-300">
              분석 당시와 현재의 월 구독료가
              다릅니다. 최신 구독 현황을 반영하려면
              AI Agent를 다시 실행해주세요.
            </div>
          )}

          {/* 검증 및 승인 상태 */}

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-slate-800 p-4">
              <p className="text-xs text-slate-400">
                원래 목표 검증
              </p>

              <p
                className={`mt-2 font-bold ${
                  originalPassed
                    ? "text-emerald-400"
                    : "text-amber-400"
                }`}
              >
                {originalPassed
                  ? "✓ 목표 달성 검증 통과"
                  : originalInfeasible
                    ? "원래 목표 달성 불가능"
                    : "검증 상태 확인 필요"}
              </p>
            </div>

            <div className="rounded-xl bg-slate-800 p-4">
              <p className="text-xs text-slate-400">
                사용자 의사결정
              </p>

              <p
                className={`mt-2 font-bold ${
                  approved
                    ? "text-emerald-400"
                    : rejected
                      ? "text-red-400"
                      : "text-violet-300"
                }`}
              >
                {approvalLabel}
              </p>
            </div>
          </div>

          {/* 전략 요약 */}

          <div className="mt-6 rounded-2xl border border-violet-900 bg-violet-950/40 p-5">
            <p className="text-xs font-semibold text-violet-300">
              {approved
                ? "사용자가 승인한 전략"
                : rejected
                  ? "거절된 실행의 과거 제안"
                  : "AI 제안 전략"}
            </p>

            <h3 className="mt-2 text-lg font-bold">
              {strategyTitle}
            </h3>

            <p className="mt-2 text-sm text-slate-300">
              전략 목표 예산: {money(targetBudget)}
            </p>

            {originalInfeasible && hasStrategy && (
              <p className="mt-2 text-sm text-amber-300">
                원래 목표가 아닌 재수립된 대안 전략의
                예상 결과입니다.
              </p>
            )}
          </div>

          {/* 금액 요약 */}

          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              title="분석 당시 월 구독료"
              value={money(previousMonthly)}
            />

            <Metric
              title="최적화 후 예상 구독료"
              value={money(optimizedMonthly)}
            />

            <Metric
              title="월 예상 절약액"
              value={money(monthlySavings)}
              highlight
            />

            <Metric
              title="연간 예상 절약액"
              value={money(yearlySavings)}
              highlight
            />
          </div>

          {/* 절약률 */}

          {savingsRate !== null && (
            <div className="mt-6 rounded-2xl bg-slate-800 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-300">
                  예상 구독료 절약률
                </p>

                <p className="text-2xl font-bold text-emerald-400">
                  {savingsRate.toFixed(2)}%
                </p>
              </div>

              <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-700">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, savingsRate)
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}


          {/* 서비스별 AI 최적화 전략 */}

          {agentServices.length > 0 && (
            <div className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-5">

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">
                    🧠 AI 구독 서비스별 최적화 전략
                  </h3>

                  <p className="mt-2 text-sm text-slate-400">
                    사용량, 필요성, 구독료 및 사용자
                    제약 조건을 반영한 최적화 결과입니다.
                  </p>
                </div>

                <span className="rounded-full bg-violet-950 px-3 py-2 text-xs font-semibold text-violet-300">
                  {approved
                    ? "승인된 전략"
                    : rejected
                      ? "거절된 과거 전략"
                      : "AI 제안 전략"}
                </span>
              </div>

              {/* 서비스별 요약 */}

              <div className="mt-5 grid grid-cols-3 gap-3">

                <div className="rounded-xl border border-emerald-900 bg-emerald-950/40 p-4">
                  <p className="text-xs text-emerald-300">
                    유지 권장
                  </p>

                  <p className="mt-2 text-2xl font-bold text-emerald-400">
                    {agentKeepCount}개
                  </p>
                </div>

                <div className="rounded-xl border border-amber-900 bg-amber-950/40 p-4">
                  <p className="text-xs text-amber-300">
                    해지 검토
                  </p>

                  <p className="mt-2 text-2xl font-bold text-amber-400">
                    {agentCancelCount}개
                  </p>
                </div>

                <div className="rounded-xl border border-slate-700 bg-slate-800 p-4">
                  <p className="text-xs text-slate-400">
                    판단 보류
                  </p>

                  <p className="mt-2 text-2xl font-bold text-slate-200">
                    {agentUndecidedCount}개
                  </p>
                </div>

              </div>

              {/* 서비스별 상세 카드 */}

              <div className="mt-5 space-y-4">

                {agentServices.map((service) => {

                  const isKeep =
                    service.recommendation === "keep";

                  const isCancelReview =
                    service.recommendation === "cancel_review";

                  return (
                    <div
                      key={service.subscription_id}
                      className="rounded-2xl border border-slate-700 bg-slate-800/80 p-5"
                    >

                      <div className="flex flex-wrap items-start justify-between gap-3">

                        <div>
                          <h4 className="text-lg font-bold text-white">
                            {service.service_name}
                          </h4>

                          <p className="mt-2 text-sm text-slate-400">
                            월 {money(service.monthly_price)}
                          </p>
                        </div>

                        <span
                          className={`rounded-full px-3 py-2 text-xs font-bold ${
                            isKeep
                              ? "bg-emerald-950 text-emerald-300"
                              : isCancelReview
                                ? "bg-amber-950 text-amber-300"
                                : "bg-slate-700 text-slate-300"
                          }`}
                        >
                          {isKeep
                            ? "✓ 유지 권장"
                            : isCancelReview
                              ? "해지 검토"
                              : "판단 보류"}
                        </span>

                      </div>

                      {/* 필수 유지 조건 */}

                      {service.is_protected && (
                        <div className="mt-3 inline-block rounded-lg bg-violet-950 px-3 py-2 text-xs font-semibold text-violet-300">
                          🔒 필수 유지 서비스
                        </div>
                      )}

                      {/* 서비스 가치 점수 */}

                      <div className="mt-5">

                        <div className="flex items-center justify-between">
                          <p className="text-sm text-slate-400">
                            서비스 가치 점수
                          </p>

                          <p className="text-sm font-bold text-violet-300">
                            {service.total_score.toFixed(1)}점
                          </p>
                        </div>

                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700">
                          <div
                            className="h-full rounded-full bg-violet-500"
                            style={{
                              width: `${Math.max(
                                0,
                                Math.min(100, service.total_score)
                              )}%`,
                            }}
                          />
                        </div>

                      </div>

                      {/* AI 판단 근거 */}

                      <div className="mt-4 rounded-xl bg-slate-950/60 p-4">

                        <p className="text-xs font-semibold text-violet-300">
                          AI 판단 근거
                        </p>

                        <p className="mt-2 text-sm leading-6 text-slate-300">
                          {service.reason}
                        </p>

                      </div>

                      {!service.has_survey && (
                        <p className="mt-3 text-xs text-amber-300">
                          사용량 설문이 없어 기본 가치 점수가
                          적용되었습니다.
                        </p>
                      )}

                      {isCancelReview && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-700 pt-4">

                          <p className="text-sm text-slate-400">
                            해지 시 예상 월 절약액
                          </p>

                          <p className="font-bold text-emerald-400">
                            {money(service.monthly_price)}
                          </p>

                        </div>
                      )}

                    </div>
                  );
                })}

              </div>

              <p className="mt-5 text-xs leading-6 text-slate-400">
                저장된 분석 당시의 전략입니다.
                구독 정보 또는 사용량 설문이 변경되었다면
                AI Agent를 다시 실행해주세요.
                해지 검토는 실제 해지를 의미하지 않습니다.
              </p>

            </div>
          )}



          {/* 핵심 기술 */}

          <div className="mt-6 flex flex-wrap gap-2">
            {[
              "Function Calling",
              "Dynamic Programming",
              "Goal Verification",
              "Strategy Replanning",
              "Long-term Memory",
              "Human-in-the-Loop",
            ].map((item) => (
              <span
                key={item}
                className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300"
              >
                {item}
              </span>
            ))}
          </div>

          <p className="mt-6 text-xs leading-6 text-slate-400">
            예상 절약액은 실제로 발생한 절약액이
            아닙니다. 전략 승인만으로 실제 구독
            서비스가 해지되지는 않습니다.
          </p>

          {/* 페이지 이동 */}

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <Link
              href="/agent"
              className="rounded-xl bg-violet-600 px-5 py-3 text-center text-sm font-bold text-white hover:bg-violet-500"
            >
              AI Agent 실행하기 →
            </Link>

            <Link
              href="/agent/history"
              className="rounded-xl border border-slate-700 px-5 py-3 text-center text-sm font-semibold text-slate-300 hover:bg-slate-800"
            >
              Agent 실행 이력 확인 →
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
