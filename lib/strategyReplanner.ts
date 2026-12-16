
import {
  optimizeSubscriptions,
  type OptimizerSubscription,
  type OptimizerSurvey,
  type OptimizationResult,
} from "./subscriptionOptimizer";

import {
  verifyOptimization,
  type VerificationResult,
} from "./goalVerifier";

// ==========================================
// 1. 전략 재수립 엔진 타입 정의
// ==========================================

export type ReplanningStatus =
  | "NOT_REQUIRED"
  | "ALTERNATIVES_FOUND"
  | "NO_ALTERNATIVE"
  | "FAILED";

export type StrategyType =
  | "MINIMUM_BUDGET"
  | "BALANCED_BUDGET"
  | "VALUE_PRESERVATION";

export type StrategyInput = {
  subscriptions: OptimizerSubscription[];
  surveys: OptimizerSurvey[];

  targetBudget: number;
  protectedServiceIds: string[];

  originalOptimization: OptimizationResult;
  originalVerification: VerificationResult;
};

export type StrategyAlternative = {
  id: string;

  type: StrategyType;

  title: string;
  description: string;

  original_target_budget: number;
  proposed_target_budget: number;

  additional_required_budget: number;

  protected_service_ids: string[];

  monthly_cost: number;
  yearly_cost: number;

  monthly_savings: number;
  yearly_savings: number;

  savings_percentage: number;

  value_retention_percentage: number;

  original_goal_achieved: boolean;

  alternative_goal_achieved: boolean;

  requires_user_approval: boolean;

  optimization: OptimizationResult;
  verification: VerificationResult;

  created_at: string;
};

export type ReplanningStep = {
  step: number;

  action: string;

  status:
    | "success"
    | "error"
    | "skipped";

  description: string;

  created_at: string;
};

export type StrategyReplanningResult = {
  success: boolean;

  status: ReplanningStatus;

  replanning_required: boolean;

  original_goal_achieved: boolean;

  original_verification_status:
    VerificationResult["status"];

  original_target_budget: number;

  minimum_required_budget: number;

  budget_gap: number;

  current_monthly_cost: number;

  failure_analysis: string[];

  alternatives: StrategyAlternative[];

  recommended_strategy_id: string | null;

  attempted_strategy_count: number;

  successful_strategy_count: number;

  failed_strategy_count: number;

  requires_user_approval: boolean;

  steps: ReplanningStep[];

  warnings: string[];

  message: string;

  completed_at: string;
};

// ==========================================
// 2. 내부 전략 후보 타입
// ==========================================

type StrategyCandidate = {
  type: StrategyType;

  title: string;

  description: string;

  targetBudget: number;
};

// ==========================================
// 3. 공통 유틸리티
// ==========================================

const MAX_STRATEGIES = 3;

function formatMoney(value: number): string {
  return `${value.toLocaleString("ko-KR")}원`;
}

function roundPercentage(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Number(
    Math.max(0, Math.min(100, value))
      .toFixed(2)
  );
}

function isValidMoney(value: number): boolean {
  return (
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function createStep(
  steps: ReplanningStep[],
  action: string,
  status: ReplanningStep["status"],
  description: string
): void {
  steps.push({
    step: steps.length + 1,

    action,

    status,

    description,

    created_at: new Date().toISOString(),
  });
}

// ==========================================
// 4. 전략 재수립 입력 데이터 검사
// ==========================================

function validateInput(
  input: StrategyInput
): {
  subscriptions: OptimizerSubscription[];

  protectedServiceIds: string[];

  currentMonthlyCost: number;

  minimumRequiredBudget: number;
} {
  if (!isValidMoney(input.targetBudget)) {
    throw new Error(
      "목표 예산이 올바르지 않습니다."
    );
  }

  if (!Array.isArray(input.subscriptions)) {
    throw new Error(
      "구독 데이터가 올바르지 않습니다."
    );
  }

  if (!Array.isArray(input.surveys)) {
    throw new Error(
      "설문 데이터가 올바르지 않습니다."
    );
  }

  if (
    !Array.isArray(input.protectedServiceIds)
  ) {
    throw new Error(
      "필수 유지 서비스 정보가 올바르지 않습니다."
    );
  }

  const subscriptions =
    input.subscriptions.filter(
      (subscription) =>
        subscription.is_active === true
    );

  const subscriptionMap = new Map<
    string,
    OptimizerSubscription
  >();

  let currentMonthlyCost = 0;

  for (const subscription of subscriptions) {
    if (
      typeof subscription.id !== "string" ||
      !subscription.id.trim()
    ) {
      throw new Error(
        "유효하지 않은 구독 ID가 존재합니다."
      );
    }

    if (
      subscriptionMap.has(subscription.id)
    ) {
      throw new Error(
        "중복된 구독 서비스가 존재합니다."
      );
    }

    if (
      !isValidMoney(
        subscription.monthly_price
      )
    ) {
      throw new Error(
        "구독료 데이터가 올바르지 않습니다."
      );
    }

    subscriptionMap.set(
      subscription.id,
      subscription
    );

    currentMonthlyCost +=
      subscription.monthly_price;
  }

  if (
    !Number.isSafeInteger(
      currentMonthlyCost * 12
    )
  ) {
    throw new Error(
      "구독료 합계가 계산 가능한 범위를 초과했습니다."
    );
  }

  const protectedServiceIds = Array.from(
    new Set(input.protectedServiceIds)
  );

  let minimumRequiredBudget = 0;

  for (const id of protectedServiceIds) {
    const subscription =
      subscriptionMap.get(id);

    if (!subscription) {
      throw new Error(
        "필수 유지 서비스가 활성 구독 목록에 존재하지 않습니다."
      );
    }

    minimumRequiredBudget +=
      subscription.monthly_price;
  }

  return {
    subscriptions,

    protectedServiceIds,

    currentMonthlyCost,

    minimumRequiredBudget,
  };
}

// ==========================================
// 5. 대안 전략 후보 생성
// ==========================================

function generateCandidates(
  targetBudget: number,
  minimumRequiredBudget: number,
  currentMonthlyCost: number
): StrategyCandidate[] {
  const candidates: StrategyCandidate[] = [];

  // 전략 1.
  // 필수 유지 서비스를 보존하는 최소 예산

  const minimumBudget = Math.max(
    targetBudget,
    minimumRequiredBudget
  );

  candidates.push({
    type: "MINIMUM_BUDGET",

    title: "최소 예산 전략",

    description:
      "필수 유지 서비스를 보존하면서 가능한 가장 낮은 목표 예산을 적용합니다.",

    targetBudget: minimumBudget,
  });

  // 전략 2.
  // 최소 예산과 현재 지출의 중간 예산

  const balancedBudget =
    minimumBudget +
    Math.floor(
      Math.max(
        0,
        currentMonthlyCost - minimumBudget
      ) / 2
    );

  candidates.push({
    type: "BALANCED_BUDGET",

    title: "비용과 서비스 가치 균형 전략",

    description:
      "최소 예산보다 여유 있는 예산을 적용하여 비용 절감과 서비스 가치 보존의 균형을 고려합니다.",

    targetBudget: balancedBudget,
  });

  // 전략 3.
  // 현재 지출과 최소 예산 차이의
  // 75%를 추가 예산으로 허용

  const valuePreservationBudget =
    minimumBudget +
    Math.floor(
      Math.max(
        0,
        currentMonthlyCost - minimumBudget
      ) * 0.75
    );

  candidates.push({
    type: "VALUE_PRESERVATION",

    title: "서비스 가치 보존 전략",

    description:
      "비교적 여유 있는 예산에서 사용 가치가 높은 서비스를 최대한 유지하도록 최적화합니다.",

    targetBudget: valuePreservationBudget,
  });

  // 동일한 예산을 사용하는 후보 제거

  const usedBudgets = new Set<number>();

  return candidates
    .filter((candidate) => {
      if (
        !isValidMoney(candidate.targetBudget)
      ) {
        return false;
      }

      if (
        candidate.targetBudget >
        currentMonthlyCost
      ) {
        return false;
      }

      if (
        usedBudgets.has(
          candidate.targetBudget
        )
      ) {
        return false;
      }

      usedBudgets.add(
        candidate.targetBudget
      );

      return true;
    })
    .slice(0, MAX_STRATEGIES);
}

// ==========================================
// 6. 개별 대안 전략 실행
// ==========================================

function evaluateCandidate({
  candidate,
  index,
  subscriptions,
  surveys,
  protectedServiceIds,
  originalTargetBudget,
}: {
  candidate: StrategyCandidate;

  index: number;

  subscriptions: OptimizerSubscription[];

  surveys: OptimizerSurvey[];

  protectedServiceIds: string[];

  originalTargetBudget: number;
}): StrategyAlternative {
  // --------------------------------------
  // 6-1. 실제 최적화 알고리즘 재실행
  // --------------------------------------

  const optimization =
    optimizeSubscriptions({
      subscriptions,

      surveys,

      targetBudget:
        candidate.targetBudget,

      protectedServiceIds: [
        ...protectedServiceIds,
      ],
    });

  // --------------------------------------
  // 6-2. 독립적인 검증 엔진 재실행
  // --------------------------------------

  const verification =
    verifyOptimization({
      subscriptions,

      optimization,

      targetBudget:
        candidate.targetBudget,

      protectedServiceIds: [
        ...protectedServiceIds,
      ],
    });

  // --------------------------------------
  // 6-3. 검증 통과 여부 확인
  // --------------------------------------

  if (
    !optimization.success ||
    !optimization.feasible ||
    !optimization.optimal ||
    !verification.success ||
    !verification.is_valid ||
    !verification.goal_achieved ||
    verification.status !== "PASS"
  ) {
    throw new Error(
      "대안 전략이 독립 검증을 통과하지 못했습니다."
    );
  }

  // --------------------------------------
  // 6-4. 독립 검증된 금액 사용
  // --------------------------------------

  const monthlyCost =
    verification
      .verified_optimized_monthly_cost;

  const monthlySavings =
    verification
      .verified_monthly_savings;

  const yearlySavings =
    verification
      .verified_yearly_savings;

  const savingsPercentage =
    verification
      .verified_savings_percentage;

  if (
    monthlyCost === null ||
    monthlySavings === null ||
    yearlySavings === null ||
    savingsPercentage === null
  ) {
    throw new Error(
      "대안 전략의 검증된 금액 정보가 없습니다."
    );
  }

  // --------------------------------------
  // 6-5. 필수 유지 서비스 추가 확인
  // --------------------------------------

  const keptIds = new Set(
    optimization.keep_services.map(
      (service) => service.subscription_id
    )
  );

  const allProtectedServicesKept =
    protectedServiceIds.every(
      (id) => keptIds.has(id)
    );

  if (!allProtectedServicesKept) {
    throw new Error(
      "대안 전략에서 필수 유지 서비스가 누락되었습니다."
    );
  }

  // --------------------------------------
  // 6-6. 서비스 가치 보존율 계산
  // --------------------------------------

  const totalValue =
    optimization.total_value_score;

  const optimizedValue =
    optimization.optimized_value_score;

  const valueRetentionPercentage =
    totalValue > 0 &&
    optimizedValue !== null
      ? roundPercentage(
          (optimizedValue / totalValue) * 100
        )
      : 0;

  // --------------------------------------
  // 6-7. 원래 목표와 대안 목표 구분
  // --------------------------------------

  const originalGoalAchieved =
    monthlyCost <= originalTargetBudget &&
    allProtectedServicesKept;

  const alternativeGoalAchieved =
    monthlyCost <= candidate.targetBudget &&
    allProtectedServicesKept;

  // --------------------------------------
  // 6-8. 최종 대안 전략 반환
  // --------------------------------------

  return {
    id: `strategy-${index + 1}`,

    type: candidate.type,

    title: candidate.title,

    description: candidate.description,

    original_target_budget:
      originalTargetBudget,

    proposed_target_budget:
      candidate.targetBudget,

    additional_required_budget:
      Math.max(
        0,
        candidate.targetBudget -
          originalTargetBudget
      ),

    protected_service_ids: [
      ...protectedServiceIds,
    ],

    monthly_cost: monthlyCost,

    yearly_cost: monthlyCost * 12,

    monthly_savings: monthlySavings,

    yearly_savings: yearlySavings,

    savings_percentage:
      savingsPercentage,

    value_retention_percentage:
      valueRetentionPercentage,

    original_goal_achieved:
      originalGoalAchieved,

    alternative_goal_achieved:
      alternativeGoalAchieved,

    requires_user_approval: true,

    optimization,

    verification,

    created_at: new Date().toISOString(),
  };
}

// ==========================================
// 7. 중복 대안 전략 제거
// ==========================================

function removeDuplicateAlternatives(
  alternatives: StrategyAlternative[]
): StrategyAlternative[] {
  const usedCombinations =
    new Set<string>();

  return alternatives.filter(
    (alternative) => {
      const combinationKey =
        JSON.stringify(
          alternative.optimization
            .keep_services
            .map(
              (service) =>
                service.subscription_id
            )
            .sort()
        );

      if (
        usedCombinations.has(
          combinationKey
        )
      ) {
        return false;
      }

      usedCombinations.add(
        combinationKey
      );

      return true;
    }
  );
}

// ==========================================
// 8. 추천 대안 전략 선택
// ==========================================

function selectRecommendedStrategy(
  alternatives: StrategyAlternative[]
): string | null {
  if (alternatives.length === 0) {
    return null;
  }

  // 원래 사용자 목표를 최대한 존중하기 위해
  // 추가 예산이 가장 적은 전략을 우선 추천
  //
  // 추가 예산이 동일한 경우
  // 가치 보존율이 높은 전략 우선
  //
  // 가치 보존율도 동일하면
  // 월 예상 절약액이 높은 전략 우선

  const sorted = [...alternatives].sort(
    (a, b) => {
      if (
        a.additional_required_budget !==
        b.additional_required_budget
      ) {
        return (
          a.additional_required_budget -
          b.additional_required_budget
        );
      }

      if (
        a.value_retention_percentage !==
        b.value_retention_percentage
      ) {
        return (
          b.value_retention_percentage -
          a.value_retention_percentage
        );
      }

      return (
        b.monthly_savings -
        a.monthly_savings
      );
    }
  );

  return sorted[0]?.id ?? null;
}

// ==========================================
// 9. 메인 전략 재수립 엔진
// ==========================================

export function replanStrategy(
  input: StrategyInput
): StrategyReplanningResult {
  const steps: ReplanningStep[] = [];

  const warnings: string[] = [];

  const failureAnalysis: string[] = [];

  let currentMonthlyCost = 0;

  let minimumRequiredBudget = 0;

  let budgetGap = 0;

  let attemptedStrategyCount = 0;

  let failedStrategyCount = 0;

  const alternatives: StrategyAlternative[] =
    [];

  // 공통 결과 생성 함수

  function buildResult({
    success,
    status,
    message,
    finalAlternatives = [],
  }: {
    success: boolean;

    status: ReplanningStatus;

    message: string;

    finalAlternatives?:
      StrategyAlternative[];
  }): StrategyReplanningResult {
    return {
      success,

      status,

      replanning_required:
        input.originalVerification.status !==
        "PASS",

      original_goal_achieved:
        input.originalVerification
          .goal_achieved,

      original_verification_status:
        input.originalVerification.status,

      original_target_budget:
        input.targetBudget,

      minimum_required_budget:
        minimumRequiredBudget,

      budget_gap: budgetGap,

      current_monthly_cost:
        currentMonthlyCost,

      failure_analysis:
        failureAnalysis,

      alternatives:
        finalAlternatives,

      recommended_strategy_id:
        selectRecommendedStrategy(
          finalAlternatives
        ),

      attempted_strategy_count:
        attemptedStrategyCount,

      successful_strategy_count:
        alternatives.length,

      failed_strategy_count:
        failedStrategyCount,

      requires_user_approval:
        finalAlternatives.length > 0,

      steps,

      warnings,

      message,

      completed_at:
        new Date().toISOString(),
    };
  }

  try {
    // ====================================
    // 9-1. 원본 데이터 확인
    // ====================================

    const validated =
      validateInput(input);

    const subscriptions =
      validated.subscriptions;

    const protectedServiceIds =
      validated.protectedServiceIds;

    currentMonthlyCost =
      validated.currentMonthlyCost;

    minimumRequiredBudget =
      validated.minimumRequiredBudget;

    budgetGap = Math.max(
      0,
      minimumRequiredBudget -
        input.targetBudget
    );

    createStep(
      steps,

      "VALIDATE_INPUT",

      "success",

      `활성 구독 ${subscriptions.length}개 및 필수 유지 서비스 ${protectedServiceIds.length}개 확인 완료`
    );

    // ====================================
    // 9-2. 원래 최적화 결과 재검증
    // ====================================

    const originalRecheck =
      verifyOptimization({
        subscriptions,

        optimization:
          input.originalOptimization,

        targetBudget:
          input.targetBudget,

        protectedServiceIds,
      });

    if (
      originalRecheck.status !==
        input.originalVerification.status ||
      originalRecheck.goal_achieved !==
        input.originalVerification
          .goal_achieved ||
      originalRecheck.is_valid !==
        input.originalVerification.is_valid
    ) {
      throw new Error(
        "기존 검증 결과와 재검증 결과가 일치하지 않습니다."
      );
    }

    createStep(
      steps,

      "RECHECK_ORIGINAL_RESULT",

      "success",

      `기존 최적화 결과 재검증 완료: ${originalRecheck.status}`
    );

    // ====================================
    // 9-3. 기존 목표 달성 여부 확인
    // ====================================

    if (
      originalRecheck.status === "PASS" &&
      originalRecheck.success &&
      originalRecheck.is_valid &&
      originalRecheck.goal_achieved
    ) {
      createStep(
        steps,

        "CHECK_REPLANNING_REQUIRED",

        "skipped",

        "기존 목표를 달성했으므로 전략 재수립이 필요하지 않습니다."
      );

      return buildResult({
        success: true,

        status: "NOT_REQUIRED",

        message:
          "기존 최적화 결과가 사용자 목표를 충족하므로 전략을 변경하지 않았습니다.",
      });
    }

    // ====================================
    // 9-4. 데이터 또는 계산 오류 처리
    // ====================================

    if (
      originalRecheck.status === "FAIL" ||
      !originalRecheck.success ||
      !originalRecheck.is_valid
    ) {
      failureAnalysis.push(
        ...originalRecheck.failure_reasons
      );

      warnings.push(
        "데이터 또는 계산 오류가 발견된 경우 목표 예산을 완화하여 오류를 숨기지 않습니다."
      );

      createStep(
        steps,

        "ANALYZE_FAILURE",

        "error",

        "원래 최적화 결과의 무결성 검증에 실패했습니다."
      );

      return buildResult({
        success: false,

        status: "FAILED",

        message:
          "원본 최적화 결과의 오류를 먼저 해결해야 합니다.",
      });
    }

    // ====================================
    // 9-5. 목표 달성 불가능 원인 분석
    // ====================================

    if (
      originalRecheck.status !==
        "INFEASIBLE" ||
      budgetGap <= 0
    ) {
      throw new Error(
        "전략 재수립이 가능한 예산 충돌 상태가 아닙니다."
      );
    }

    failureAnalysis.push(
      `기존 목표 예산은 ${formatMoney(
        input.targetBudget
      )}입니다.`
    );

    failureAnalysis.push(
      `필수 유지 서비스의 최소 비용은 ${formatMoney(
        minimumRequiredBudget
      )}입니다.`
    );

    failureAnalysis.push(
      `기존 목표를 충족하기 위해서는 최소 ${formatMoney(
        budgetGap
      )}의 예산 차이를 해결해야 합니다.`
    );

    failureAnalysis.push(
      "필수 유지 서비스 조건을 변경하지 않고 목표 예산에 대한 대안 전략을 생성합니다."
    );

    createStep(
      steps,

      "ANALYZE_FAILURE",

      "success",

      `필수 유지 비용과 목표 예산 간 ${formatMoney(
        budgetGap
      )}의 충돌 확인`
    );

    // ====================================
    // 9-6. 대안 전략 후보 생성
    // ====================================

    const candidates =
      generateCandidates(
        input.targetBudget,

        minimumRequiredBudget,

        currentMonthlyCost
      );

    createStep(
      steps,

      "GENERATE_STRATEGIES",

      "success",

      `${candidates.length}개의 대안 전략 후보 생성 완료`
    );

    // ====================================
    // 9-7. 대안 전략별 재최적화 및 재검증
    // ====================================

    for (
      let index = 0;
      index < candidates.length;
      index++
    ) {
      const candidate =
        candidates[index];

      attemptedStrategyCount++;

      createStep(
        steps,

        "REOPTIMIZE",

        "success",

        `${candidate.title}: 목표 예산 ${formatMoney(
          candidate.targetBudget
        )}으로 재최적화 시작`
      );

      try {
        const alternative =
          evaluateCandidate({
            candidate,

            index,

            subscriptions,

            surveys: input.surveys,

            protectedServiceIds,

            originalTargetBudget:
              input.targetBudget,
          });

        alternatives.push(alternative);

        createStep(
          steps,

          "REVERIFY",

          "success",

          `${candidate.title} 독립 검증 PASS. 월 예상 절약액 ${formatMoney(
            alternative.monthly_savings
          )}`
        );

      } catch (error) {
        failedStrategyCount++;

        const message =
          error instanceof Error
            ? error.message
            : "알 수 없는 전략 실행 오류";

        warnings.push(
          `${candidate.title}: ${message}`
        );

        createStep(
          steps,

          "REVERIFY",

          "error",

          `${candidate.title} 실행 실패: ${message}`
        );
      }
    }

    // ====================================
    // 9-8. 동일한 구독 조합 제거
    // ====================================

    const uniqueAlternatives =
      removeDuplicateAlternatives(
        alternatives
      );

    createStep(
      steps,

      "REMOVE_DUPLICATES",

      "success",

      `검증을 통과한 ${alternatives.length}개 전략 중 서로 다른 구독 조합 ${uniqueAlternatives.length}개 선별`
    );

    // ====================================
    // 9-9. 유효한 대안이 없는 경우
    // ====================================

    if (uniqueAlternatives.length === 0) {
      const executionFailed =
        failedStrategyCount > 0;

      return buildResult({
        success: !executionFailed,

        status: executionFailed
          ? "FAILED"
          : "NO_ALTERNATIVE",

        message: executionFailed
          ? "대안 전략 실행 과정에서 오류가 발생했습니다."
          : "현재 조건에서 제시할 수 있는 대안 전략을 찾지 못했습니다.",
      });
    }

    // ====================================
    // 9-10. 최종 추천 전략 선택
    // ====================================

    const recommendedId =
      selectRecommendedStrategy(
        uniqueAlternatives
      );

    const recommended =
      uniqueAlternatives.find(
        (alternative) =>
          alternative.id === recommendedId
      );

    createStep(
      steps,

      "SELECT_RECOMMENDATION",

      "success",

      recommended
        ? `${recommended.title}을 우선 추천합니다.`
        : "검증된 대안 전략을 생성했습니다."
    );

    // ====================================
    // 9-11. 사용자 승인 조건 유지
    // ====================================

    warnings.push(
      "원래 목표 예산과 필수 유지 조건은 변경되지 않았습니다."
    );

    warnings.push(
      "대안 목표 예산은 사용자에게 제안하는 값이며 자동 적용되지 않습니다."
    );

    warnings.push(
      "실제 구독 해지나 결제 변경은 실행되지 않았습니다."
    );

    warnings.push(
      "생성된 전략은 제한된 예산 후보를 비교한 결과이며 가능한 모든 대안을 탐색한 것은 아닙니다."
    );

    createStep(
      steps,

      "REQUIRE_USER_APPROVAL",

      "success",

      "대안 전략 생성 완료. 사용자 승인 대기 상태로 반환합니다."
    );

    // ====================================
    // 9-12. 최종 전략 재수립 결과
    // ====================================

    return buildResult({
      success: true,

      status: "ALTERNATIVES_FOUND",

      message:
        `기존 목표 달성은 불가능하지만 필수 유지 조건을 보존하는 ${uniqueAlternatives.length}개의 검증된 대안 전략을 생성했습니다.`,

      finalAlternatives:
        uniqueAlternatives,
    });

  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "전략 재수립 중 알 수 없는 오류가 발생했습니다.";

    warnings.push(message);

    createStep(
      steps,

      "REPLANNING_ERROR",

      "error",

      message
    );

    return buildResult({
      success: false,

      status: "FAILED",

      message,
    });
  }
}
