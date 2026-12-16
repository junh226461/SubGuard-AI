"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { createClient } from "../../lib/supabase/client";

import type {
  AgentApprovalRecord,
  AgentApprovalStateResult,
  AgentApprovalResult,
  ApprovableStrategy,
  ApprovalDecision,
} from "../../lib/agentApproval";

// ==========================================
// SubGuard AI 2.0
// Human-in-the-Loop Dashboard
// ==========================================

// ==========================================
// 1. 컴포넌트 타입
// ==========================================

type ApprovalDashboardProps = {
  runId: string | null;

  onDecisionCompleted?: (
    approval: AgentApprovalRecord
  ) => void;
};

type ApprovalApiResponse<T> = {
  success: boolean;

  result?: T;

  error?: string;

  error_code?: string;
};

type ConfirmationState =
  | "APPROVED"
  | "REJECTED"
  | null;

// ==========================================
// 2. 공통 유틸리티
// ==========================================

const supabase = createClient();

function formatMoney(
  value: number | null | undefined
): string {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    return "-";
  }

  return `${value.toLocaleString("ko-KR")}원`;
}

function formatDate(
  value: string | null | undefined
): string {
  if (!value) {
    return "-";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return date.toLocaleString("ko-KR");
}

function calculateSavingsRate(
  currentCost: number,
  monthlySavings: number
): number {
  if (currentCost <= 0) {
    return 0;
  }

  return (
    (monthlySavings / currentCost) *
    100
  );
}

function getStrategyTypeLabel(
  type: string
): string {
  switch (type) {
    case "ORIGINAL_OPTIMIZATION":
      return "기존 목표 최적화";

    case "MINIMUM_BUDGET":
      return "최소 예산";

    case "BALANCED_BUDGET":
      return "비용과 가치 균형";

    case "VALUE_PRESERVATION":
      return "서비스 가치 보존";

    default:
      return "대안 전략";
  }
}

// ==========================================
// 3. API 요청 오류 클래스
// ==========================================

class ApprovalRequestError extends Error {
  readonly code: string;

  readonly status: number;

  constructor(
    message: string,
    code: string,
    status: number
  ) {
    super(message);

    this.name = "ApprovalRequestError";

    this.code = code;

    this.status = status;
  }
}

// ==========================================
// 4. 인증된 API 요청
// ==========================================

async function requestApproval<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (
    sessionError ||
    !session?.access_token
  ) {
    throw new ApprovalRequestError(
      "로그인이 필요합니다.",
      "UNAUTHORIZED",
      401
    );
  }

  const headers = new Headers(
    options.headers
  );

  headers.set(
    "Authorization",
    `Bearer ${session.access_token}`
  );

  if (options.body) {
    headers.set(
      "Content-Type",
      "application/json"
    );
  }

  const response = await fetch(url, {
    ...options,

    headers,

    cache: "no-store",
  });

  let data: ApprovalApiResponse<T>;

  try {
    data = await response.json();
  } catch {
    throw new ApprovalRequestError(
      "서버 응답을 확인하지 못했습니다.",
      "INVALID_RESPONSE",
      response.status
    );
  }

  if (
    !response.ok ||
    !data.success ||
    !data.result
  ) {
    throw new ApprovalRequestError(
      data.error ??
        "사용자 의사결정 처리 중 오류가 발생했습니다.",

      data.error_code ??
        "UNKNOWN_ERROR",

      response.status
    );
  }

  return data.result;
}

// ==========================================
// 5. 금액 표시 컴포넌트
// ==========================================

function MoneyCard({
  label,
  value,
  highlight = false,
}: {
  label: string;

  value: number | null | undefined;

  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
      <p className="text-xs text-slate-400">
        {label}
      </p>

      <p
        className={`mt-2 text-xl font-bold ${
          highlight
            ? "text-emerald-400"
            : "text-white"
        }`}
      >
        {formatMoney(value)}
      </p>
    </div>
  );
}

// ==========================================
// 6. 구독 서비스 목록 컴포넌트
// ==========================================

function StrategyServiceList({
  strategy,
}: {
  strategy: ApprovableStrategy;
}) {
  const keepServices =
    strategy.optimization.keep_services;

  const cancelServices =
    strategy.optimization
      .cancel_review_services;

  const protectedIds = new Set(
    strategy.protected_service_ids
  );

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {/* 유지 추천 서비스 */}

      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
        <h4 className="text-sm font-semibold text-emerald-400">
          유지 추천 서비스
          {" "}
          ({keepServices.length}개)
        </h4>

        <div className="mt-3 space-y-2">
          {keepServices.length === 0 ? (
            <p className="text-xs text-slate-400">
              유지 추천 서비스가 없습니다.
            </p>
          ) : (
            keepServices.map(
              (service) => (
                <div
                  key={
                    service.subscription_id
                  }
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/60 p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-200">
                      {service.service_name}
                    </p>

                    {protectedIds.has(
                      service.subscription_id
                    ) && (
                      <span className="mt-1 inline-block text-xs text-emerald-400">
                        필수 유지 서비스
                      </span>
                    )}
                  </div>

                  <span className="text-sm text-slate-300">
                    {formatMoney(
                      service.monthly_price
                    )}
                  </span>
                </div>
              )
            )
          )}
        </div>
      </div>

      {/* 해지 검토 서비스 */}

      <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
        <h4 className="text-sm font-semibold text-amber-400">
          해지 검토 서비스
          {" "}
          ({cancelServices.length}개)
        </h4>

        <div className="mt-3 space-y-2">
          {cancelServices.length === 0 ? (
            <p className="text-xs text-slate-400">
              해지 검토 서비스가 없습니다.
            </p>
          ) : (
            cancelServices.map(
              (service) => (
                <div
                  key={
                    service.subscription_id
                  }
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/60 p-3"
                >
                  <p className="text-sm font-medium text-slate-200">
                    {service.service_name}
                  </p>

                  <span className="text-sm text-slate-300">
                    {formatMoney(
                      service.monthly_price
                    )}
                  </span>
                </div>
              )
            )
          )}
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-400">
          해지 검토는 추천 계획이며
          실제 구독이 자동으로 해지되지는
          않습니다.
        </p>
      </div>
    </div>
  );
}

// ==========================================
// 7. 개별 전략 선택 카드
// ==========================================

function StrategyCard({
  strategy,
  selected,
  recommended,
  disabled,
  onSelect,
}: {
  strategy: ApprovableStrategy;

  selected: boolean;

  recommended: boolean;

  disabled: boolean;

  onSelect: () => void;
}) {
  const [expanded, setExpanded] =
    useState(false);

  const savingsRate =
    calculateSavingsRate(
      strategy.current_monthly_cost,
      strategy.monthly_savings
    );

  return (
    <div
      className={`rounded-2xl border p-4 transition sm:p-5 ${
        selected
          ? "border-violet-500 bg-violet-500/10"
          : "border-slate-700 bg-slate-900/60"
      }`}
    >
      <label
        className={`flex items-start gap-3 ${
          disabled
            ? "cursor-default"
            : "cursor-pointer"
        }`}
      >
        <input
          type="radio"
          name="agent-approval-strategy"
          value={strategy.id}
          checked={selected}
          disabled={disabled}
          onChange={onSelect}
          className="mt-1 h-4 w-4 accent-violet-500"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-white">
              {strategy.title}
            </h3>

            {recommended && (
              <span className="rounded-full bg-violet-500/20 px-2.5 py-1 text-xs text-violet-300">
                AI 추천
              </span>
            )}
          </div>

          <p className="mt-1 text-xs text-slate-400">
            {getStrategyTypeLabel(
              strategy.type
            )}
          </p>

          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {strategy.description}
          </p>
        </div>
      </label>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MoneyCard
          label="제안 목표 예산"
          value={
            strategy.proposed_target_budget
          }
        />

        <MoneyCard
          label="예상 월 구독료"
          value={strategy.monthly_cost}
        />

        <MoneyCard
          label="월 예상 절약액"
          value={strategy.monthly_savings}
          highlight
        />

        <MoneyCard
          label="연간 예상 절약액"
          value={strategy.yearly_savings}
          highlight
        />
      </div>

      {/* 절약률 */}

      <div className="mt-4">
        <div className="mb-2 flex justify-between text-xs">
          <span className="text-slate-400">
            월 구독료 예상 절감률
          </span>

          <span className="font-semibold text-emerald-400">
            {savingsRate.toFixed(2)}%
          </span>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{
              width: `${Math.min(
                100,
                Math.max(0, savingsRate)
              )}%`,
            }}
          />
        </div>
      </div>

      {/* 독립 검증 */}

      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-400">
          독립 검증 PASS
        </span>

        <span className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300">
          {strategy.verification.passed_checks}
          {" / "}
          {strategy.verification.total_checks}
          {" 검증 통과"}
        </span>

        <span className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300">
          필수 유지
          {" "}
          {strategy.protected_service_ids.length}
          개
        </span>
      </div>

      {/* 서비스 상세 목록 */}

      <button
        type="button"
        aria-expanded={expanded}
        onClick={() =>
          setExpanded(
            (previous) => !previous
          )
        }
        className="mt-4 w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-slate-300 transition hover:border-violet-500 hover:text-white"
      >
        {expanded
          ? "서비스 상세 목록 접기 ▲"
          : "유지 및 해지 검토 서비스 확인 ▼"}
      </button>

      {expanded && (
        <StrategyServiceList
          strategy={strategy}
        />
      )}
    </div>
  );
}

// ==========================================
// 8. 최종 의사결정 결과 컴포넌트
// ==========================================

function DecisionResult({
  approval,
}: {
  approval: AgentApprovalRecord;
}) {
  const approved =
    approval.status === "APPROVED";

  return (
    <div
      className={`rounded-2xl border p-5 ${
        approved
          ? "border-emerald-500/30 bg-emerald-500/5"
          : "border-rose-500/30 bg-rose-500/5"
      }`}
    >
      <div className="flex items-center gap-3">
        <span
          className={`flex h-11 w-11 items-center justify-center rounded-full text-xl ${
            approved
              ? "bg-emerald-500/20 text-emerald-400"
              : "bg-rose-500/20 text-rose-400"
          }`}
        >
          {approved ? "✓" : "×"}
        </span>

        <div>
          <h3
            className={`font-bold ${
              approved
                ? "text-emerald-400"
                : "text-rose-400"
            }`}
          >
            {approved
              ? "사용자 전략 승인 완료"
              : "사용자 전략 거절 완료"}
          </h3>

          <p className="mt-1 text-xs text-slate-400">
            {formatDate(
              approval.decided_at
            )}
          </p>
        </div>
      </div>

      {approved && (
        <>
          <div className="mt-5 rounded-xl border border-slate-700 bg-slate-900/70 p-4">
            <p className="text-xs text-slate-400">
              최종 승인 전략
            </p>

            <p className="mt-2 font-semibold text-white">
              {approval.strategy_title}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MoneyCard
              label="승인 목표 예산"
              value={
                approval.approved_target_budget
              }
            />

            <MoneyCard
              label="예상 월 구독료"
              value={approval.monthly_cost}
            />

            <MoneyCard
              label="월 예상 절약액"
              value={approval.monthly_savings}
              highlight
            />

            <MoneyCard
              label="연간 예상 절약액"
              value={approval.yearly_savings}
              highlight
            />
          </div>
        </>
      )}

      {approval.decision_reason && (
        <div className="mt-4 rounded-xl bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">
            사용자 의사결정 사유
          </p>

          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-200">
            {approval.decision_reason}
          </p>
        </div>
      )}

      <div className="mt-4 space-y-2 rounded-xl border border-slate-700 bg-slate-950/50 p-4 text-sm">
        {approved && (
          <p className="text-emerald-400">
            ✓ 승인 직전 독립 재검증 완료
          </p>
        )}

        <p className="text-emerald-400">
          ✓ 사용자 의사결정 DB 저장 완료
        </p>

        <p className="text-slate-300">
          ✓ 최종 의사결정 중복 저장 방지
        </p>

        <p className="text-slate-400">
          실제 외부 구독 자동 해지 및
          결제 변경 없음
        </p>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-400">
        {approved
          ? "선택한 전략이 구독 관리 계획으로 저장되었습니다. 표시된 절약액은 실제 해지 이후 달성할 수 있는 예상 금액입니다."
          : "이번 실행에서 제안된 전략을 거절했습니다. 기존 구독 정보는 변경되지 않습니다."}
      </p>
    </div>
  );
}

// ==========================================
// 9. 메인 대시보드 컴포넌트
// ==========================================

export default function ApprovalDashboard(
  props: ApprovalDashboardProps
) {
  if (!props.runId) {
    return null;
  }

  // 실행 ID가 변경되면 내부 상태 초기화

  return (
    <ApprovalDashboardContent
      key={props.runId}
      runId={props.runId}
      onDecisionCompleted={
        props.onDecisionCompleted
      }
    />
  );
}

// ==========================================
// 10. 승인 대시보드 내부 상태
// ==========================================

function ApprovalDashboardContent({
  runId,
  onDecisionCompleted,
}: {
  runId: string;

  onDecisionCompleted?: (
    approval: AgentApprovalRecord
  ) => void;
}) {
  const [state, setState] =
    useState<AgentApprovalStateResult | null>(
      null
    );

  const [
    selectedStrategyId,
    setSelectedStrategyId,
  ] = useState("");

  const [reason, setReason] =
    useState("");

  const [acknowledged, setAcknowledged] =
    useState(false);

  const [loading, setLoading] =
    useState(true);

  const [submitting, setSubmitting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [errorCode, setErrorCode] =
    useState<string | null>(null);

  const [
    confirmation,
    setConfirmation,
  ] = useState<ConfirmationState>(
    null
  );

  const [
    successMessage,
    setSuccessMessage,
  ] = useState<string | null>(null);

  const submitLock = useRef(false);

  const mountedRef = useRef(false);

  const requestVersion = useRef(0);

  const submitController =
    useRef<AbortController | null>(
      null
    );

  const loadController =
    useRef<AbortController | null>(
      null
    );

  // ========================================
  // 11. 승인 상태 불러오기
  // ========================================

  const loadApprovalState =
    useCallback(async () => {
      loadController.current?.abort();

      const controller =
        new AbortController();

      loadController.current =
        controller;

      const version =
        ++requestVersion.current;

      setLoading(true);

      setError(null);

      setErrorCode(null);

      try {
        const result =
          await requestApproval<AgentApprovalStateResult>(
            `/api/agent/approval?runId=${encodeURIComponent(
              runId
            )}`,
            {
              method: "GET",

              signal: controller.signal,
            }
          );

        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          version !==
            requestVersion.current
        ) {
          return;
        }

        setState(result);

        setSelectedStrategyId(
          (previous) => {
            if (
              result.approval?.strategy_id
            ) {
              return result.approval
                .strategy_id;
            }

            if (
              result.strategies.some(
                (strategy) =>
                  strategy.id === previous
              )
            ) {
              return previous;
            }

            return (
              result.recommended_strategy_id ??
              result.strategies[0]?.id ??
              ""
            );
          }
        );
      } catch (requestError) {
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          version !==
            requestVersion.current
        ) {
          return;
        }

        setState(null);

        setError(
          requestError instanceof Error
            ? requestError.message
            : "승인 상태를 불러오지 못했습니다."
        );

        setErrorCode(
          requestError instanceof
            ApprovalRequestError
            ? requestError.code
            : "UNKNOWN_ERROR"
        );
      } finally {
        if (
          !controller.signal.aborted &&
          mountedRef.current &&
          version ===
            requestVersion.current
        ) {
          setLoading(false);
        }
      }
    }, [runId]);

  // ========================================
  // 12. 초기 데이터 조회 및 정리
  // ========================================

  useEffect(() => {
    mountedRef.current = true;

    void loadApprovalState();

    return () => {
      mountedRef.current = false;

      requestVersion.current++;

      loadController.current?.abort();

      submitController.current?.abort();
    };
  }, [loadApprovalState]);

  // ========================================
  // 13. 로그인 상태 변경 감지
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
          requestVersion.current++;

          loadController.current?.abort();

          submitController.current?.abort();

          submitLock.current = false;

          setState(null);

          setReason("");

          setSelectedStrategyId("");

          setAcknowledged(false);

          setConfirmation(null);

          setSuccessMessage(null);

          setSubmitting(false);

          setLoading(false);

          setError(
            event === "SIGNED_OUT"
              ? "로그인이 필요합니다."
              : "로그인 상태가 변경되었습니다. 승인 상태를 새로고침해주세요."
          );

          setErrorCode(
            event === "SIGNED_OUT"
              ? "UNAUTHORIZED"
              : null
          );
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // ========================================
  // 14. 현재 선택된 전략
  // ========================================

  const selectedStrategy =
    state?.strategies.find(
      (strategy) =>
        strategy.id ===
        selectedStrategyId
    ) ?? null;

  const approval =
    state?.approval ?? null;

  const alreadyDecided =
    approval?.status === "APPROVED" ||
    approval?.status === "REJECTED";

  const canDecide =
    state?.can_decide === true &&
    !alreadyDecided &&
    !loading &&
    !submitting;

  // ========================================
  // 15. 최종 확인 화면 열기
  // ========================================

  function openConfirmation(
    decision: ApprovalDecision
  ) {
    if (
      !canDecide ||
      submitLock.current
    ) {
      return;
    }

    if (
      decision === "APPROVED" &&
      (
        !selectedStrategy ||
        !acknowledged
      )
    ) {
      return;
    }

    setConfirmation(decision);
  }

  // ========================================
  // 16. 사용자 승인 및 거절 요청
  // ========================================

  async function submitDecision(
    decision: ApprovalDecision
  ) {
    if (
      !canDecide ||
      submitLock.current
    ) {
      return;
    }

    if (
      decision === "APPROVED" &&
      (
        !selectedStrategy ||
        !acknowledged
      )
    ) {
      return;
    }

    submitLock.current = true;

    setSubmitting(true);

    setConfirmation(null);

    setError(null);

    setErrorCode(null);

    setSuccessMessage(null);

    const controller =
      new AbortController();

    submitController.current =
      controller;

    const version =
      ++requestVersion.current;

    try {
      const result =
        await requestApproval<AgentApprovalResult>(
          "/api/agent/approval",
          {
            method: "POST",

            signal: controller.signal,

            body: JSON.stringify({
              runId,

              decision,

              strategyId:
                decision === "APPROVED"
                  ? selectedStrategyId
                  : null,

              reason:
                reason.trim() || null,
            }),
          }
        );

      if (
        controller.signal.aborted ||
        !mountedRef.current ||
        version !==
          requestVersion.current
      ) {
        return;
      }

      if (
        !result.success ||
        !result.approval
      ) {
        throw new ApprovalRequestError(
          result.error ??
            "저장된 의사결정을 확인하지 못했습니다.",

          result.error_code ??
            "INVALID_RESPONSE",

          500
        );
      }

      const savedApproval =
        result.approval;

      setState((previous) => {
        if (!previous) {
          return previous;
        }

        return {
          ...previous,

          status:
            savedApproval.status,

          approval:
            savedApproval,

          can_decide: false,

          requires_user_approval:
            false,
        };
      });

      setSuccessMessage(
        result.message
      );

      try {
        onDecisionCompleted?.(
          savedApproval
        );
      } catch {
        // 저장은 이미 완료되었으므로
        // 부모 컴포넌트 오류와 분리
        console.warn(
          "[Approval Dashboard] 완료 콜백 오류"
        );
      }
    } catch (requestError) {
      if (
        controller.signal.aborted ||
        !mountedRef.current ||
        version !==
          requestVersion.current
      ) {
        return;
      }

      const code =
        requestError instanceof
          ApprovalRequestError
          ? requestError.code
          : "UNKNOWN_ERROR";

      const message =
        requestError instanceof Error
          ? requestError.message
          : "사용자 의사결정 처리 중 오류가 발생했습니다.";

      if (code === "ALREADY_DECIDED") {
        await loadApprovalState();

        if (mountedRef.current) {
          setSuccessMessage(
            "이미 처리된 의사결정 기록을 다시 조회했습니다."
          );
        }
      } else {
        setErrorCode(code);

        setError(message);

        if (
          code === "STALE_STRATEGY" ||
          code === "VERIFICATION_FAILED"
        ) {
          setState((previous) =>
            previous
              ? {
                  ...previous,
                  can_decide: false,
                }
              : previous
          );
        }
      }
    } finally {
      if (
        mountedRef.current &&
        !controller.signal.aborted
      ) {
        submitLock.current = false;

        setSubmitting(false);
      }
    }
  }

  // ========================================
  // 17. 승인할 전략이 없는 경우
  // ========================================

  if (
    !loading &&
    !error &&
    state &&
    state.strategies.length === 0 &&
    !state.approval
  ) {
    return null;
  }

  // ========================================
  // 18. 상태 표시 스타일
  // ========================================

  const statusLabel =
    approval?.status === "APPROVED"
      ? "승인 완료"
      : approval?.status === "REJECTED"
        ? "거절 완료"
        : loading
          ? "조회 중"
          : error
            ? "확인 필요"
            : "승인 대기";

  const statusStyle =
    approval?.status === "APPROVED"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
      : approval?.status === "REJECTED"
        ? "border-rose-500/30 bg-rose-500/10 text-rose-400"
        : "border-amber-500/30 bg-amber-500/10 text-amber-400";

  // ========================================
  // 19. 최종 UI
  // ========================================

  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-violet-500/30 bg-slate-950 text-white">
      {/* 헤더 */}

      <div className="border-b border-violet-500/20 bg-gradient-to-r from-violet-950/80 to-slate-950 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-widest text-violet-400">
              HUMAN-IN-THE-LOOP
            </p>

            <h2 className="mt-2 text-xl font-bold sm:text-2xl">
              사용자 승인 기반 의사결정
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              AI Agent가 검증한 전략을
              사용자가 직접 선택하고
              최종 결정합니다.
            </p>
          </div>

          <span
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${statusStyle}`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        {/* 상태 새로고침 */}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="break-all text-xs text-slate-500">
            실행 ID: {runId}
          </p>

          <button
            type="button"
            disabled={
              loading || submitting
            }
            onClick={() => {
              setConfirmation(null);

              setAcknowledged(false);

              void loadApprovalState();
            }}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 transition hover:border-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            승인 상태 새로고침
          </button>
        </div>

        {/* 로딩 상태 */}

        {loading && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 p-5"
          >
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />

            <p className="text-sm text-slate-300">
              승인 가능한 전략을
              확인하고 있습니다.
            </p>
          </div>
        )}

        {/* 오류 메시지 */}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4"
          >
            <p className="text-sm font-semibold text-rose-400">
              의사결정 처리 안내
            </p>

            <p className="mt-2 text-sm text-slate-300">
              {error}
            </p>

            {errorCode && (
              <p className="mt-2 text-xs text-slate-500">
                오류 코드: {errorCode}
              </p>
            )}

            {(
              errorCode ===
                "STALE_STRATEGY" ||
              errorCode ===
                "VERIFICATION_FAILED"
            ) && (
              <p className="mt-3 text-sm text-amber-400">
                현재 구독 정보를 기준으로
                AI Agent 분석을 다시
                실행해주세요.
              </p>
            )}
          </div>
        )}

        {/* 성공 메시지 */}

        {successMessage && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-400"
          >
            {successMessage}
          </div>
        )}

        {/* 기존 의사결정 결과 */}

        {!loading &&
          approval &&
          alreadyDecided && (
            <DecisionResult
              approval={approval}
            />
          )}

        {/* 승인 대기 화면 */}

        {!loading &&
          state &&
          !alreadyDecided &&
          state.strategies.length > 0 && (
            <>
              {/* 기존 목표 및 구독료 */}

              <div className="grid grid-cols-2 gap-3">
                <MoneyCard
                  label="현재 월 구독료"
                  value={
                    state.strategies[0]
                      .current_monthly_cost
                  }
                />

                <MoneyCard
                  label="기존 목표 예산"
                  value={
                    state.strategies[0]
                      .original_target_budget
                  }
                />
              </div>

              {/* 목표 달성 여부 */}

              <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
                {state.strategies[0]
                  .original_goal_achieved ? (
                  <>
                    <p className="font-semibold text-emerald-400">
                      기존 목표 달성 성공
                    </p>

                    <p className="mt-2 text-sm text-slate-300">
                      기존 목표 예산과
                      필수 유지 조건을 충족한
                      최적화 전략입니다.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-amber-400">
                      기존 목표 달성 불가능
                    </p>

                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      기존 필수 유지 조건을
                      보존하면서 새로운 목표
                      예산을 제안합니다.
                      독립 검증을 통과한
                      대안 전략 중 하나를
                      선택할 수 있습니다.
                    </p>
                  </>
                )}
              </div>

              {/* 전략 선택 */}

              <fieldset
                disabled={
                  !canDecide ||
                  confirmation !== null
                }
                className="space-y-4"
              >
                <legend className="mb-3 text-base font-semibold text-white">
                  승인 가능한 전략
                  {" "}
                  ({state.strategies.length}개)
                </legend>

                {state.strategies.map(
                  (strategy) => (
                    <StrategyCard
                      key={strategy.id}
                      strategy={strategy}
                      selected={
                        selectedStrategyId ===
                        strategy.id
                      }
                      recommended={
                        strategy.id ===
                        state.recommended_strategy_id
                      }
                      disabled={
                        !canDecide ||
                        confirmation !== null
                      }
                      onSelect={() => {
                        setSelectedStrategyId(
                          strategy.id
                        );

                        setAcknowledged(
                          false
                        );
                      }}
                    />
                  )
                )}
              </fieldset>

              {/* 선택 전략 요약 */}

              {selectedStrategy && (
                <div className="rounded-2xl border border-violet-500/30 bg-violet-500/5 p-5">
                  <p className="text-xs font-medium text-violet-400">
                    SELECTED STRATEGY
                  </p>

                  <h3 className="mt-2 font-bold text-white">
                    {selectedStrategy.title}
                  </h3>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <MoneyCard
                      label="월 예상 절약액"
                      value={
                        selectedStrategy
                          .monthly_savings
                      }
                      highlight
                    />

                    <MoneyCard
                      label="연간 예상 절약액"
                      value={
                        selectedStrategy
                          .yearly_savings
                      }
                      highlight
                    />
                  </div>
                </div>
              )}

              {/* 의사결정 사유 */}

              <div>
                <label
                  htmlFor={`approval-reason-${runId}`}
                  className="text-sm font-medium text-slate-200"
                >
                  사용자 의사결정 사유
                  {" "}
                  (선택)
                </label>

                <textarea
                  id={`approval-reason-${runId}`}
                  value={reason}
                  onChange={(event) =>
                    setReason(
                      event.target.value
                    )
                  }
                  maxLength={1000}
                  rows={4}
                  disabled={
                    !canDecide ||
                    confirmation !== null
                  }
                  placeholder="예: 필수 서비스를 유지하면서 월 구독료를 줄일 수 있어 이 전략을 선택했습니다."
                  className="mt-2 w-full resize-y rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-violet-500 disabled:opacity-50"
                />

                <p className="mt-1 text-right text-xs text-slate-500">
                  {reason.length} / 1000
                </p>
              </div>

              {/* 사용자 동의 */}

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-700 bg-slate-900/70 p-4">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  disabled={
                    !canDecide ||
                    confirmation !== null
                  }
                  onChange={(event) =>
                    setAcknowledged(
                      event.target.checked
                    )
                  }
                  className="mt-1 h-4 w-4 shrink-0 accent-violet-500"
                />

                <span className="text-sm leading-relaxed text-slate-300">
                  선택한 전략은 구독 관리
                  계획이며, 실제 외부 구독
                  서비스가 자동으로 해지되거나
                  결제 정보가 변경되지 않음을
                  확인했습니다.
                </span>
              </label>

              {/* 승인 및 거절 버튼 */}

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={
                    !canDecide ||
                    confirmation !== null
                  }
                  onClick={() =>
                    openConfirmation(
                      "REJECTED"
                    )
                  }
                  className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-5 py-3.5 text-sm font-semibold text-rose-400 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  제안된 전략 거절
                </button>

                <button
                  type="button"
                  disabled={
                    !canDecide ||
                    !selectedStrategy ||
                    !acknowledged ||
                    confirmation !== null
                  }
                  onClick={() =>
                    openConfirmation(
                      "APPROVED"
                    )
                  }
                  className="rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  선택한 전략 승인
                </button>
              </div>

              {/* 최종 의사결정 확인 */}

              {confirmation && (
                <div
                  role="group"
                  aria-label="최종 의사결정 확인"
                  className="rounded-2xl border border-violet-500/40 bg-slate-900 p-5"
                >
                  <h3 className="text-lg font-bold text-white">
                    {confirmation ===
                    "APPROVED"
                      ? "선택한 전략을 승인하시겠습니까?"
                      : "모든 제안 전략을 거절하시겠습니까?"}
                  </h3>

                  {confirmation ===
                    "APPROVED" &&
                    selectedStrategy && (
                      <div className="mt-4 rounded-xl bg-slate-950 p-4">
                        <p className="font-semibold text-violet-300">
                          {selectedStrategy.title}
                        </p>

                        <p className="mt-2 text-sm text-slate-300">
                          예상 월 구독료:
                          {" "}
                          {formatMoney(
                            selectedStrategy
                              .monthly_cost
                          )}
                        </p>

                        <p className="mt-1 text-sm text-emerald-400">
                          연간 예상 절약액:
                          {" "}
                          {formatMoney(
                            selectedStrategy
                              .yearly_savings
                          )}
                        </p>
                      </div>
                    )}

                  <p className="mt-4 text-sm leading-relaxed text-slate-400">
                    이번 실행에 대한
                    최종 의사결정은 한 번만
                    저장할 수 있습니다.
                    다른 결정을 내리려면
                    AI Agent 분석을 다시
                    실행해야 합니다.
                  </p>

                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmation(
                          null
                        )
                      }
                      className="rounded-xl border border-slate-700 px-4 py-3 text-sm text-slate-300 hover:bg-slate-800"
                    >
                      취소
                    </button>

                    <button
                      type="button"
                      disabled={!canDecide}
                      onClick={() =>
                        void submitDecision(
                          confirmation
                        )
                      }
                      className={`rounded-xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 ${
                        confirmation ===
                        "APPROVED"
                          ? "bg-violet-600 hover:bg-violet-500"
                          : "bg-rose-600 hover:bg-rose-500"
                      }`}
                    >
                      {confirmation ===
                      "APPROVED"
                        ? "최종 승인"
                        : "최종 거절"}
                    </button>
                  </div>
                </div>
              )}

              {/* 서버 처리 상태 */}

              {submitting && (
                <div
                  role="status"
                  className="flex items-center gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-4"
                >
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />

                  <div>
                    <p className="text-sm font-semibold text-violet-300">
                      사용자 의사결정 처리 중
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      서버에서 요청을 검증하고
                      최종 의사결정을
                      저장하고 있습니다.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}

        {/* 하단 보안 안내 */}

        <div className="border-t border-slate-800 pt-4">
          <p className="text-xs font-medium text-slate-400">
            Human-in-the-Loop Security
          </p>

          <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
            <span>사용자 인증</span>
            <span>·</span>
            <span>서버 측 검증</span>
            <span>·</span>
            <span>승인 직전 재검증</span>
            <span>·</span>
            <span>중복 승인 방지</span>
            <span>·</span>
            <span>의사결정 기록 저장</span>
          </div>
        </div>
      </div>
    </section>
  );
}