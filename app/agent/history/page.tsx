"use client";

import {
  useState,
  useEffect,
  useCallback,
} from "react";

import Link from "next/link";

import { createClient } from "../../../lib/supabase/client";

// ==========================================
// 1. Supabase 설정
// ==========================================

const supabase = createClient();

// ==========================================
// 2. 데이터 타입
// ==========================================

type HistoryItem = {
  id: string;
  session_id: string;
  goal: string;

  status:
    | "completed"
    | "failed"
    | "pending"
    | "running";

  target_budget: number | null;
  current_monthly_cost: number | null;
  optimized_monthly_cost: number | null;
  monthly_savings: number | null;
  yearly_savings: number | null;

  goal_achieved: boolean | null;

  verification_status: string;
  verification_score: number | null;

  replanning_status: string;
  requires_user_approval: boolean;

  tool_call_count: number;
  successful_tool_count: number;
  failed_tool_count: number;

  logical_api_calls: number;
  retry_count: number;
  recovered_api_calls: number;

  elapsed_ms: number | null;
  error_message: string | null;

  created_at: string;
  completed_at: string | null;
};

type Pagination = {
  page: number;
  limit: number;
  total_count: number;
  total_pages: number;
  has_next_page: boolean;
  has_previous_page: boolean;
};

type AgentMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

type ToolLog = {
  id: string;
  step_number: number;
  tool_name: string;
  status: string;

  tool_output: {
    title?: string;
    description?: string;
  } | null;

  error_message: string | null;
  created_at: string;
};

type HistoryDetail = {
  run: HistoryItem & {
    result: {
      answer?: string | null;

      verification?: {
        status?: string;
        total_checks?: number;
        passed_checks?: number;
        failed_checks?: number;
        skipped_checks?: number;
        verification_score?: number;
      } | null;

      reliability?: {
        logical_api_calls?: number;
        total_api_attempts?: number;
        retry_count?: number;
        recovered_api_calls?: number;
        failed_api_calls?: number;
        elapsed_ms?: number;
      } | null;

      replanning?: {
        status?: string;
        original_goal_achieved?: boolean;
        requires_user_approval?: boolean;
        alternatives?: {
          title?: string;
          proposed_target_budget?: number;
          monthly_cost?: number;
          monthly_savings?: number;
        }[];
      } | null;
    } | null;
  };

  session: {
    id: string;
    title: string;
    goal: string;
  };

  messages: AgentMessage[];
  tool_logs: ToolLog[];

  message_count: number;
  tool_log_count: number;
};

type StatusFilter =
  | "all"
  | "completed"
  | "failed";

// ==========================================
// 3. 공통 유틸리티
// ==========================================

function formatMoney(
  value: number | null | undefined
): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "-";
  }

  return `${value.toLocaleString("ko-KR")}원`;
}

function formatDate(
  value: string | null
): string {
  if (!value) {
    return "-";
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "-";
  }

  return date.toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDuration(
  value: number | null | undefined
): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "-";
  }

  return `${(value / 1000).toFixed(2)}초`;
}

function getStatusLabel(
  status: string
): string {
  switch (status) {
    case "completed":
      return "실행 완료";

    case "failed":
      return "실행 실패";

    case "running":
      return "실행 중";

    case "pending":
      return "실행 대기";

    default:
      return status;
  }
}

function getStatusStyle(
  status: string
): string {
  switch (status) {
    case "completed":
    case "PASS":
      return "bg-emerald-500/10 text-emerald-400 border-emerald-500/30";

    case "failed":
    case "FAIL":
      return "bg-red-500/10 text-red-400 border-red-500/30";

    case "INFEASIBLE":
    case "pending":
      return "bg-amber-500/10 text-amber-400 border-amber-500/30";

    case "running":
      return "bg-blue-500/10 text-blue-400 border-blue-500/30";

    default:
      return "bg-slate-700/50 text-slate-300 border-slate-600";
  }
}

// ==========================================
// 4. 공통 UI 컴포넌트
// ==========================================

function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${getStatusStyle(
        status
      )}`}
    >
      {label ?? status}
    </span>
  );
}

function MetricCard({
  title,
  value,
  description,
  highlight = false,
}: {
  title: string;
  value: string;
  description?: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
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

      {description && (
        <p className="mt-2 text-xs text-slate-500">
          {description}
        </p>
      )}
    </div>
  );
}

function DetailMetric({
  title,
  value,
  highlight = false,
}: {
  title: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl bg-slate-950/60 p-4">
      <p className="text-xs text-slate-400">
        {title}
      </p>

      <p
        className={`mt-2 text-lg font-semibold ${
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

// ==========================================
// 5. 인증된 API 요청
// ==========================================

async function requestHistory<T>(
  query: string,
  signal: AbortSignal
): Promise<T> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (
    sessionError ||
    !session?.access_token
  ) {
    throw new Error(
      "로그인이 필요합니다. 다시 로그인해주세요."
    );
  }

  const response = await fetch(
    `/api/agent/history?${query}`,
    {
      method: "GET",

      headers: {
        Authorization:
          `Bearer ${session.access_token}`,
      },

      cache: "no-store",

      signal,
    }
  );

  const data = await response.json();

  if (
    !response.ok ||
    !data.success
  ) {
    throw new Error(
      data.error ??
        "실행 이력을 조회하지 못했습니다."
    );
  }

  return data.result as T;
}

// ==========================================
// 6. 메인 실행 이력 페이지
// ==========================================

export default function AgentHistoryPage() {
  const [histories, setHistories] =
    useState<HistoryItem[]>([]);

  const [pagination, setPagination] =
    useState<Pagination>({
      page: 1,
      limit: 10,
      total_count: 0,
      total_pages: 0,
      has_next_page: false,
      has_previous_page: false,
    });

  const [page, setPage] =
    useState(1);

  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>("all");

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [refreshKey, setRefreshKey] =
    useState(0);

  const [selectedRunId, setSelectedRunId] =
    useState<string | null>(null);

  const [detail, setDetail] =
    useState<HistoryDetail | null>(null);

  const [detailLoading, setDetailLoading] =
    useState(false);

  const [detailError, setDetailError] =
    useState("");

  // ========================================
  // 7. 실행 이력 목록 조회
  // ========================================

  const loadHistories = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError("");
      setHistories([]);

      try {
        const query =
          new URLSearchParams({
            page: String(page),
            limit: "10",
            status: statusFilter,
          });

        const result =
          await requestHistory<{
            histories: HistoryItem[];
            pagination: Pagination;
          }>(
            query.toString(),
            signal
          );

        if (signal.aborted) {
          return;
        }

        setHistories(
          result.histories
        );

        setPagination(
          result.pagination
        );

      } catch (error) {
        if (signal.aborted) {
          return;
        }

        setError(
          error instanceof Error
            ? error.message
            : "실행 이력 조회 오류"
        );

      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [page, statusFilter]
  );

  useEffect(() => {
    const controller =
      new AbortController();

    void loadHistories(
      controller.signal
    );

    return () => {
      controller.abort();
    };
  }, [loadHistories, refreshKey]);

  // ========================================
  // 8. 특정 실행 상세 조회
  // ========================================

  useEffect(() => {
    if (selectedRunId === null) {
      setDetail(null);
      setDetailError("");
      setDetailLoading(false);
      return;
    }

    const controller =
      new AbortController();

    const runId = selectedRunId;

    async function loadDetail() {
      setDetailLoading(true);
      setDetailError("");
      setDetail(null);

      try {
        const query =
          new URLSearchParams({
            runId,
          });

        const result =
          await requestHistory<HistoryDetail>(
            query.toString(),
            controller.signal
          );

        if (!controller.signal.aborted) {
          setDetail(result);
        }

      } catch (error) {
        if (!controller.signal.aborted) {
          setDetailError(
            error instanceof Error
              ? error.message
              : "상세 정보 조회 오류"
          );
        }

      } finally {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      }
    }

    void loadDetail();

    return () => {
      controller.abort();
    };

  }, [selectedRunId]);

  // ========================================
  // 9. 사용자 세션 변경 처리
  // ========================================

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event) => {
        if (
          event === "SIGNED_OUT" ||
          event === "SIGNED_IN"
        ) {
          setHistories([]);
          setDetail(null);
          setSelectedRunId(null);
          setPage(1);

          setRefreshKey(
            (previous) => previous + 1
          );
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // ========================================
  // 10. 필터 및 새로고침
  // ========================================

  function changeFilter(
    filter: StatusFilter
  ) {
    setPage(1);
    setStatusFilter(filter);
    setSelectedRunId(null);
  }

  function refreshHistories() {
    setSelectedRunId(null);

    setRefreshKey(
      (previous) => previous + 1
    );
  }

  // ========================================
  // 11. 현재 페이지 통계
  // ========================================

  const completedCount =
    histories.filter(
      (history) =>
        history.status === "completed"
    ).length;

  const evaluatedHistories =
    histories.filter(
      (history) =>
        history.status === "completed" &&
        history.goal_achieved !== null
    );

  const achievedCount =
    evaluatedHistories.filter(
      (history) =>
        history.goal_achieved === true
    ).length;

  const achievementRate =
    evaluatedHistories.length > 0
      ? (
          achievedCount /
          evaluatedHistories.length *
          100
        ).toFixed(1)
      : null;

  const recoveredCount =
    histories.reduce(
      (sum, history) =>
        sum +
        (history.recovered_api_calls ?? 0),
      0
    );

  // ========================================
  // 12. 메인 화면
  // ========================================

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-7xl px-5 py-10">

        {/* 상단 헤더 */}

        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold tracking-widest text-blue-400">
              SUBGUARD AI 2.0
            </p>

            <h1 className="mt-3 text-3xl font-bold">
              AI Agent 실행 이력
            </h1>

            <p className="mt-3 text-sm text-slate-400">
              과거 목표와 분석 결과,
              Agent의 의사결정 과정을 확인하세요.
            </p>
          </div>

          <Link
            href="/agent"
            className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-semibold transition hover:bg-slate-800"
          >
            ← Agent 대시보드
          </Link>
        </div>

        {/* 장기 기억 안내 */}

        <div className="mb-8 rounded-2xl border border-blue-500/20 bg-blue-500/5 p-5">
          <p className="font-semibold text-blue-400">
            Agent Memory System
          </p>

          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            AI Agent의 실행 목표, 최적화 결과,
            독립 검증, 전략 재수립 및 도구 실행
            과정이 데이터베이스에 저장됩니다.
            저장된 기록은 과거 경험 활용 기능의
            기반 데이터로 사용됩니다.
          </p>
        </div>

        {/* 요약 통계 */}

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="전체 실행 기록"
            value={
              loading || error
                ? "-"
                : `${pagination.total_count}회`
            }
            description="현재 필터 기준 전체 기록"
          />

          <MetricCard
            title="실행 완료"
            value={`${completedCount}회`}
            description="현재 페이지 기준"
            highlight
          />

          <MetricCard
            title="목표 달성률"
            value={
              achievementRate !== null
                ? `${achievementRate}%`
                : "-"
            }
            description="현재 페이지의 목표 평가 완료 기록 기준"
            highlight
          />

          <MetricCard
            title="API 장애 복구"
            value={`${recoveredCount}회`}
            description="현재 페이지 기준"
          />
        </div>

        {/* 필터 및 새로고침 */}

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["all", "전체 기록"],
                ["completed", "실행 완료"],
                ["failed", "실행 실패"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                onClick={() =>
                  changeFilter(value)
                }
                className={`rounded-xl px-4 py-3 text-sm font-semibold transition ${
                  statusFilter === value
                    ? "bg-blue-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            onClick={refreshHistories}
            disabled={loading}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            {loading
              ? "조회 중..."
              : "새로고침"}
          </button>
        </div>

        {/* 오류 표시 */}

        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5">
            <p className="font-semibold text-red-400">
              실행 이력 조회 실패
            </p>

            <p className="mt-2 text-sm text-red-300">
              {error}
            </p>
          </div>
        )}

        {/* 로딩 화면 */}

        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 py-20 text-center">
            <div className="mx-auto mb-5 h-9 w-9 animate-spin rounded-full border-4 border-slate-700 border-t-blue-500" />

            <p className="text-slate-400">
              Agent 실행 이력을 불러오는 중입니다.
            </p>
          </div>
        )}

        {/* 빈 데이터 화면 */}

        {!loading &&
          !error &&
          histories.length === 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 py-20 text-center">
              <p className="text-xl font-bold">
                저장된 실행 이력이 없습니다.
              </p>

              <p className="mt-3 text-sm text-slate-400">
                해당 조건에 맞는 실행 기록이 없습니다.
              </p>

              <Link
                href="/agent"
                className="mt-6 inline-block rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold hover:bg-blue-500"
              >
                AI Agent 실행하기
              </Link>
            </div>
          )}

        {/* 실행 이력 카드 */}

        {!loading && !error && (
          <div className="space-y-5">
            {histories.map((history) => (
              <article
                key={history.id}
                className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge
                      status={history.status}
                      label={getStatusLabel(
                        history.status
                      )}
                    />

                    <StatusBadge
                      status={
                        history.verification_status
                      }
                    />

                    {history.requires_user_approval && (
                      <StatusBadge
                        status="pending"
                        label="사용자 승인 필요"
                      />
                    )}
                  </div>

                  <span className="text-xs text-slate-500">
                    {formatDate(
                      history.created_at
                    )}
                  </span>
                </div>

                <h2 className="whitespace-pre-wrap break-words text-lg font-semibold leading-relaxed">
                  {history.goal}
                </h2>

                <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <DetailMetric
                    title="목표 예산"
                    value={formatMoney(
                      history.target_budget
                    )}
                  />

                  <DetailMetric
                    title="최적화 후 월 구독료"
                    value={formatMoney(
                      history.optimized_monthly_cost
                    )}
                  />

                  <DetailMetric
                    title="월 예상 절약액"
                    value={formatMoney(
                      history.monthly_savings
                    )}
                    highlight
                  />

                  <DetailMetric
                    title="연간 예상 절약액"
                    value={formatMoney(
                      history.yearly_savings
                    )}
                    highlight
                  />
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-800 pt-5 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      독립 검증 점수
                    </p>

                    <p className="mt-1 font-semibold">
                      {history.verification_score !== null
                        ? `${history.verification_score}점`
                        : "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      도구 실행
                    </p>

                    <p className="mt-1 font-semibold">
                      {history.tool_call_count}회
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      API 자동 재시도
                    </p>

                    <p className="mt-1 font-semibold">
                      {history.retry_count}회
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">
                      실행 시간
                    </p>

                    <p className="mt-1 font-semibold">
                      {formatDuration(
                        history.elapsed_ms
                      )}
                    </p>
                  </div>
                </div>

                {history.error_message && (
                  <div className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
                    {history.error_message}
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm">
                    목표 달성:{" "}

                    <span
                      className={
                        history.goal_achieved === true
                          ? "text-emerald-400"
                          : history.goal_achieved === false
                          ? "text-amber-400"
                          : "text-slate-400"
                      }
                    >
                      {history.goal_achieved === true
                        ? "달성"
                        : history.goal_achieved === false
                        ? "미달성"
                        : "평가되지 않음"}
                    </span>
                  </p>

                  <button
                    onClick={() =>
                      setSelectedRunId(
                        history.id
                      )
                    }
                    className="rounded-xl bg-blue-600/10 px-4 py-3 text-sm font-semibold text-blue-400 transition hover:bg-blue-600/20"
                  >
                    상세 기록 보기 →
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* 페이지네이션 */}

        {!loading &&
          !error &&
          pagination.total_count > 0 && (
            <div className="mt-8 flex items-center justify-center gap-4">
              <button
                disabled={
                  !pagination.has_previous_page
                }
                onClick={() =>
                  setPage((previous) =>
                    Math.max(1, previous - 1)
                  )
                }
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-30"
              >
                이전
              </button>

              <span className="text-sm text-slate-400">
                {pagination.page} /{" "}
                {Math.max(
                  1,
                  pagination.total_pages
                )}
              </span>

              <button
                disabled={
                  !pagination.has_next_page
                }
                onClick={() =>
                  setPage(
                    (previous) => previous + 1
                  )
                }
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-30"
              >
                다음
              </button>
            </div>
          )}

        {/* ==================================
            13. 실행 상세 정보
            ================================== */}

        {selectedRunId !== null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-detail-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            onClick={() =>
              setSelectedRunId(null)
            }
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setSelectedRunId(null);
              }
            }}
          >
            <div
              className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6"
              onClick={(event) =>
                event.stopPropagation()
              }
            >
              <div className="mb-6 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold tracking-widest text-blue-400">
                    AGENT EXECUTION DETAIL
                  </p>

                  <h2
                    id="history-detail-title"
                    className="mt-2 text-2xl font-bold"
                  >
                    Agent 실행 상세 기록
                  </h2>
                </div>

                <button
                  autoFocus
                  onClick={() =>
                    setSelectedRunId(null)
                  }
                  className="rounded-lg bg-slate-800 px-4 py-2 text-sm hover:bg-slate-700"
                >
                  닫기
                </button>
              </div>

              {detailLoading && (
                <p className="py-16 text-center text-slate-400">
                  상세 실행 기록을 불러오는 중입니다.
                </p>
              )}

              {detailError && (
                <div className="rounded-xl bg-red-500/10 p-4 text-red-400">
                  {detailError}
                </div>
              )}

              {detail && !detailLoading && (
                <div className="space-y-6">

                  {/* 실행 기본 정보 */}

                  <section className="rounded-xl border border-slate-800 bg-slate-950/50 p-5">
                    <h3 className="mb-4 font-bold text-blue-400">
                      01. 사용자 목표
                    </h3>

                    <p className="whitespace-pre-wrap break-words leading-relaxed">
                      {detail.run.goal}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <StatusBadge
                        status={detail.run.status}
                        label={getStatusLabel(
                          detail.run.status
                        )}
                      />

                      <StatusBadge
                        status={
                          detail.run.result
                            ?.verification?.status ??
                          "NOT_EXECUTED"
                        }
                      />
                    </div>

                    <p className="mt-4 break-all text-xs text-slate-500">
                      실행 ID: {detail.run.id}
                    </p>

                    <p className="mt-2 text-xs text-slate-500">
                      실행 일시:{" "}
                      {formatDate(
                        detail.run.created_at
                      )}
                    </p>
                  </section>

                  {/* 최적화 결과 */}

                  <section>
                    <h3 className="mb-4 font-bold text-blue-400">
                      02. 구독 최적화 결과
                    </h3>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <DetailMetric
                        title="기존 월 구독료"
                        value={formatMoney(
                          detail.run.current_monthly_cost
                        )}
                      />

                      <DetailMetric
                        title="목표 예산"
                        value={formatMoney(
                          detail.run.target_budget
                        )}
                      />

                      <DetailMetric
                        title="최적화 후 구독료"
                        value={formatMoney(
                          detail.run.optimized_monthly_cost
                        )}
                      />

                      <DetailMetric
                        title="월 예상 절약액"
                        value={formatMoney(
                          detail.run.monthly_savings
                        )}
                        highlight
                      />

                      <DetailMetric
                        title="연간 예상 절약액"
                        value={formatMoney(
                          detail.run.yearly_savings
                        )}
                        highlight
                      />

                      <DetailMetric
                        title="원래 목표 달성"
                        value={
                          detail.run.goal_achieved === true
                            ? "달성"
                            : detail.run.goal_achieved === false
                            ? "미달성"
                            : "평가되지 않음"
                        }
                      />
                    </div>
                  </section>

                  {/* 독립 검증 결과 */}

                  <section>
                    <h3 className="mb-4 font-bold text-blue-400">
                      03. 독립적인 목표 검증
                    </h3>

                    {detail.run.result?.verification ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <DetailMetric
                          title="검증 상태"
                          value={
                            detail.run.result.verification
                              .status ?? "-"
                          }
                        />

                        <DetailMetric
                          title="검증 점수"
                          value={
                            detail.run.result.verification
                              .verification_score !== undefined
                              ? `${detail.run.result.verification.verification_score}점`
                              : "-"
                          }
                          highlight
                        />

                        <DetailMetric
                          title="전체 검증 항목"
                          value={`${detail.run.result.verification.total_checks ?? 0}개`}
                        />

                        <DetailMetric
                          title="검증 통과"
                          value={`${detail.run.result.verification.passed_checks ?? 0}개`}
                          highlight
                        />

                        <DetailMetric
                          title="검증 실패"
                          value={`${detail.run.result.verification.failed_checks ?? 0}개`}
                        />

                        <DetailMetric
                          title="검증 제외"
                          value={`${detail.run.result.verification.skipped_checks ?? 0}개`}
                        />
                      </div>
                    ) : (
                      <p className="rounded-xl bg-slate-950/50 p-4 text-sm text-slate-400">
                        독립 검증이 실행되지 않았습니다.
                      </p>
                    )}
                  </section>

                  {/* 전략 재수립 결과 */}

                  <section>
                    <h3 className="mb-4 font-bold text-blue-400">
                      04. 자율적인 전략 재수립
                    </h3>

                    {detail.run.result?.replanning ? (
                      <div className="space-y-3">
                        <StatusBadge
                          status={
                            detail.run.result.replanning
                              .status ?? "UNKNOWN"
                          }
                        />

                        {detail.run.result.replanning
                          .requires_user_approval && (
                          <p className="text-sm text-amber-400">
                            대안 전략 적용 전 사용자 승인이 필요합니다.
                          </p>
                        )}

                        {(
                          detail.run.result.replanning
                            .alternatives ?? []
                        ).map((alternative, index) => (
                          <div
                            key={index}
                            className="rounded-xl border border-slate-800 bg-slate-950/50 p-4"
                          >
                            <p className="font-semibold">
                              {alternative.title ??
                                `대안 전략 ${index + 1}`}
                            </p>

                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <DetailMetric
                                title="제안 예산"
                                value={formatMoney(
                                  alternative.proposed_target_budget
                                )}
                              />

                              <DetailMetric
                                title="월 구독료"
                                value={formatMoney(
                                  alternative.monthly_cost
                                )}
                              />

                              <DetailMetric
                                title="월 예상 절약액"
                                value={formatMoney(
                                  alternative.monthly_savings
                                )}
                                highlight
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-xl bg-slate-950/50 p-4 text-sm text-slate-400">
                        전략 재수립이 실행되지 않았습니다.
                      </p>
                    )}
                  </section>

                  {/* API 안정성 */}

                  <section>
                    <h3 className="mb-4 font-bold text-blue-400">
                      05. API 안정성 분석
                    </h3>

                    {detail.run.result?.reliability ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <DetailMetric
                          title="논리적 API 호출"
                          value={`${detail.run.result.reliability.logical_api_calls ?? 0}회`}
                        />

                        <DetailMetric
                          title="전체 API 시도"
                          value={`${detail.run.result.reliability.total_api_attempts ?? 0}회`}
                        />

                        <DetailMetric
                          title="자동 재시도"
                          value={`${detail.run.result.reliability.retry_count ?? 0}회`}
                        />

                        <DetailMetric
                          title="장애 복구 성공"
                          value={`${detail.run.result.reliability.recovered_api_calls ?? 0}회`}
                          highlight
                        />

                        <DetailMetric
                          title="최종 API 실패"
                          value={`${detail.run.result.reliability.failed_api_calls ?? 0}회`}
                        />

                        <DetailMetric
                          title="실행 시간"
                          value={formatDuration(
                            detail.run.result.reliability
                              .elapsed_ms
                          )}
                        />
                      </div>
                    ) : (
                      <p className="text-sm text-slate-400">
                        저장된 안정성 기록이 없습니다.
                      </p>
                    )}
                  </section>

                  {/* 도구 실행 과정 */}

                  <section>
                    <h3 className="mb-4 font-bold text-blue-400">
                      06. Agent 도구 실행 과정
                    </h3>

                    <p className="mb-4 text-sm text-slate-400">
                      총 {detail.tool_log_count}개의
                      도구 실행 기록
                    </p>

                    <div className="space-y-3">
                      {detail.tool_logs.map((log) => (
                        <div
                          key={log.id}
                          className="flex gap-4 rounded-xl border border-slate-800 bg-slate-950/50 p-4"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-500/10 font-bold text-blue-400">
                            {log.step_number}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold">
                                {log.tool_output?.title ??
                                  log.tool_name}
                              </p>

                              <StatusBadge
                                status={log.status}
                                label={getStatusLabel(
                                  log.status
                                )}
                              />
                            </div>

                            <p className="mt-2 break-words text-xs text-blue-400">
                              {log.tool_name}
                            </p>

                            <p className="mt-2 break-words text-sm leading-relaxed text-slate-400">
                              {log.tool_output
                                ?.description ??
                                log.error_message ??
                                "-"}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* 사용자 및 AI 대화 기록 */}

                  <section>
                    <h3 className="mb-4 font-bold text-blue-400">
                      07. 저장된 대화 기록
                    </h3>

                    <div className="space-y-4">
                      {detail.messages.map((message) => (
                        <div
                          key={message.id}
                          className={`rounded-xl border p-5 ${
                            message.role === "user"
                              ? "border-blue-500/20 bg-blue-500/5"
                              : "border-slate-800 bg-slate-950/50"
                          }`}
                        >
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-bold text-blue-400">
                              {message.role === "user"
                                ? "사용자"
                                : "SubGuard AI"}
                            </p>

                            <span className="text-xs text-slate-500">
                              {formatDate(
                                message.created_at
                              )}
                            </span>
                          </div>

                          <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-300">
                            {message.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  {detail.run.error_message && (
                    <section className="rounded-xl border border-red-500/20 bg-red-500/10 p-4">
                      <p className="font-semibold text-red-400">
                        실행 오류
                      </p>

                      <p className="mt-2 text-sm text-red-300">
                        {detail.run.error_message}
                      </p>
                    </section>
                  )}

                  <div className="border-t border-slate-800 pt-5">
                    <button
                      onClick={() =>
                        setSelectedRunId(null)
                      }
                      className="w-full rounded-xl bg-slate-800 py-3 font-semibold transition hover:bg-slate-700"
                    >
                      상세 기록 닫기
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}