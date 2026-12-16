"use client";

import { useState } from "react";
import Link from "next/link";

// ==========================================
// 1. 데이터 타입
// ==========================================

export type MemoryScore = {
  goal_similarity: number;
  budget_similarity: number;
  constraint_similarity: number;
  verification_score: number;
  recency_score: number;
  total_score: number;
};

export type RetrievedMemory = {
  run_id: string;
  session_id: string;

  goal: string;
  status: string;

  target_budget: number | null;
  protected_service_ids: string[];

  current_monthly_cost: number | null;
  optimized_monthly_cost: number | null;
  monthly_savings: number | null;
  yearly_savings: number | null;

  goal_achieved: boolean | null;

  verification_status: string;
  replanning_status: string;

  requires_user_approval: boolean;

  retry_count: number;
  recovered_api_calls: number;

  error_message: string | null;

  created_at: string;

  score: MemoryScore;

  experience_type:
    | "SUCCESS"
    | "INFEASIBLE"
    | "FAILED"
    | "OTHER";

  lesson: string;
};

export type MemoryRetrievalResult = {
  success: boolean;

  memory_available: boolean;

  candidate_count: number;
  retrieved_count: number;

  memories: RetrievedMemory[];

  retrieval_method: string;

  minimum_score: number;

  elapsed_ms: number;

  error: string | null;
};

type MemoryDashboardProps = {
  result: MemoryRetrievalResult | null;
};

// ==========================================
// 2. 공통 유틸리티
// ==========================================

function formatMoney(
  value: number | null
): string {
  if (
    value === null ||
    !Number.isFinite(value)
  ) {
    return "해당 없음";
  }

  return `${value.toLocaleString("ko-KR")}원`;
}

function formatDate(
  value: string
): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "날짜 정보 없음";
  }

  return date.toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatScore(
  value: number
): string {
  return Number.isFinite(value)
    ? value.toFixed(2)
    : "0.00";
}

function formatElapsed(
  value: number
): string {
  if (!Number.isFinite(value)) {
    return "-";
  }

  if (value < 1000) {
    return `${Math.round(value)}ms`;
  }

  return `${(value / 1000).toFixed(2)}초`;
}

function clampPercentage(
  value: number
): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(
    0,
    Math.min(100, value)
  );
}

// ==========================================
// 3. 경험 유형별 표시 설정
// ==========================================

function getExperienceStyle(
  type: RetrievedMemory["experience_type"]
) {
  switch (type) {
    case "SUCCESS":
      return {
        label: "목표 달성 성공",
        icon: "✓",
        className:
          "border-emerald-200 bg-emerald-50 text-emerald-700",
      };

    case "INFEASIBLE":
      return {
        label: "목표 달성 불가능",
        icon: "!",
        className:
          "border-amber-200 bg-amber-50 text-amber-700",
      };

    case "FAILED":
      return {
        label: "과거 실행 실패",
        icon: "×",
        className:
          "border-red-200 bg-red-50 text-red-700",
      };

    default:
      return {
        label: "일반 실행 경험",
        icon: "•",
        className:
          "border-slate-200 bg-slate-100 text-slate-700",
      };
  }
}

function getVerificationStyle(
  status: string
): string {
  switch (status) {
    case "PASS":
      return "text-emerald-600";

    case "INFEASIBLE":
      return "text-amber-600";

    case "FAIL":
      return "text-red-600";

    default:
      return "text-slate-500";
  }
}

function getRelevanceLabel(
  score: number
): string {
  if (score >= 90) {
    return "매우 높은 관련성";
  }

  if (score >= 75) {
    return "높은 관련성";
  }

  if (score >= 60) {
    return "보통 이상의 관련성";
  }

  return "참고 가능한 관련성";
}

// ==========================================
// 4. 아이콘 컴포넌트
// ==========================================

function BrainIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 18V5" />
      <path d="M12 5a3 3 0 0 0-6 0 4 4 0 0 0-3 4 4 4 0 0 0 1 7 4 4 0 0 0 8 2" />
      <path d="M12 5a3 3 0 0 1 6 0 4 4 0 0 1 3 4 4 4 0 0 1-1 7 4 4 0 0 1-8 2" />
      <path d="M6 9c2 0 3 1 3 3" />
      <path d="M18 9c-2 0-3 1-3 3" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="17"
      height="17"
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
  );
}

function ChevronIcon({
  expanded,
}: {
  expanded: boolean;
}) {
  return (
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
      className={`transition-transform ${
        expanded ? "rotate-180" : ""
      }`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

// ==========================================
// 5. 통계 카드
// ==========================================

function MetricCard({
  title,
  value,
  description,
}: {
  title: string;
  value: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-4">
      <p className="text-xs font-medium text-slate-500">
        {title}
      </p>

      <p className="mt-2 break-words text-2xl font-bold text-slate-900">
        {value}
      </p>

      <p className="mt-1 text-xs leading-relaxed text-slate-500">
        {description}
      </p>
    </div>
  );
}

// ==========================================
// 6. 관련성 점수 표시
// ==========================================

function ScoreBar({
  label,
  value,
  maximum,
}: {
  label: string;
  value: number;
  maximum: number;
}) {
  const percentage = clampPercentage(
    (value / maximum) * 100
  );

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-600">
          {label}
        </span>

        <span className="shrink-0 text-sm font-semibold text-violet-700">
          {formatScore(value)} / {maximum}점
        </span>
      </div>

      <div
        className="h-2.5 overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={maximum}
        aria-valuenow={
          (percentage / 100) * maximum
        }
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-500 transition-all duration-500"
          style={{
            width: `${percentage}%`,
          }}
        />
      </div>
    </div>
  );
}

// ==========================================
// 7. 과거 경험 상세 카드
// ==========================================

function MemoryCard({
  memory,
  index,
}: {
  memory: RetrievedMemory;
  index: number;
}) {
  const [expanded, setExpanded] =
    useState(index === 0);

  const experienceStyle =
    getExperienceStyle(
      memory.experience_type
    );

  const relevanceScore =
    memory.score.total_score;

  return (
    <article className="overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-sm">

      {/* 과거 경험 제목 */}

      <div className="border-b border-violet-100 bg-violet-50/50 p-5">

        <div className="flex flex-wrap items-center justify-between gap-3">

          <div>
            <p className="text-xs font-semibold tracking-wide text-violet-600">
              MEMORY #{index + 1}
            </p>

            <h3 className="mt-1 text-lg font-bold text-slate-900">
              검색된 과거 경험
            </h3>
          </div>

          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${experienceStyle.className}`}
          >
            <span>
              {experienceStyle.icon}
            </span>

            {experienceStyle.label}
          </span>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          실행 일시: {formatDate(memory.created_at)}
        </p>

        {/* 종합 관련성 점수 */}

        <div className="mt-5 flex flex-wrap items-end justify-between gap-2">

          <div>
            <p className="text-xs font-medium text-slate-500">
              종합 관련성 점수
            </p>

            <p className="mt-1 text-3xl font-bold text-violet-700">
              {formatScore(relevanceScore)}

              <span className="ml-1 text-sm font-medium text-slate-400">
                / 100점
              </span>
            </p>
          </div>

          <span className="text-xs font-semibold text-violet-600">
            {getRelevanceLabel(relevanceScore)}
          </span>
        </div>

        <div className="mt-3 h-3 overflow-hidden rounded-full bg-violet-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-600 to-purple-500"
            style={{
              width: `${clampPercentage(
                relevanceScore
              )}%`,
            }}
          />
        </div>
      </div>

      {/* 과거 사용자 목표 */}

      <div className="p-5">

        <p className="text-xs font-semibold text-slate-500">
          과거 사용자 목표
        </p>

        <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
          {memory.goal}
        </p>

        {/* 주요 재무 정보 */}

        <div className="mt-5 grid grid-cols-2 gap-3">

          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">
              과거 목표 예산
            </p>

            <p className="mt-2 break-words font-bold text-slate-900">
              {formatMoney(
                memory.target_budget
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">
              과거 최적화 구독료
            </p>

            <p className="mt-2 break-words font-bold text-slate-900">
              {formatMoney(
                memory.optimized_monthly_cost
              )}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
            <p className="text-xs text-slate-500">
              과거 월 예상 절약액
            </p>

            <p className="mt-2 break-words font-bold text-emerald-700">
              {formatMoney(
                memory.monthly_savings
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-500">
              과거 독립 검증 상태
            </p>

            <p
              className={`mt-2 break-words font-bold ${getVerificationStyle(
                memory.verification_status
              )}`}
            >
              {memory.verification_status}
            </p>
          </div>
        </div>

        {/* 상세 정보 토글 */}

        <button
          type="button"
          onClick={() =>
            setExpanded((previous) => !previous)
          }
          aria-expanded={expanded}
          aria-controls={`memory-details-${memory.run_id}`}
          className="mt-5 flex w-full items-center justify-between rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-700 transition hover:bg-violet-100"
        >
          <span>
            {expanded
              ? "관련성 분석 상세 접기"
              : "관련성 분석 상세 보기"}
          </span>

          <ChevronIcon
            expanded={expanded}
          />
        </button>

        {expanded && (
          <div
            id={`memory-details-${memory.run_id}`}
            className="mt-5 space-y-5"
          >

            {/* 관련성 점수 상세 */}

            <div className="rounded-xl border border-slate-200 p-4">

              <h4 className="text-sm font-bold text-slate-900">
                관련성 점수 산정 근거
              </h4>

              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Weighted Jaccard Similarity
                기반 가중치 평가
              </p>

              <div className="mt-5 space-y-4">

                <ScoreBar
                  label="사용자 목표 유사도"
                  value={
                    memory.score.goal_similarity
                  }
                  maximum={35}
                />

                <ScoreBar
                  label="목표 예산 유사도"
                  value={
                    memory.score.budget_similarity
                  }
                  maximum={25}
                />

                <ScoreBar
                  label="필수 유지 조건 일치도"
                  value={
                    memory.score.constraint_similarity
                  }
                  maximum={20}
                />

                <ScoreBar
                  label="과거 검증 결과"
                  value={
                    memory.score.verification_score
                  }
                  maximum={10}
                />

                <ScoreBar
                  label="실행 기록 최신성"
                  value={
                    memory.score.recency_score
                  }
                  maximum={10}
                />
              </div>
            </div>

            {/* 과거 실행 정보 */}

            <div className="rounded-xl border border-slate-200 p-4">

              <h4 className="text-sm font-bold text-slate-900">
                과거 실행 상세 정보
              </h4>

              <div className="mt-4 space-y-3 text-sm">

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">
                    기존 월 구독료
                  </span>

                  <span className="font-semibold text-slate-800">
                    {formatMoney(
                      memory.current_monthly_cost
                    )}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">
                    연간 예상 절약액
                  </span>

                  <span className="font-semibold text-emerald-600">
                    {formatMoney(
                      memory.yearly_savings
                    )}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">
                    필수 유지 서비스
                  </span>

                  <span className="font-semibold text-slate-800">
                    {memory.protected_service_ids.length}개
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">
                    원래 목표 달성 여부
                  </span>

                  <span className="font-semibold text-slate-800">
                    {memory.goal_achieved === null
                      ? "확인되지 않음"
                      : memory.goal_achieved
                        ? "달성"
                        : "미달성"}
                  </span>
                </div>

                <div className="flex flex-wrap justify-between gap-3">
                  <span className="text-slate-500">
                    전략 재수립 상태
                  </span>

                  <span className="break-all font-semibold text-slate-800">
                    {memory.replanning_status}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">
                    사용자 승인 필요
                  </span>

                  <span
                    className={`font-semibold ${
                      memory.requires_user_approval
                        ? "text-amber-600"
                        : "text-slate-800"
                    }`}
                  >
                    {memory.requires_user_approval
                      ? "필요"
                      : "아니오"}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">
                    API 자동 재시도
                  </span>

                  <span className="font-semibold text-slate-800">
                    {memory.retry_count}회
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">
                    API 장애 복구
                  </span>

                  <span className="font-semibold text-slate-800">
                    {memory.recovered_api_calls}회
                  </span>
                </div>
              </div>
            </div>

            {/* 과거 실패 정보 */}

            {memory.error_message && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-bold text-red-700">
                  과거 실행 오류
                </p>

                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-red-600">
                  {memory.error_message}
                </p>
              </div>
            )}

            {/* 경험 기반 참고 정보 */}

            <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">

              <div className="flex items-center gap-2 text-violet-700">
                <BrainIcon />

                <h4 className="text-sm font-bold">
                  과거 경험에서 얻은 참고 정보
                </h4>
              </div>

              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-violet-900">
                {memory.lesson}
              </p>
            </div>

            {/* 실행 기록 식별자 */}

            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                과거 실행 ID
              </p>

              <p className="mt-1 break-all font-mono text-xs text-slate-600">
                {memory.run_id}
              </p>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

// ==========================================
// 8. 장기 기억 대시보드
// ==========================================

export default function MemoryDashboard({
  result,
}: MemoryDashboardProps) {

  if (result === null) {
    return null;
  }

  const memories =
    result.memories ?? [];

  const successCount =
    memories.filter(
      (memory) =>
        memory.experience_type === "SUCCESS"
    ).length;

  const infeasibleCount =
    memories.filter(
      (memory) =>
        memory.experience_type === "INFEASIBLE"
    ).length;

  const failedCount =
    memories.filter(
      (memory) =>
        memory.experience_type === "FAILED"
    ).length;

  const otherCount =
    memories.filter(
      (memory) =>
        memory.experience_type === "OTHER"
    ).length;

  const highestScore =
    memories.length > 0
      ? Math.max(
          ...memories.map(
            (memory) =>
              memory.score.total_score
          )
        )
      : 0;

  const averageScore =
    memories.length > 0
      ? memories.reduce(
          (sum, memory) =>
            sum + memory.score.total_score,
          0
        ) / memories.length
      : 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-sm">

      {/* 대시보드 헤더 */}

      <div className="bg-gradient-to-r from-violet-700 to-purple-600 p-6 text-white">

        <div className="flex flex-wrap items-center justify-between gap-4">

          <div className="flex items-center gap-3">

            <div className="rounded-xl bg-white/15 p-3">
              <BrainIcon />
            </div>

            <div>
              <p className="text-xs font-semibold tracking-wider text-violet-200">
                LONG-TERM MEMORY
              </p>

              <h2 className="mt-1 text-xl font-bold">
                AI Agent 장기 기억 분석
              </h2>
            </div>
          </div>

          <span className="rounded-full border border-white/30 bg-white/15 px-3 py-1.5 text-xs font-semibold">
            {!result.success
              ? "검색 실패"
              : result.memory_available
                ? "관련 경험 검색 성공"
                : "관련 경험 없음"}
          </span>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-violet-100">
          사용자 목표, 목표 예산, 필수 유지
          조건 및 과거 검증 결과를 비교하여
          현재 요청과 관련성이 높은 실행 경험을
          검색합니다.
        </p>

        <Link
          href="/agent/history"
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/20"
        >
          <HistoryIcon />

          전체 Agent 실행 이력
        </Link>
      </div>

      <div className="space-y-6 p-5 md:p-6">

        {/* 검색 통계 */}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

          <MetricCard
            title="검색 후보"
            value={`${result.candidate_count}개`}
            description="조회한 과거 실행 기록"
          />

          <MetricCard
            title="관련 경험"
            value={`${result.retrieved_count}개`}
            description="관련성 기준을 통과한 기록"
          />

          <MetricCard
            title="검색 소요 시간"
            value={formatElapsed(
              result.elapsed_ms
            )}
            description="과거 경험 검색 처리 시간"
          />
        </div>

        {/* 검색 실패 */}

        {!result.success && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 p-5"
          >
            <h3 className="font-bold text-amber-800">
              장기 기억 검색 실패
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-amber-700">
              {result.error ??
                "과거 경험을 조회하지 못했습니다."}
            </p>

            <p className="mt-2 text-sm leading-relaxed text-amber-700">
              기억 검색에 실패하더라도 현재 목표와
              최신 구독 데이터를 기반으로 기존
              Agent 분석을 진행하도록 설계되었습니다.
            </p>
          </div>
        )}

        {/* 관련 경험 없음 */}

        {result.success &&
          memories.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">

              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-violet-100 text-violet-600">
                <BrainIcon />
              </div>

              <h3 className="mt-4 font-bold text-slate-900">
                관련 과거 경험이 없습니다
              </h3>

              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-500">
                현재 목표와 충분히 유사한 실행
                기록을 찾지 못했습니다. 기존 Agent
                분석 방식으로 새로운 목표를 수행합니다.
              </p>
            </div>
          )}

        {/* 관련 경험 검색 성공 */}

        {result.success &&
          memories.length > 0 && (
            <>

              {/* 관련성 요약 */}

              <div className="grid grid-cols-2 gap-3">

                <MetricCard
                  title="최고 관련성 점수"
                  value={`${formatScore(
                    highestScore
                  )}점`}
                  description="가장 관련성이 높은 경험"
                />

                <MetricCard
                  title="평균 관련성 점수"
                  value={`${formatScore(
                    averageScore
                  )}점`}
                  description="선별된 경험의 평균"
                />
              </div>

              {/* 경험 유형 분포 */}

              <div className="rounded-xl border border-slate-200 p-4">

                <h3 className="text-sm font-bold text-slate-900">
                  검색된 경험 유형
                </h3>

                <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">

                  <div className="rounded-xl bg-emerald-50 p-3">
                    <p className="text-xs font-medium text-emerald-700">
                      성공 경험
                    </p>

                    <p className="mt-2 text-2xl font-bold text-emerald-700">
                      {successCount}
                    </p>
                  </div>

                  <div className="rounded-xl bg-amber-50 p-3">
                    <p className="text-xs font-medium text-amber-700">
                      달성 불가능
                    </p>

                    <p className="mt-2 text-2xl font-bold text-amber-700">
                      {infeasibleCount}
                    </p>
                  </div>

                  <div className="rounded-xl bg-red-50 p-3">
                    <p className="text-xs font-medium text-red-700">
                      실패 경험
                    </p>

                    <p className="mt-2 text-2xl font-bold text-red-700">
                      {failedCount}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-100 p-3">
                    <p className="text-xs font-medium text-slate-600">
                      기타 경험
                    </p>

                    <p className="mt-2 text-2xl font-bold text-slate-700">
                      {otherCount}
                    </p>
                  </div>
                </div>
              </div>

              {/* 검색된 경험 목록 */}

              <div>

                <h3 className="text-base font-bold text-slate-900">
                  관련 과거 실행 경험
                </h3>

                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  종합 관련성 점수가 높은 순서로
                  표시됩니다.
                </p>

                <div className="mt-4 space-y-4">
                  {memories.map(
                    (memory, index) => (
                      <MemoryCard
                        key={memory.run_id}
                        memory={memory}
                        index={index}
                      />
                    )
                  )}
                </div>
              </div>
            </>
          )}

        {/* 검색 알고리즘 정보 */}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">

          <h3 className="text-sm font-bold text-slate-900">
            장기 기억 검색 알고리즘
          </h3>

          <div className="mt-3 flex flex-wrap gap-2">

            {[
              "Weighted Jaccard",
              "Budget Similarity",
              "Constraint Matching",
              "Temporal Decay",
              "Top-K Retrieval",
              "Experience Classification",
            ].map((technology) => (
              <span
                key={technology}
                className="rounded-full border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-violet-700"
              >
                {technology}
              </span>
            ))}
          </div>

          <div className="mt-4 space-y-2 text-xs text-slate-500">

            <p className="break-all">
              검색 방식: {result.retrieval_method}
            </p>

            <p>
              최소 종합 관련성 기준:
              {" "}
              {result.minimum_score}점
            </p>

            <p>
              목표 유사도 최소 기준: 7 / 35점
            </p>

            <p>
              최대 검색 후보: 50개
            </p>

            <p>
              최대 선별 경험: 3개
            </p>
          </div>
        </div>

        {/* 장기 기억 활용 주의사항 */}

        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">

          <h3 className="text-sm font-bold text-blue-800">
            장기 기억 활용 원칙
          </h3>

          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-blue-700">

            <li>
              • 과거 실행 경험은 현재 분석을
              위한 참고 자료입니다.
            </li>

            <li>
              • 관련성 점수는 AI의 정확도 또는
              성공 확률을 의미하지 않습니다.
            </li>

            <li>
              • 현재 사용자 목표와 필수 유지
              조건을 우선합니다.
            </li>

            <li>
              • 과거 최적화 결과를 그대로
              적용하지 않습니다.
            </li>

            <li>
              • 최신 구독 데이터를 기반으로
              다시 계산하고 독립 검증합니다.
            </li>

            <li>
              • 과거 경험 검색 성공이 실제
              AI 판단 능력 향상을 보장하지는
              않습니다.
            </li>

            <li>
              • 과거 경험만으로 실제 구독을
              해지하거나 사용자 승인을
              대신하지 않습니다.
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}