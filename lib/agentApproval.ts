import "server-only";

import { createClient } from "@supabase/supabase-js";

import type {
  AgentMemoryRecord,
} from "./agentMemory";

import type {
  OptimizationResult,
  OptimizerSubscription,
} from "./subscriptionOptimizer";

import {
  verifyOptimization,
  type VerificationResult,
} from "./goalVerifier";

import type {
  StrategyType,
} from "./strategyReplanner";

// ==========================================
// SubGuard AI 2.0
// Human-in-the-Loop Approval Engine
// 사용자 승인 기반 의사결정 시스템
// ==========================================

// ==========================================
// 1. 기본 상수
// ==========================================

const MAX_DATABASE_INTEGER = 2147483647;

const MAX_REASON_LENGTH = 1000;

const ORIGINAL_STRATEGY_ID =
  "original-strategy";

// ==========================================
// 2. 승인 관련 타입
// ==========================================

export type ApprovalStatus =
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED";

export type ApprovalDecision =
  | "APPROVED"
  | "REJECTED";

export type ApprovalStrategyType =
  | "ORIGINAL_OPTIMIZATION"
  | StrategyType;

export type ApprovalErrorCode =
  | "INVALID_INPUT"
  | "RUN_NOT_FOUND"
  | "RUN_NOT_COMPLETED"
  | "INVALID_MEMORY"
  | "NO_APPROVABLE_STRATEGY"
  | "STRATEGY_NOT_FOUND"
  | "VERIFICATION_FAILED"
  | "STALE_STRATEGY"
  | "ALREADY_DECIDED"
  | "DATABASE_ERROR"
  | "INTERNAL_ERROR";

// ==========================================
// 3. 승인 가능한 전략 타입
// ==========================================

export type ApprovableStrategy = {
  id: string;

  type: ApprovalStrategyType;

  title: string;

  description: string;

  original_target_budget: number;

  proposed_target_budget: number;

  current_monthly_cost: number;

  monthly_cost: number;

  monthly_savings: number;

  yearly_savings: number;

  protected_service_ids: string[];

  original_goal_achieved: boolean;

  alternative_goal_achieved: boolean;

  optimization: OptimizationResult;

  verification: VerificationResult;
};

// ==========================================
// 4. 승인 기록 타입
// ==========================================

export type AgentApprovalRecord = {
  id: string;

  user_id: string;

  run_id: string;

  strategy_id: string | null;

  strategy_type: ApprovalStrategyType | null;

  strategy_title: string | null;

  status: ApprovalStatus;

  original_target_budget: number | null;

  approved_target_budget: number | null;

  monthly_cost: number | null;

  monthly_savings: number | null;

  yearly_savings: number | null;

  strategy_snapshot: Record<string, unknown>;

  decision_reason: string | null;

  created_at: string;

  decided_at: string | null;

  updated_at: string;
};

// ==========================================
// 5. 승인 요청 타입
// ==========================================

export type AgentApprovalInput = {
  userId: string;

  runId: string;

  decision: ApprovalDecision;

  strategyId?: string | null;

  reason?: string | null;
};

// ==========================================
// 6. 승인 조회 요청 타입
// ==========================================

export type AgentApprovalQuery = {
  userId: string;

  runId: string;
};

// ==========================================
// 7. 승인 처리 결과 타입
// ==========================================

export type AgentApprovalResult = {
  success: boolean;

  status: ApprovalStatus | null;

  approval: AgentApprovalRecord | null;

  message: string;

  error_code: ApprovalErrorCode | null;

  error: string | null;
};

// ==========================================
// 8. 승인 상태 조회 결과 타입
// ==========================================

export type AgentApprovalStateResult = {
  success: boolean;

  run_id: string;

  status: ApprovalStatus | null;

  requires_user_approval: boolean;

  can_decide: boolean;

  strategies: ApprovableStrategy[];

  recommended_strategy_id: string | null;

  approval: AgentApprovalRecord | null;

  error_code: ApprovalErrorCode | null;

  error: string | null;
};

// ==========================================
// 9. 내부 데이터 타입
// ==========================================

type AgentRunRecord = {
  id: string;

  user_id: string;

  status: string;

  target_budget: number | null;

  result: unknown;

  created_at: string;

  completed_at: string | null;
};

type StrategyCollection = {
  strategies: ApprovableStrategy[];

  recommendedStrategyId: string | null;
};

// ==========================================
// 10. 사용자 승인 전용 오류 클래스
// ==========================================

class ApprovalError extends Error {
  readonly code: ApprovalErrorCode;

  constructor(
    code: ApprovalErrorCode,
    message: string
  ) {
    super(message);

    this.name = "ApprovalError";

    this.code = code;
  }
}

// ==========================================
// 11. 서버 전용 Supabase 클라이언트
// ==========================================

function createApprovalClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const serverSecretKey =
    process.env.SUPABASE_SERVER_SECRET_KEY;

  if (!supabaseUrl || !serverSecretKey) {
    throw new ApprovalError(
      "INTERNAL_ERROR",
      "승인 서버 설정이 올바르지 않습니다."
    );
  }

  return createClient(
    supabaseUrl,
    serverSecretKey,
    {
      auth: {
        persistSession: false,

        autoRefreshToken: false,

        detectSessionInUrl: false,
      },
    }
  );
}

type ApprovalClient =
  ReturnType<typeof createApprovalClient>;

// ==========================================
// 12. 공통 유틸리티
// ==========================================

function isValidUuid(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function isValidMoney(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_DATABASE_INTEGER
  );
}

function isValidBigMoney(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isValidServiceIds(
  value: unknown
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 200 &&
    value.every(
      (id) =>
        typeof id === "string" &&
        id.trim().length > 0 &&
        id.length <= 128
    ) &&
    new Set(value).size === value.length
  );
}

function sameIdSet(
  first: string[],
  second: string[]
): boolean {
  const firstSet = new Set(first);

  const secondSet = new Set(second);

  return (
    firstSet.size === secondSet.size &&
    [...firstSet].every(
      (id) => secondSet.has(id)
    )
  );
}

function normalizeReason(
  reason: unknown
): string | null {
  if (
    reason === undefined ||
    reason === null
  ) {
    return null;
  }

  if (typeof reason !== "string") {
    throw new ApprovalError(
      "INVALID_INPUT",
      "의사결정 사유가 올바르지 않습니다."
    );
  }

  const normalized = reason.trim();

  if (
    normalized.length >
    MAX_REASON_LENGTH
  ) {
    throw new ApprovalError(
      "INVALID_INPUT",
      "의사결정 사유는 1000자 이하로 작성해주세요."
    );
  }

  return normalized || null;
}

// ==========================================
// 13. 사용자 및 실행 ID 검증
// ==========================================

function validateQuery(
  input: AgentApprovalQuery
): void {
  if (!isValidUuid(input.userId)) {
    throw new ApprovalError(
      "INVALID_INPUT",
      "사용자 ID가 올바르지 않습니다."
    );
  }

  if (!isValidUuid(input.runId)) {
    throw new ApprovalError(
      "INVALID_INPUT",
      "Agent 실행 ID가 올바르지 않습니다."
    );
  }
}

function validateDecisionInput(
  input: AgentApprovalInput
): void {
  validateQuery(input);

  if (
    input.decision !== "APPROVED" &&
    input.decision !== "REJECTED"
  ) {
    throw new ApprovalError(
      "INVALID_INPUT",
      "승인 또는 거절 상태가 올바르지 않습니다."
    );
  }

  if (input.decision === "APPROVED") {
    if (
      typeof input.strategyId !== "string" ||
      input.strategyId.trim().length === 0 ||
      input.strategyId.length > 128
    ) {
      throw new ApprovalError(
        "INVALID_INPUT",
        "승인할 전략을 선택해주세요."
      );
    }
  }

  if (
    input.decision === "REJECTED" &&
    input.strategyId != null
  ) {
    throw new ApprovalError(
      "INVALID_INPUT",
      "거절 요청에는 전략 ID를 포함하지 마세요."
    );
  }

  normalizeReason(input.reason);
}

// ==========================================
// 14. 기존 Agent 실행 결과 조회
// ==========================================

async function getOwnedRun(
  client: ApprovalClient,
  userId: string,
  runId: string
): Promise<AgentRunRecord> {
  const { data, error } =
    await client
      .from("agent_runs")
      .select(
        "id,user_id,status,target_budget,result,created_at,completed_at"
      )
      .eq("id", runId)
      .eq("user_id", userId)
      .maybeSingle();

  if (error) {
    console.error(
      "[Agent Approval] 실행 조회 오류:",
      error.code
    );

    throw new ApprovalError(
      "DATABASE_ERROR",
      "Agent 실행 결과를 조회하지 못했습니다."
    );
  }

  if (!data) {
    throw new ApprovalError(
      "RUN_NOT_FOUND",
      "해당 Agent 실행 기록을 찾을 수 없습니다."
    );
  }

  return data as AgentRunRecord;
}

// ==========================================
// 15. 저장된 장기 기억 데이터 검증
// ==========================================

function getMemoryRecord(
  run: AgentRunRecord
): AgentMemoryRecord {
  if (run.status !== "completed") {
    throw new ApprovalError(
      "RUN_NOT_COMPLETED",
      "완료된 Agent 실행만 승인할 수 있습니다."
    );
  }

  if (
    !isRecord(run.result) ||
    run.result.schema_version !== 1 ||
    run.result.status !== "completed" ||
    !isRecord(run.result.constraints)
  ) {
    throw new ApprovalError(
      "INVALID_MEMORY",
      "저장된 Agent 실행 데이터가 올바르지 않습니다."
    );
  }

  return run.result as AgentMemoryRecord;
}

// ==========================================
// 16. 독립 검증 결과 확인
// ==========================================

function isPassedVerification(
  verification: VerificationResult | null
): verification is VerificationResult {
  return (
    verification !== null &&
    typeof verification === "object" &&
    verification.success === true &&
    verification.is_valid === true &&
    verification.goal_achieved === true &&
    verification.status === "PASS"
  );
}

// ==========================================
// 17. 승인 가능한 전략 생성
// ==========================================

function buildApprovableStrategy({
  id,
  type,
  title,
  description,
  originalBudget,
  proposedBudget,
  protectedIds,
  originalGoalAchieved,
  optimization,
  verification,
}: {
  id: string;

  type: ApprovalStrategyType;

  title: string;

  description: string;

  originalBudget: number;

  proposedBudget: number;

  protectedIds: string[];

  originalGoalAchieved: boolean;

  optimization: OptimizationResult;

  verification: VerificationResult;
}): ApprovableStrategy {
  if (
    !isValidMoney(originalBudget) ||
    !isValidMoney(proposedBudget) ||
    proposedBudget < originalBudget ||
    !isValidServiceIds(protectedIds)
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "전략의 예산 또는 필수 유지 조건이 올바르지 않습니다."
    );
  }

  if (
    !optimization ||
    optimization.success !== true ||
    optimization.feasible !== true ||
    optimization.optimal !== true ||
    optimization.budget_satisfied !== true ||
    optimization.protected_services_satisfied !== true ||
    !isPassedVerification(verification)
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "독립 검증을 통과하지 못한 전략입니다."
    );
  }

  if (
    optimization.target_budget !==
    proposedBudget
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "전략의 목표 예산이 일치하지 않습니다."
    );
  }

  const currentCost =
    verification.verified_current_monthly_cost;

  const monthlyCost =
    verification.verified_optimized_monthly_cost;

  const monthlySavings =
    verification.verified_monthly_savings;

  const yearlySavings =
    verification.verified_yearly_savings;

  if (
    !isValidMoney(currentCost) ||
    !isValidMoney(monthlyCost) ||
    !isValidMoney(monthlySavings) ||
    !isValidBigMoney(yearlySavings)
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "검증된 금액 데이터가 올바르지 않습니다."
    );
  }

  if (
    monthlyCost > proposedBudget ||
    monthlyCost > currentCost ||
    monthlySavings !==
      currentCost - monthlyCost ||
    yearlySavings !== monthlySavings * 12
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "전략의 비용 계산 결과가 일치하지 않습니다."
    );
  }

  if (
    optimization.current_monthly_cost !==
      currentCost ||
    optimization.optimized_monthly_cost !==
      monthlyCost ||
    optimization.monthly_savings !==
      monthlySavings ||
    optimization.yearly_savings !==
      yearlySavings
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "최적화 결과와 독립 검증 결과가 일치하지 않습니다."
    );
  }

  if (
    !Array.isArray(
      optimization.keep_services
    ) ||
    !Array.isArray(
      optimization.cancel_review_services
    ) ||
    !Array.isArray(
      optimization.all_services
    )
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "전략의 구독 서비스 목록이 올바르지 않습니다."
    );
  }

  const keptIds = new Set(
    optimization.keep_services.map(
      (service) => service.subscription_id
    )
  );

  const allProtectedKept =
    protectedIds.every(
      (id) => keptIds.has(id)
    );

  if (!allProtectedKept) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "필수 유지 서비스가 누락되었습니다."
    );
  }

  return {
    id,

    type,

    title,

    description,

    original_target_budget:
      originalBudget,

    proposed_target_budget:
      proposedBudget,

    current_monthly_cost:
      currentCost,

    monthly_cost:
      monthlyCost,

    monthly_savings:
      monthlySavings,

    yearly_savings:
      yearlySavings,

    protected_service_ids: [
      ...protectedIds,
    ],

    original_goal_achieved:
      originalGoalAchieved,

    alternative_goal_achieved:
      true,

    optimization,

    verification,
  };
}

// ==========================================
// 18. 기존 최적화 및 대안 전략 추출
// ==========================================

function collectStrategies(
  run: AgentRunRecord
): StrategyCollection {
  const memory = getMemoryRecord(run);

  const strategies: ApprovableStrategy[] =
    [];

  const constraints =
    memory.effective_constraints ??
    memory.constraints;

  const originalBudget =
    constraints.target_budget;

  const protectedIds =
    constraints.protected_service_ids;

  if (
    !isValidMoney(originalBudget) ||
    !isValidServiceIds(protectedIds)
  ) {
    return {
      strategies: [],
      recommendedStrategyId: null,
    };
  }

  // ----------------------------------------
  // 18-1. 기존 목표 달성 성공 전략
  // ----------------------------------------

  if (
    memory.optimization &&
    isPassedVerification(
      memory.verification
    ) &&
    memory.goal_achieved === true
  ) {
    const strategy =
      buildApprovableStrategy({
        id: ORIGINAL_STRATEGY_ID,

        type: "ORIGINAL_OPTIMIZATION",

        title: "기존 목표 최적화 전략",

        description:
          "사용자가 설정한 기존 목표 예산과 필수 유지 조건을 충족하는 최적화 전략입니다.",

        originalBudget,

        proposedBudget: originalBudget,

        protectedIds,

        originalGoalAchieved: true,

        optimization:
          memory.optimization,

        verification:
          memory.verification,
      });

    strategies.push(strategy);

    return {
      strategies,

      recommendedStrategyId:
        ORIGINAL_STRATEGY_ID,
    };
  }

  // ----------------------------------------
  // 18-2. 기존 목표 달성 불가능 확인
  // ----------------------------------------

  const originalVerification =
    memory.verification;

  const replanning =
    memory.replanning;

  if (
    !originalVerification ||
    originalVerification.success !== true ||
    originalVerification.is_valid !== true ||
    originalVerification.status !==
      "INFEASIBLE" ||
    originalVerification.goal_achieved !==
      false ||
    !replanning ||
    replanning.success !== true ||
    replanning.status !==
      "ALTERNATIVES_FOUND" ||
    replanning.requires_user_approval !==
      true ||
    replanning.original_goal_achieved !==
      false ||
    replanning.original_target_budget !==
      originalBudget ||
    !Array.isArray(
      replanning.alternatives
    )
  ) {
    return {
      strategies: [],
      recommendedStrategyId: null,
    };
  }

  // ----------------------------------------
  // 18-3. 대안 전략 개별 검증
  // ----------------------------------------

  const usedIds = new Set<string>();

  for (
    const alternative of
    replanning.alternatives
  ) {
    if (
      typeof alternative.id !== "string" ||
      alternative.id.trim().length === 0 ||
      alternative.id.length > 128 ||
      usedIds.has(alternative.id) ||
      ![
        "MINIMUM_BUDGET",
        "BALANCED_BUDGET",
        "VALUE_PRESERVATION",
      ].includes(alternative.type) ||
      alternative.requires_user_approval !==
        true ||
      alternative.original_goal_achieved !==
        false ||
      alternative.alternative_goal_achieved !==
        true ||
      alternative.original_target_budget !==
        originalBudget ||
      !isValidServiceIds(
        alternative.protected_service_ids
      ) ||
      !sameIdSet(
        alternative.protected_service_ids,
        protectedIds
      )
    ) {
      throw new ApprovalError(
        "VERIFICATION_FAILED",
        "저장된 대안 전략의 조건이 올바르지 않습니다."
      );
    }

    const strategy =
      buildApprovableStrategy({
        id: alternative.id,

        type: alternative.type,

        title: alternative.title,

        description:
          alternative.description,

        originalBudget,

        proposedBudget:
          alternative.proposed_target_budget,

        protectedIds,

        originalGoalAchieved: false,

        optimization:
          alternative.optimization,

        verification:
          alternative.verification,
      });

    if (
      strategy.monthly_cost !==
        alternative.monthly_cost ||
      strategy.monthly_savings !==
        alternative.monthly_savings ||
      strategy.yearly_savings !==
        alternative.yearly_savings ||
      strategy.monthly_cost <=
        originalBudget
    ) {
      throw new ApprovalError(
        "VERIFICATION_FAILED",
        "대안 전략의 검증된 결과가 일치하지 않습니다."
      );
    }

    usedIds.add(strategy.id);

    strategies.push(strategy);
  }

  const recommendedStrategyId =
    strategies.some(
      (strategy) =>
        strategy.id ===
        replanning.recommended_strategy_id
    )
      ? replanning.recommended_strategy_id
      : strategies[0]?.id ?? null;

  return {
    strategies,
    recommendedStrategyId,
  };
}

// ==========================================
// 19. 기존 승인 기록 조회
// ==========================================

async function getExistingApproval(
  client: ApprovalClient,
  userId: string,
  runId: string
): Promise<AgentApprovalRecord | null> {
  const { data, error } =
    await client
      .from("agent_approvals")
      .select("*")
      .eq("user_id", userId)
      .eq("run_id", runId)
      .maybeSingle();

  if (error) {
    console.error(
      "[Agent Approval] 승인 조회 오류:",
      error.code
    );

    throw new ApprovalError(
      "DATABASE_ERROR",
      "사용자 승인 기록을 조회하지 못했습니다."
    );
  }

  return data
    ? (data as AgentApprovalRecord)
    : null;
}

// ==========================================
// 20. 현재 활성 구독 정보 조회
// ==========================================

async function getCurrentSubscriptions(
  client: ApprovalClient,
  userId: string
): Promise<OptimizerSubscription[]> {
  const { data, error } =
    await client
      .from("subscriptions")
      .select(
        "id,service_name,monthly_price,is_active"
      )
      .eq("user_id", userId)
      .eq("is_active", true)
      .limit(201);

  if (error) {
    console.error(
      "[Agent Approval] 구독 조회 오류:",
      error.code
    );

    throw new ApprovalError(
      "DATABASE_ERROR",
      "현재 구독 정보를 조회하지 못했습니다."
    );
  }

  const subscriptions =
    data ?? [];

  if (subscriptions.length > 200) {
    throw new ApprovalError(
      "STALE_STRATEGY",
      "현재 구독 수가 분석 가능 범위를 초과했습니다."
    );
  }

  const usedIds = new Set<string>();

  for (const subscription of subscriptions) {
    if (
      typeof subscription.id !== "string" ||
      usedIds.has(subscription.id) ||
      typeof subscription.service_name !==
        "string" ||
      !isValidMoney(
        subscription.monthly_price
      ) ||
      subscription.is_active !== true
    ) {
      throw new ApprovalError(
        "STALE_STRATEGY",
        "현재 구독 정보가 올바르지 않습니다."
      );
    }

    usedIds.add(subscription.id);
  }

  return subscriptions as
    OptimizerSubscription[];
}

// ==========================================
// 21. 분석 이후 구독 정보 변경 여부 확인
// ==========================================

function validateSubscriptionSnapshot(
  subscriptions: OptimizerSubscription[],
  strategy: ApprovableStrategy
): void {
  const historicalServices =
    strategy.optimization.all_services;

  const historicalMap = new Map(
    historicalServices.map(
      (service) => [
        service.subscription_id,
        service,
      ]
    )
  );

  if (
    historicalMap.size !==
      historicalServices.length ||
    subscriptions.length !==
      historicalServices.length
  ) {
    throw new ApprovalError(
      "STALE_STRATEGY",
      "분석 이후 활성 구독 목록이 변경되었습니다. AI Agent 분석을 다시 실행해주세요."
    );
  }

  for (
    const subscription of subscriptions
  ) {
    const historicalService =
      historicalMap.get(
        subscription.id
      );

    if (
      !historicalService ||
      historicalService.monthly_price !==
        subscription.monthly_price ||
      historicalService.service_name !==
        subscription.service_name
    ) {
      throw new ApprovalError(
        "STALE_STRATEGY",
        "분석 이후 구독 정보 또는 구독료가 변경되었습니다. AI Agent 분석을 다시 실행해주세요."
      );
    }
  }

  const currentMonthlyCost =
    subscriptions.reduce(
      (sum, subscription) =>
        sum + subscription.monthly_price,
      0
    );

  if (
    currentMonthlyCost !==
    strategy.current_monthly_cost
  ) {
    throw new ApprovalError(
      "STALE_STRATEGY",
      "현재 월 구독료가 기존 분석 결과와 일치하지 않습니다."
    );
  }
}

// ==========================================
// 22. 승인 직전 독립 검증 재실행
// ==========================================

async function reverifyStrategy(
  client: ApprovalClient,
  userId: string,
  strategy: ApprovableStrategy
): Promise<VerificationResult> {
  console.log(
    "[Agent Approval] 승인 직전 재검증 시작"
  );

  const subscriptions =
    await getCurrentSubscriptions(
      client,
      userId
    );

  validateSubscriptionSnapshot(
    subscriptions,
    strategy
  );

  const verification =
    verifyOptimization({
      subscriptions,

      optimization:
        strategy.optimization,

      targetBudget:
        strategy.proposed_target_budget,

      protectedServiceIds: [
        ...strategy.protected_service_ids,
      ],
    });

  if (
    !isPassedVerification(
      verification
    ) ||
    verification
      .verified_current_monthly_cost !==
      strategy.current_monthly_cost ||
    verification
      .verified_optimized_monthly_cost !==
      strategy.monthly_cost ||
    verification
      .verified_monthly_savings !==
      strategy.monthly_savings ||
    verification
      .verified_yearly_savings !==
      strategy.yearly_savings
  ) {
    throw new ApprovalError(
      "VERIFICATION_FAILED",
      "승인 직전 독립 검증을 통과하지 못했습니다."
    );
  }

  console.log(
    "[Agent Approval] 승인 직전 재검증 PASS"
  );

  return verification;
}

// ==========================================
// 23. 오류 응답 생성
// ==========================================

function getSafeError(
  error: unknown
): {
  code: ApprovalErrorCode;

  message: string;
} {
  if (error instanceof ApprovalError) {
    return {
      code: error.code,

      message: error.message,
    };
  }

  console.error(
    "[Agent Approval] 내부 처리 오류"
  );

  return {
    code: "INTERNAL_ERROR",

    message:
      "사용자 의사결정 처리 중 오류가 발생했습니다.",
  };
}

// ==========================================
// 24. 사용자 승인 상태 조회
// ==========================================

export async function getAgentApprovalState(
  input: AgentApprovalQuery
): Promise<AgentApprovalStateResult> {
  try {
    validateQuery(input);

    const client =
      createApprovalClient();

    const run = await getOwnedRun(
      client,
      input.userId,
      input.runId
    );

    const approval =
      await getExistingApproval(
        client,
        input.userId,
        input.runId
      );

    const collection =
      collectStrategies(run);

    const hasStrategies =
      collection.strategies.length > 0;

    const alreadyDecided =
      approval?.status === "APPROVED" ||
      approval?.status === "REJECTED";

    return {
      success: true,

      run_id: input.runId,

      status:
        approval?.status ??
        (
          hasStrategies
            ? "PENDING_APPROVAL"
            : null
        ),

      requires_user_approval:
        hasStrategies &&
        !alreadyDecided,

      can_decide:
        hasStrategies &&
        !alreadyDecided,

      strategies:
        collection.strategies,

      recommended_strategy_id:
        collection.recommendedStrategyId,

      approval,

      error_code: null,

      error: null,
    };
  } catch (error) {
    const safeError =
      getSafeError(error);

    return {
      success: false,

      run_id: input.runId,

      status: null,

      requires_user_approval: false,

      can_decide: false,

      strategies: [],

      recommended_strategy_id: null,

      approval: null,

      error_code: safeError.code,

      error: safeError.message,
    };
  }
}

// ==========================================
// 25. 사용자 의사결정 저장
// ==========================================

export async function submitAgentApproval(
  input: AgentApprovalInput
): Promise<AgentApprovalResult> {
  try {
    console.log(
      "[Agent Approval] 사용자 의사결정 처리 시작"
    );

    // --------------------------------------
    // 25-1. 요청 데이터 검증
    // --------------------------------------

    validateDecisionInput(input);

    const reason =
      normalizeReason(input.reason);

    const client =
      createApprovalClient();

    // --------------------------------------
    // 25-2. 사용자 실행 기록 검증
    // --------------------------------------

    const run =
      await getOwnedRun(
        client,
        input.userId,
        input.runId
      );

    // --------------------------------------
    // 25-3. 기존 의사결정 확인
    // --------------------------------------

    const existingApproval =
      await getExistingApproval(
        client,
        input.userId,
        input.runId
      );

    if (
      existingApproval &&
      existingApproval.status !==
        "PENDING_APPROVAL"
    ) {
      throw new ApprovalError(
        "ALREADY_DECIDED",
        "이미 승인 또는 거절한 Agent 실행입니다."
      );
    }

    // --------------------------------------
    // 25-4. 승인 가능한 전략 조회
    // --------------------------------------

    const collection =
      collectStrategies(run);

    if (
      collection.strategies.length === 0
    ) {
      throw new ApprovalError(
        "NO_APPROVABLE_STRATEGY",
        "승인하거나 거절할 수 있는 검증된 전략이 없습니다."
      );
    }

    // --------------------------------------
    // 25-5. 선택한 전략 검증
    // --------------------------------------

    let selectedStrategy:
      ApprovableStrategy | null = null;

    let latestVerification:
      VerificationResult | null = null;

    if (input.decision === "APPROVED") {
      selectedStrategy =
        collection.strategies.find(
          (strategy) =>
            strategy.id ===
            input.strategyId
        ) ?? null;

      if (!selectedStrategy) {
        throw new ApprovalError(
          "STRATEGY_NOT_FOUND",
          "선택한 전략이 해당 Agent 실행 결과에 존재하지 않습니다."
        );
      }

      latestVerification =
        await reverifyStrategy(
          client,
          input.userId,
          selectedStrategy
        );
    }

    // --------------------------------------
    // 25-6. 승인 시점 데이터 생성
    // --------------------------------------

    const decidedAt =
      new Date().toISOString();

    const originalBudget =
      collection.strategies[0]
        .original_target_budget;

    const strategySnapshot =
      selectedStrategy
        ? {
            schema_version: 1,

            source_run_id:
              input.runId,

            strategy_id:
              selectedStrategy.id,

            strategy_type:
              selectedStrategy.type,

            strategy_title:
              selectedStrategy.title,

            original_target_budget:
              selectedStrategy
                .original_target_budget,

            approved_target_budget:
              selectedStrategy
                .proposed_target_budget,

            current_monthly_cost:
              selectedStrategy
                .current_monthly_cost,

            monthly_cost:
              selectedStrategy
                .monthly_cost,

            monthly_savings:
              selectedStrategy
                .monthly_savings,

            yearly_savings:
              selectedStrategy
                .yearly_savings,

            protected_service_ids:
              selectedStrategy
                .protected_service_ids,

            original_goal_achieved:
              selectedStrategy
                .original_goal_achieved,

            alternative_goal_achieved:
              selectedStrategy
                .alternative_goal_achieved,

            optimization:
              selectedStrategy
                .optimization,

            verification:
              selectedStrategy
                .verification,

            approval_verification:
              latestVerification,

            approved_at:
              decidedAt,

            execution_scope:
              "PLAN_ONLY",

            external_cancellation_executed:
              false,
          }
        : {
            schema_version: 1,

            source_run_id:
              input.runId,

            rejected_strategy_ids:
              collection.strategies.map(
                (strategy) => strategy.id
              ),

            rejected_at:
              decidedAt,

            execution_scope:
              "PLAN_ONLY",

            external_cancellation_executed:
              false,
          };

    // --------------------------------------
    // 25-7. 데이터베이스 저장 데이터
    // --------------------------------------

    const approvalData = {
      user_id:
        input.userId,

      run_id:
        input.runId,

      strategy_id:
        selectedStrategy?.id ?? null,

      strategy_type:
        selectedStrategy?.type ?? null,

      strategy_title:
        selectedStrategy?.title ?? null,

      status:
        input.decision,

      original_target_budget:
        originalBudget,

      approved_target_budget:
        selectedStrategy
          ?.proposed_target_budget ??
        null,

      monthly_cost:
        selectedStrategy
          ?.monthly_cost ?? null,

      monthly_savings:
        selectedStrategy
          ?.monthly_savings ?? null,

      yearly_savings:
        selectedStrategy
          ?.yearly_savings ?? null,

      strategy_snapshot:
        strategySnapshot,

      decision_reason:
        reason,

      decided_at:
        decidedAt,
    };

    // --------------------------------------
    // 25-8. 원자적인 의사결정 저장
    // --------------------------------------

    let savedApproval:
      AgentApprovalRecord | null = null;

    if (existingApproval) {
      // 승인 대기 행이 존재하는 경우
      // 승인 대기 상태에서만 변경 가능

      const { data, error } =
        await client
          .from("agent_approvals")
          .update(approvalData)
          .eq(
            "id",
            existingApproval.id
          )
          .eq(
            "user_id",
            input.userId
          )
          .eq(
            "run_id",
            input.runId
          )
          .eq(
            "status",
            "PENDING_APPROVAL"
          )
          .select("*")
          .maybeSingle();

      if (error) {
        console.error(
          "[Agent Approval] 승인 변경 오류:",
          error.code
        );

        throw new ApprovalError(
          "DATABASE_ERROR",
          "사용자 의사결정을 저장하지 못했습니다."
        );
      }

      if (!data) {
        throw new ApprovalError(
          "ALREADY_DECIDED",
          "이미 처리된 사용자 의사결정입니다."
        );
      }

      savedApproval =
        data as AgentApprovalRecord;
    } else {
      // 승인 기록이 존재하지 않는 경우
      // 새로운 최종 의사결정 기록 생성

      const { data, error } =
        await client
          .from("agent_approvals")
          .insert(approvalData)
          .select("*")
          .single();

      if (error) {
        // PostgreSQL UNIQUE 제약 조건 위반

        if (error.code === "23505") {
          throw new ApprovalError(
            "ALREADY_DECIDED",
            "이미 처리된 사용자 의사결정입니다."
          );
        }

        console.error(
          "[Agent Approval] 승인 저장 오류:",
          error.code
        );

        throw new ApprovalError(
          "DATABASE_ERROR",
          "사용자 의사결정을 저장하지 못했습니다."
        );
      }

      savedApproval =
        data as AgentApprovalRecord;
    }

    if (!savedApproval) {
      throw new ApprovalError(
        "DATABASE_ERROR",
        "저장된 승인 기록을 확인하지 못했습니다."
      );
    }

    // --------------------------------------
    // 25-9. 처리 완료
    // --------------------------------------

    console.log(
      "[Agent Approval] 의사결정 저장 성공"
    );

    console.log(
      "[Agent Approval] 최종 상태:",
      savedApproval.status
    );

    console.log(
      "[Agent Approval] 실제 외부 구독 변경 없음"
    );

    return {
      success: true,

      status:
        savedApproval.status,

      approval:
        savedApproval,

      message:
        input.decision === "APPROVED"
          ? "선택한 구독 관리 전략을 승인했습니다."
          : "제안된 구독 관리 전략을 거절했습니다.",

      error_code: null,

      error: null,
    };
  } catch (error) {
    const safeError =
      getSafeError(error);

    console.warn(
      "[Agent Approval] 처리 실패:",
      safeError.code
    );

    return {
      success: false,

      status: null,

      approval: null,

      message:
        safeError.message,

      error_code:
        safeError.code,

      error:
        safeError.message,
    };
  }
}