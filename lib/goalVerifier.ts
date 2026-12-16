// ==========================================
// SubGuard AI 2.0
// Goal Verification Engine
// 독립적인 목표 달성 및 결과 검증 엔진
// ==========================================

import type {
  OptimizationResult,
  OptimizerSubscription,
} from "./subscriptionOptimizer";

// ==========================================
// 1. 타입 정의
// ==========================================

export type VerificationStatus =
  | "PASS"
  | "FAIL"
  | "INFEASIBLE";

export type VerificationCheckStatus =
  | "PASS"
  | "FAIL"
  | "SKIP";

export type VerificationCheck = {
  id: string;
  title: string;
  status: VerificationCheckStatus;
  expected: string;
  actual: string;
  message: string;
};

export type VerificationInput = {
  subscriptions: OptimizerSubscription[];
  optimization: OptimizationResult;
  targetBudget: number;
  protectedServiceIds?: string[];
};

export type VerificationResult = {
  success: boolean;

  status: VerificationStatus;

  goal_achieved: boolean;
  is_valid: boolean;

  message: string;

  total_checks: number;
  passed_checks: number;
  failed_checks: number;
  skipped_checks: number;

  verification_score: number;

  target_budget: number;

  verified_current_monthly_cost: number;
  verified_optimized_monthly_cost: number | null;

  verified_monthly_savings: number | null;
  verified_yearly_savings: number | null;
  verified_savings_percentage: number | null;

  minimum_required_budget: number;

  budget_gap: number | null;

  checks: VerificationCheck[];

  failure_reasons: string[];
  suggestions: string[];

  verified_at: string;
};

// ==========================================
// 2. 공통 유틸리티
// ==========================================

function formatMoney(
  value: number | null
): string {
  if (value === null) {
    return "계산 불가";
  }

  return `${value.toLocaleString("ko-KR")}원`;
}

function sumNumbers(
  values: number[]
): number {
  const result = values.reduce(
    (sum, value) => sum + value,
    0
  );

  if (!Number.isSafeInteger(result)) {
    throw new Error(
      "검증 과정에서 계산 범위를 초과했습니다."
    );
  }

  return result;
}

function hasDuplicates(
  values: string[]
): boolean {
  return new Set(values).size !== values.length;
}

function sameIds(
  first: string[],
  second: string[]
): boolean {
  if (
    first.length !== second.length ||
    hasDuplicates(first) ||
    hasDuplicates(second)
  ) {
    return false;
  }

  const secondSet = new Set(second);

  return first.every(
    (id) => secondSet.has(id)
  );
}

// ==========================================
// 3. 목표 검증 메인 함수
// ==========================================

export function verifyOptimization(
  input: VerificationInput
): VerificationResult {
  const {
    subscriptions,
    optimization,
    targetBudget,
    protectedServiceIds = [],
  } = input;

  const checks: VerificationCheck[] = [];

  const suggestions: string[] = [];

  // ----------------------------------------
  // 3-1. 검증 항목 등록 함수
  // ----------------------------------------

  function addCheck(
    id: string,
    title: string,
    passed: boolean,
    expected: string,
    actual: string,
    message: string
  ) {
    checks.push({
      id,
      title,
      status: passed ? "PASS" : "FAIL",
      expected,
      actual,
      message,
    });
  }

  function skipCheck(
    id: string,
    title: string,
    message: string
  ) {
    checks.push({
      id,
      title,
      status: "SKIP",
      expected: "-",
      actual: "-",
      message,
    });
  }

  // ----------------------------------------
  // 3-2. 입력 데이터 검증
  // ----------------------------------------

  if (
    !Number.isSafeInteger(targetBudget) ||
    targetBudget < 0
  ) {
    throw new Error(
      "검증 대상 목표 예산이 올바르지 않습니다."
    );
  }

  const activeSubscriptions =
    subscriptions.filter(
      (subscription) =>
        subscription.is_active
    );

  const activeIds =
    activeSubscriptions.map(
      (subscription) => subscription.id
    );

  if (hasDuplicates(activeIds)) {
    throw new Error(
      "활성 구독 데이터에 중복 ID가 존재합니다."
    );
  }

  for (const subscription of activeSubscriptions) {
    if (
      !Number.isSafeInteger(
        subscription.monthly_price
      ) ||
      subscription.monthly_price < 0
    ) {
      throw new Error(
        `${subscription.service_name}의 구독료가 올바르지 않습니다.`
      );
    }
  }

  const subscriptionMap = new Map(
    activeSubscriptions.map(
      (subscription) => [
        subscription.id,
        subscription,
      ]
    )
  );

  const protectedIds = Array.from(
    new Set(protectedServiceIds)
  );

  for (const id of protectedIds) {
    if (!subscriptionMap.has(id)) {
      throw new Error(
        "유효하지 않은 필수 유지 서비스가 존재합니다."
      );
    }
  }

  const protectedSet =
    new Set(protectedIds);

  // ----------------------------------------
  // 3-3. 원본 데이터 기반 지출 재계산
  // ----------------------------------------

  const currentMonthlyCost = sumNumbers(
    activeSubscriptions.map(
      (subscription) =>
        subscription.monthly_price
    )
  );

  const currentYearlyCost = sumNumbers(
    Array(12).fill(currentMonthlyCost)
  );

  const minimumRequiredBudget = sumNumbers(
    activeSubscriptions
      .filter((subscription) =>
        protectedSet.has(subscription.id)
      )
      .map(
        (subscription) =>
          subscription.monthly_price
      )
  );

  const actuallyInfeasible =
    minimumRequiredBudget > targetBudget;

  // ----------------------------------------
  // 3-4. 최적화 실행 상태 검사
  // ----------------------------------------

  addCheck(
    "optimization_success",
    "최적화 실행 상태",
    optimization.success === true,
    "정상 실행",
    optimization.success
      ? "정상 실행"
      : "실행 실패",
    "최적화 엔진이 정상적으로 결과를 반환했는지 검사합니다."
  );

  // ----------------------------------------
  // 3-5. 사용자 목표 예산 일치 검사
  // ----------------------------------------

  addCheck(
    "target_budget",
    "사용자 목표 예산 일치",
    optimization.target_budget ===
      targetBudget,
    formatMoney(targetBudget),
    formatMoney(
      optimization.target_budget
    ),
    "사용자가 지정한 예산과 최적화에 사용된 예산을 비교합니다."
  );

  // ----------------------------------------
  // 3-6. 기존 월 구독료 검사
  // ----------------------------------------

  addCheck(
    "current_monthly_cost",
    "기존 월 구독료 검증",
    optimization.current_monthly_cost ===
      currentMonthlyCost,
    formatMoney(currentMonthlyCost),
    formatMoney(
      optimization.current_monthly_cost
    ),
    "원본 활성 구독 데이터의 월 구독료를 다시 합산합니다."
  );

  // ----------------------------------------
  // 3-7. 기존 연간 구독료 검사
  // ----------------------------------------

  addCheck(
    "current_yearly_cost",
    "기존 연간 구독료 검증",
    optimization.current_yearly_cost ===
      currentYearlyCost,
    formatMoney(currentYearlyCost),
    formatMoney(
      optimization.current_yearly_cost
    ),
    "월 구독료에 12개월을 곱하여 검증합니다."
  );

  // ----------------------------------------
  // 3-8. 필수 유지 서비스 비용 검사
  // ----------------------------------------

  addCheck(
    "protected_monthly_cost",
    "필수 유지 서비스 비용 검증",
    optimization.protected_monthly_cost ===
      minimumRequiredBudget,
    formatMoney(minimumRequiredBudget),
    formatMoney(
      optimization.protected_monthly_cost
    ),
    "사용자가 보호한 서비스의 실제 비용을 재계산합니다."
  );

  // ----------------------------------------
  // 3-9. 전체 서비스 데이터 무결성 검사
  // ----------------------------------------

  const allServiceIds =
    optimization.all_services.map(
      (service) => service.subscription_id
    );

  addCheck(
    "service_integrity",
    "전체 서비스 데이터 무결성",
    sameIds(activeIds, allServiceIds),
    `활성 서비스 ${activeIds.length}개`,
    `분석 서비스 ${allServiceIds.length}개`,
    "존재하지 않는 서비스, 중복 및 누락 여부를 검사합니다."
  );

  const serviceDetailsValid =
    optimization.all_services.every(
      (service) => {
        const original =
          subscriptionMap.get(
            service.subscription_id
          );

        return (
          original !== undefined &&
          original.service_name ===
            service.service_name &&
          original.monthly_price ===
            service.monthly_price
        );
      }
    );

  addCheck(
    "service_details",
    "서비스 상세 정보 일치",
    serviceDetailsValid,
    "원본 데이터와 일치",
    serviceDetailsValid
      ? "일치"
      : "불일치",
    "서비스 이름과 월 구독료가 원본 데이터와 일치하는지 검사합니다."
  );

  const protectionFlagsValid =
    optimization.all_services.every(
      (service) =>
        service.is_protected ===
        protectedSet.has(
          service.subscription_id
        )
    );

  addCheck(
    "protection_flags",
    "필수 유지 설정 일치",
    protectionFlagsValid,
    `필수 유지 ${protectedIds.length}개`,
    `필수 유지 ${
      optimization.all_services.filter(
        (service) => service.is_protected
      ).length
    }개`,
    "사용자가 지정한 필수 유지 조건이 변경되지 않았는지 검사합니다."
  );

  // ----------------------------------------
  // 3-10. 목표 달성 가능 여부 검사
  // ----------------------------------------

  addCheck(
    "feasibility",
    "목표 달성 가능 여부 검증",
    optimization.feasible ===
      !actuallyInfeasible,
    actuallyInfeasible
      ? "달성 불가능"
      : "달성 가능",
    optimization.feasible
      ? "달성 가능"
      : "달성 불가능",
    "필수 유지 서비스의 비용과 목표 예산을 독립적으로 비교합니다."
  );

  // ----------------------------------------
  // 3-11. 결과 계산 변수
  // ----------------------------------------

  let verifiedOptimizedMonthlyCost:
    number | null = null;

  let verifiedMonthlySavings:
    number | null = null;

  let verifiedYearlySavings:
    number | null = null;

  let verifiedSavingsPercentage:
    number | null = null;

  let budgetGap:
    number | null = null;

  // ========================================
  // 4. 목표 달성 불가능 상황 검증
  // ========================================

  if (actuallyInfeasible) {
    const noConfirmedResult =
      optimization.feasible === false &&
      optimization.optimal === false &&
      optimization.optimized_monthly_cost ===
        null &&
      optimization.optimized_yearly_cost ===
        null &&
      optimization.monthly_savings ===
        null &&
      optimization.yearly_savings ===
        null &&
      optimization.savings_percentage ===
        null &&
      optimization.optimized_value_score ===
        null &&
      optimization.keep_services.length === 0 &&
      optimization.cancel_review_services.length === 0 &&
      optimization.keep_service_count === 0 &&
      optimization.cancel_review_count === 0 &&
      optimization.budget_satisfied === false &&
      optimization.protected_services_satisfied ===
        false &&
      optimization.all_services.every(
        (service) =>
          service.recommendation === "undecided"
      );

    addCheck(
      "infeasible_result",
      "달성 불가능 결과의 일관성",
      noConfirmedResult,
      "최적 조합 및 절약액 미확정",
      noConfirmedResult
        ? "미확정"
        : "잘못된 결과 포함",
      "목표 달성이 불가능한 상황에서 임의의 최적 조합이나 절약액이 생성되지 않았는지 검사합니다."
    );

    budgetGap =
      minimumRequiredBudget -
      targetBudget;

    skipCheck(
      "optimized_cost",
      "최적화 후 구독료 검증",
      "실행 가능한 구독 조합이 없습니다."
    );

    skipCheck(
      "savings",
      "절약 금액 검증",
      "확정된 절약 금액이 없습니다."
    );

    skipCheck(
      "budget_satisfied",
      "목표 예산 충족 검사",
      "현재 조건을 동시에 충족할 수 없습니다."
    );

    suggestions.push(
      `필수 유지 서비스를 모두 유지하려면 목표 월 예산을 최소 ${formatMoney(
        minimumRequiredBudget
      )}으로 조정해야 합니다.`
    );

    suggestions.push(
      `현재 목표 예산보다 ${formatMoney(
        budgetGap
      )}이 추가로 필요합니다.`
    );

    suggestions.push(
      "목표 예산을 변경할 수 없다면 사용자 동의를 받은 후 필수 유지 조건을 재검토해야 합니다."
    );
  }

  // ========================================
  // 5. 정상적인 최적화 결과 검증
  // ========================================

  else {
    const keepIds =
      optimization.keep_services.map(
        (service) =>
          service.subscription_id
      );

    const cancelIds =
      optimization.cancel_review_services.map(
        (service) =>
          service.subscription_id
      );

    const combinedIds = [
      ...keepIds,
      ...cancelIds,
    ];

    // --------------------------------------
    // 5-1. 서비스 분류 검증
    // --------------------------------------

    const classificationValid =
      sameIds(activeIds, combinedIds);

    addCheck(
      "classification",
      "서비스 분류 무결성",
      classificationValid,
      `중복 및 누락 없이 ${activeIds.length}개`,
      `유지 ${keepIds.length}개 / 해지 검토 ${cancelIds.length}개`,
      "모든 활성 서비스가 정확히 하나의 추천 목록에 포함되는지 검사합니다."
    );

    const keepSet = new Set(keepIds);
    const cancelSet = new Set(cancelIds);

    const recommendationValid =
      optimization.all_services.every(
        (service) =>
          (
            keepSet.has(
              service.subscription_id
            ) &&
            service.recommendation === "keep"
          ) ||
          (
            cancelSet.has(
              service.subscription_id
            ) &&
            service.recommendation ===
              "cancel_review"
          )
      );

    addCheck(
      "recommendation_consistency",
      "서비스 추천 결과 일치",
      recommendationValid,
      "전체 목록과 추천 목록 일치",
      recommendationValid
        ? "일치"
        : "불일치",
      "서비스별 추천 상태와 유지 및 해지 검토 목록을 비교합니다."
    );

    const allServiceMap = new Map(
      optimization.all_services.map(
        (service) => [
          service.subscription_id,
          service,
        ]
      )
    );

    const listDetailsValid = [
      ...optimization.keep_services,
      ...optimization.cancel_review_services,
    ].every((service) => {
      const original =
        allServiceMap.get(
          service.subscription_id
        );

      return (
        original !== undefined &&
        original.service_name ===
          service.service_name &&
        original.monthly_price ===
          service.monthly_price &&
        original.total_score ===
          service.total_score &&
        original.is_protected ===
          service.is_protected &&
        original.recommendation ===
          service.recommendation
      );
    });

    addCheck(
      "list_details",
      "추천 목록 상세 정보 검증",
      listDetailsValid,
      "전체 분석 정보와 일치",
      listDetailsValid
        ? "일치"
        : "불일치",
      "유지 및 해지 검토 목록의 상세 정보가 전체 분석 결과와 일치하는지 검사합니다."
    );

    // --------------------------------------
    // 5-2. 필수 유지 서비스 보호 검사
    // --------------------------------------

    const protectedServicesSatisfied =
      protectedIds.every(
        (id) => keepSet.has(id)
      );

    addCheck(
      "protected_services",
      "필수 유지 서비스 보호",
      protectedServicesSatisfied &&
        optimization.protected_services_satisfied ===
          true,
      `${protectedIds.length}개 모두 유지`,
      `${
        protectedIds.filter(
          (id) => keepSet.has(id)
        ).length
      }개 유지`,
      "필수 유지 서비스가 해지 검토 대상으로 분류되지 않았는지 검사합니다."
    );

    // --------------------------------------
    // 5-3. 서비스 개수 검증
    // --------------------------------------

    const serviceCountValid =
      optimization.total_service_count ===
        activeSubscriptions.length &&
      optimization.keep_service_count ===
        keepIds.length &&
      optimization.cancel_review_count ===
        cancelIds.length;

    addCheck(
      "service_count",
      "서비스 개수 검증",
      serviceCountValid,
      "실제 목록 개수와 일치",
      serviceCountValid
        ? "일치"
        : "불일치",
      "전체 분석, 유지 추천 및 해지 검토 개수를 검사합니다."
    );

    // --------------------------------------
    // 5-4. 실제 최적화 후 구독료 재계산
    // --------------------------------------

    if (classificationValid) {
      verifiedOptimizedMonthlyCost =
        sumNumbers(
          keepIds.map(
            (id) =>
              subscriptionMap.get(id)!
                .monthly_price
          )
        );

      addCheck(
        "optimized_monthly_cost",
        "최적화 후 월 구독료 검증",
        optimization.optimized_monthly_cost ===
          verifiedOptimizedMonthlyCost,
        formatMoney(
          verifiedOptimizedMonthlyCost
        ),
        formatMoney(
          optimization.optimized_monthly_cost
        ),
        "유지 추천 서비스의 원본 구독료를 다시 합산합니다."
      );

      const verifiedOptimizedYearlyCost =
        verifiedOptimizedMonthlyCost * 12;

      addCheck(
        "optimized_yearly_cost",
        "최적화 후 연간 구독료 검증",
        optimization.optimized_yearly_cost ===
          verifiedOptimizedYearlyCost,
        formatMoney(
          verifiedOptimizedYearlyCost
        ),
        formatMoney(
          optimization.optimized_yearly_cost
        ),
        "최적화 후 월 구독료에 12개월을 곱합니다."
      );

      // ------------------------------------
      // 5-5. 목표 예산 충족 검사
      // ------------------------------------

      const budgetSatisfied =
        verifiedOptimizedMonthlyCost <=
        targetBudget;

      addCheck(
        "budget_satisfied",
        "목표 예산 충족",
        budgetSatisfied &&
          optimization.budget_satisfied ===
            true,
        `${formatMoney(targetBudget)} 이하`,
        formatMoney(
          verifiedOptimizedMonthlyCost
        ),
        "실제 유지 서비스 비용이 사용자 목표 예산을 초과하지 않는지 검사합니다."
      );

      budgetGap = Math.max(
        0,
        verifiedOptimizedMonthlyCost -
          targetBudget
      );

      // ------------------------------------
      // 5-6. 절약 금액 재계산
      // ------------------------------------

      verifiedMonthlySavings =
        currentMonthlyCost -
        verifiedOptimizedMonthlyCost;

      verifiedYearlySavings =
        verifiedMonthlySavings * 12;

      verifiedSavingsPercentage =
        currentMonthlyCost > 0
          ? Number(
              (
                (
                  verifiedMonthlySavings /
                  currentMonthlyCost
                ) * 100
              ).toFixed(2)
            )
          : 0;

      addCheck(
        "monthly_savings",
        "월 예상 절약액 검증",
        optimization.monthly_savings ===
          verifiedMonthlySavings,
        formatMoney(
          verifiedMonthlySavings
        ),
        formatMoney(
          optimization.monthly_savings
        ),
        "기존 월 구독료에서 최적화 후 월 구독료를 차감합니다."
      );

      addCheck(
        "yearly_savings",
        "연간 예상 절약액 검증",
        optimization.yearly_savings ===
          verifiedYearlySavings,
        formatMoney(
          verifiedYearlySavings
        ),
        formatMoney(
          optimization.yearly_savings
        ),
        "월 예상 절약액에 12개월을 곱합니다."
      );

      addCheck(
        "savings_percentage",
        "예상 절약률 검증",
        optimization.savings_percentage ===
          verifiedSavingsPercentage,
        `${verifiedSavingsPercentage}%`,
        `${optimization.savings_percentage ?? "-"}%`,
        "기존 월 구독료 대비 절약 금액의 비율을 다시 계산합니다."
      );
    } else {
      skipCheck(
        "optimized_cost",
        "최적화 후 비용 검증",
        "서비스 분류가 올바르지 않아 비용을 확정할 수 없습니다."
      );

      skipCheck(
        "savings",
        "절약 금액 검증",
        "서비스 분류 오류로 계산을 보류합니다."
      );
    }

    // --------------------------------------
    // 5-7. 가치 점수 유효 범위 검사
    // --------------------------------------

    const scoreRangeValid =
      optimization.all_services.every(
        (service) =>
          Number.isSafeInteger(
            service.total_score
          ) &&
          service.total_score >= 0 &&
          service.total_score <= 100
      );

    addCheck(
      "score_range",
      "서비스 가치 점수 범위",
      scoreRangeValid,
      "0~100점",
      scoreRangeValid
        ? "정상 범위"
        : "범위 오류",
      "모든 서비스의 종합 가치 점수가 정상 범위인지 검사합니다."
    );

    // --------------------------------------
    // 5-8. 가치 점수 합계 검사
    // --------------------------------------

    if (
      scoreRangeValid &&
      classificationValid &&
      sameIds(activeIds, allServiceIds)
    ) {
      const totalValueScore =
        sumNumbers(
          optimization.all_services.map(
            (service) =>
              service.total_score
          )
        );

      const optimizedValueScore =
        sumNumbers(
          optimization.all_services
            .filter((service) =>
              keepSet.has(
                service.subscription_id
              )
            )
            .map(
              (service) =>
                service.total_score
            )
        );

      addCheck(
        "total_value_score",
        "기존 총 가치 점수 검증",
        optimization.total_value_score ===
          totalValueScore,
        `${totalValueScore}점`,
        `${optimization.total_value_score}점`,
        "전체 서비스의 가치 점수를 다시 합산합니다."
      );

      addCheck(
        "optimized_value_score",
        "최적화 후 가치 점수 검증",
        optimization.optimized_value_score ===
          optimizedValueScore,
        `${optimizedValueScore}점`,
        `${optimization.optimized_value_score ?? "-"}점`,
        "유지 추천 서비스의 가치 점수를 다시 합산합니다."
      );
    } else {
      skipCheck(
        "value_score",
        "가치 점수 합계 검증",
        "서비스 분류 또는 점수 데이터에 오류가 있습니다."
      );
    }

    // --------------------------------------
    // 5-9. 설문 미작성 서비스 검사
    // --------------------------------------

    const missingSurveyCount =
      optimization.all_services.filter(
        (service) => !service.has_survey
      ).length;

    addCheck(
      "missing_surveys",
      "설문 미작성 서비스 개수",
      optimization.missing_survey_count ===
        missingSurveyCount,
      `${missingSurveyCount}개`,
      `${optimization.missing_survey_count}개`,
      "설문 미작성 서비스의 개수가 올바른지 검사합니다."
    );

    if (missingSurveyCount > 0) {
      suggestions.push(
        "설문 미작성 서비스에는 임시 가치 점수가 적용되어 있으므로 실제 해지 전 설문을 완료하는 것을 권장합니다."
      );
    }
  }

  // ========================================
  // 6. 검증 결과 집계
  // ========================================

  const passedChecks =
    checks.filter(
      (check) => check.status === "PASS"
    ).length;

  const failedChecks =
    checks.filter(
      (check) => check.status === "FAIL"
    ).length;

  const skippedChecks =
    checks.filter(
      (check) => check.status === "SKIP"
    ).length;

  const totalChecks = checks.length;

  const evaluatedChecks =
    passedChecks + failedChecks;

  const verificationScore =
    evaluatedChecks > 0
      ? Number(
          (
            (
              passedChecks /
              evaluatedChecks
            ) * 100
          ).toFixed(2)
        )
      : 0;

  const failureReasons =
    checks
      .filter(
        (check) =>
          check.status === "FAIL"
      )
      .map(
        (check) =>
          `${check.title}: 기대 결과 ${check.expected}, 실제 결과 ${check.actual}`
      );

  // ========================================
  // 7. 최종 상태 결정
  // ========================================

  let status: VerificationStatus;

  let message: string;

  if (failedChecks > 0) {
    status = "FAIL";

    message =
      "최적화 결과에서 데이터 불일치 또는 제약 조건 위반이 발견되었습니다.";

    suggestions.push(
      "검증 실패 항목을 확인한 후 원본 데이터를 기준으로 최적화 알고리즘을 다시 실행해야 합니다."
    );
  } else if (actuallyInfeasible) {
    status = "INFEASIBLE";

    message =
      "검증 결과는 정상이나 현재 목표 예산과 필수 유지 조건을 동시에 충족할 수 없습니다.";
  } else {
    status = "PASS";

    message =
      "최적화 결과의 계산 정확성과 사용자 제약 조건을 독립적으로 검증했습니다.";
  }

  // ========================================
  // 8. 최종 검증 결과 반환
  // ========================================

  return {
    success: true,

    status,

    goal_achieved:
      status === "PASS",

    is_valid:
      status !== "FAIL",

    message,

    total_checks: totalChecks,
    passed_checks: passedChecks,
    failed_checks: failedChecks,
    skipped_checks: skippedChecks,

    verification_score:
      verificationScore,

    target_budget:
      targetBudget,

    verified_current_monthly_cost:
      currentMonthlyCost,

    verified_optimized_monthly_cost:
      verifiedOptimizedMonthlyCost,

    verified_monthly_savings:
      verifiedMonthlySavings,

    verified_yearly_savings:
      verifiedYearlySavings,

    verified_savings_percentage:
      verifiedSavingsPercentage,

    minimum_required_budget:
      minimumRequiredBudget,

    budget_gap:
      budgetGap,

    checks,

    failure_reasons:
      failureReasons,

    suggestions,

    verified_at:
      new Date().toISOString(),
  };
}