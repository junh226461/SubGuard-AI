// ==========================================
// SubGuard AI 2.0
// 구독 조합 최적화 알고리즘
// Knapsack Problem 기반 최적화
// ==========================================

// ==========================================
// 1. 타입 정의
// ==========================================

export type OptimizerSubscription = {
  id: string;
  service_name: string;
  monthly_price: number;
  is_active: boolean;
};

export type OptimizerSurvey = {
  subscription_id: string;
  usage_count: number;
  usage_level: string;
  answer: string;
  created_at: string;
};

export type OptimizationInput = {
  subscriptions: OptimizerSubscription[];
  surveys: OptimizerSurvey[];
  targetBudget: number;
  protectedServiceIds?: string[];
};

export type ServiceScore = {
  subscription_id: string;
  service_name: string;
  monthly_price: number;

  usage_count: number | null;
  usage_level: string | null;
  answer: string | null;

  usage_score: number | null;
  necessity_score: number | null;
  future_score: number | null;

  total_score: number;
  value_per_1000won: number | null;

  has_survey: boolean;
  is_protected: boolean;

  recommendation:
    | "keep"
    | "cancel_review"
    | "undecided";

  reason: string;
};

export type OptimizationResult = {
  success: boolean;
  feasible: boolean;
  optimal: boolean;

  algorithm: string;
  message: string;

  target_budget: number;

  current_monthly_cost: number;
  current_yearly_cost: number;

  optimized_monthly_cost: number | null;
  optimized_yearly_cost: number | null;

  monthly_savings: number | null;
  yearly_savings: number | null;
  savings_percentage: number | null;

  protected_monthly_cost: number;

  total_service_count: number;
  keep_service_count: number;
  cancel_review_count: number;
  missing_survey_count: number;

  total_value_score: number;
  optimized_value_score: number | null;

  budget_satisfied: boolean;
  protected_services_satisfied: boolean;

  evaluated_states: number;

  keep_services: ServiceScore[];
  cancel_review_services: ServiceScore[];
  all_services: ServiceScore[];

  warnings: string[];
};

type OptimizationState = {
  cost: number;
  score: number;
  selectedIds: string[];
};

// ==========================================
// 2. 알고리즘 기본 설정
// ==========================================

const MAX_USAGE_SCORE = 40;
const MAX_NECESSITY_SCORE = 35;
const MAX_FUTURE_SCORE = 25;

// 설문 미작성 서비스의 임시 가치 점수
const DEFAULT_UNKNOWN_SCORE = 50;

// 서버 메모리 및 실행 시간 보호
const MAX_STATES = 20000;
const MAX_SERVICES = 200;

// ==========================================
// 3. 최근 30일 이용 횟수 점수
// 최대 40점
// ==========================================

export function calculateUsageScore(
  usageCount: number
): number {
  if (
    !Number.isSafeInteger(usageCount) ||
    usageCount < 0
  ) {
    throw new Error(
      "올바르지 않은 서비스 이용 횟수입니다."
    );
  }

  if (usageCount >= 30) return MAX_USAGE_SCORE;
  if (usageCount >= 20) return 30;
  if (usageCount >= 10) return 20;
  if (usageCount >= 5) return 10;
  if (usageCount >= 1) return 5;

  return 0;
}

// ==========================================
// 4. 서비스 필요성 점수
// 최대 35점
// ==========================================

export function calculateNecessityScore(
  usageLevel: string
): number {
  switch (usageLevel.trim()) {
    case "매우 필요":
      return MAX_NECESSITY_SCORE;

    case "필요":
      return 28;

    case "보통":
      return 18;

    case "별로 필요하지 않음":
      return 7;

    case "전혀 필요하지 않음":
      return 0;

    default:
      throw new Error(
        "알 수 없는 서비스 필요성 응답입니다."
      );
  }
}

// ==========================================
// 5. 향후 이용 계획 점수
// 최대 25점
// ==========================================

export function calculateFutureScore(
  answer: string
): number {
  switch (answer.trim()) {
    case "계속 이용":
      return MAX_FUTURE_SCORE;

    case "잘 모르겠음":
      return 12;

    case "해지 고려":
      return 0;

    default:
      throw new Error(
        "알 수 없는 향후 이용 계획입니다."
      );
  }
}

// ==========================================
// 6. 구독별 최신 설문 조회
// ==========================================

export function getLatestSurveyMap(
  surveys: OptimizerSurvey[]
): Map<string, OptimizerSurvey> {
  const latestMap =
    new Map<string, OptimizerSurvey>();

  for (const survey of surveys) {
    const currentTime =
      new Date(survey.created_at).getTime();

    if (!Number.isFinite(currentTime)) {
      throw new Error(
        "설문 작성 날짜가 올바르지 않습니다."
      );
    }

    const existing = latestMap.get(
      survey.subscription_id
    );

    if (!existing) {
      latestMap.set(
        survey.subscription_id,
        survey
      );

      continue;
    }

    const existingTime =
      new Date(existing.created_at).getTime();

    if (currentTime > existingTime) {
      latestMap.set(
        survey.subscription_id,
        survey
      );
    }
  }

  return latestMap;
}

// ==========================================
// 7. 서비스별 종합 가치 점수 계산
// ==========================================

export function calculateServiceScore(
  subscription: OptimizerSubscription,
  survey: OptimizerSurvey | undefined,
  isProtected: boolean
): ServiceScore {
  const monthlyPrice =
    subscription.monthly_price;

  if (
    !Number.isSafeInteger(monthlyPrice) ||
    monthlyPrice < 0
  ) {
    throw new Error(
      `${subscription.service_name}의 구독료가 올바르지 않습니다.`
    );
  }

  let usageScore: number | null = null;
  let necessityScore: number | null = null;
  let futureScore: number | null = null;

  let totalScore = DEFAULT_UNKNOWN_SCORE;

  if (survey) {
    usageScore = calculateUsageScore(
      survey.usage_count
    );

    necessityScore = calculateNecessityScore(
      survey.usage_level
    );

    futureScore = calculateFutureScore(
      survey.answer
    );

    totalScore =
      usageScore +
      necessityScore +
      futureScore;
  }

  // 1,000원당 서비스 가치 점수
  const valuePer1000won =
    monthlyPrice > 0
      ? Number(
          (
            totalScore /
            (monthlyPrice / 1000)
          ).toFixed(2)
        )
      : null;

  let reason = "";

  if (isProtected) {
    reason =
      "사용자가 필수 유지 서비스로 지정했습니다.";
  } else if (!survey) {
    reason =
      "사용량 설문이 없어 임시 가치 점수 50점을 적용했습니다.";
  } else if (totalScore >= 80) {
    reason =
      "이용 빈도와 필요성이 종합적으로 높습니다.";
  } else if (totalScore >= 60) {
    reason =
      "종합 가치 점수가 비교적 높습니다.";
  } else if (totalScore >= 40) {
    reason =
      "종합 가치 점수가 중간 수준입니다.";
  } else if (totalScore >= 20) {
    reason =
      "종합 가치 점수가 비교적 낮습니다.";
  } else {
    reason =
      "종합 가치 점수가 낮아 해지 여부를 검토할 수 있습니다.";
  }

  return {
    subscription_id: subscription.id,
    service_name: subscription.service_name,
    monthly_price: monthlyPrice,

    usage_count: survey?.usage_count ?? null,
    usage_level: survey?.usage_level ?? null,
    answer: survey?.answer ?? null,

    usage_score: usageScore,
    necessity_score: necessityScore,
    future_score: futureScore,

    total_score: totalScore,
    value_per_1000won: valuePer1000won,

    has_survey: Boolean(survey),
    is_protected: isProtected,

    recommendation: "undecided",
    reason,
  };
}

// ==========================================
// 8. 불필요한 탐색 상태 제거
// Pareto Dominance Pruning
// ==========================================

function pruneDominatedStates(
  states: Map<number, OptimizationState>
): Map<number, OptimizationState> {
  const sortedStates = Array.from(
    states.values()
  ).sort((a, b) => {
    if (a.cost !== b.cost) {
      return a.cost - b.cost;
    }

    return b.score - a.score;
  });

  const result =
    new Map<number, OptimizationState>();

  let bestScore = -1;

  for (const state of sortedStates) {
    // 더 저렴하면서 가치 점수가 같거나 높은
    // 조합이 존재하면 현재 조합을 제거합니다.

    if (state.score > bestScore) {
      result.set(state.cost, state);
      bestScore = state.score;
    }
  }

  return result;
}

// ==========================================
// 9. 배낭 문제 기반 구독 조합 탐색
// Sparse Dynamic Programming
// ==========================================

function findOptimalCombination(
  services: ServiceScore[],
  availableBudget: number
): {
  bestState: OptimizationState;
  evaluatedStates: number;
} {
  let states =
    new Map<number, OptimizationState>();

  states.set(0, {
    cost: 0,
    score: 0,
    selectedIds: [],
  });

  let evaluatedStates = 0;

  for (const service of services) {
    const nextStates =
      new Map<number, OptimizationState>(
        states
      );

    for (const state of states.values()) {
      evaluatedStates += 1;

      const newCost =
        state.cost + service.monthly_price;

      // 목표 예산을 초과하는 조합 제외
      if (newCost > availableBudget) {
        continue;
      }

      const newScore =
        state.score + service.total_score;

      const existing =
        nextStates.get(newCost);

      // 같은 비용이라면 가치 점수가
      // 더 높은 조합을 선택합니다.

      if (
        !existing ||
        newScore > existing.score
      ) {
        nextStates.set(newCost, {
          cost: newCost,
          score: newScore,
          selectedIds: [
            ...state.selectedIds,
            service.subscription_id,
          ],
        });
      }
    }

    // 가치가 낮은 중복 조합 제거
    states = pruneDominatedStates(
      nextStates
    );

    // 서버 과부하 방지
    // 탐색 한도를 넘으면 임의의 조합을
    // 최적 결과로 반환하지 않습니다.

    if (states.size > MAX_STATES) {
      throw new Error(
        "최적화 탐색 한도를 초과했습니다. 분석 대상 구독 수를 줄여주세요."
      );
    }
  }

  let bestState: OptimizationState = {
    cost: 0,
    score: 0,
    selectedIds: [],
  };

  for (const state of states.values()) {
    const higherScore =
      state.score > bestState.score;

    const sameScoreLowerCost =
      state.score === bestState.score &&
      state.cost < bestState.cost;

    if (
      higherScore ||
      sameScoreLowerCost
    ) {
      bestState = state;
    }
  }

  return {
    bestState,
    evaluatedStates,
  };
}

// ==========================================
// 10. 구독 조합 최적화 메인 함수
// ==========================================

export function optimizeSubscriptions(
  input: OptimizationInput
): OptimizationResult {
  const {
    subscriptions,
    surveys,
    targetBudget,
    protectedServiceIds = [],
  } = input;

  // ----------------------------------------
  // 10-1. 목표 예산 검증
  // ----------------------------------------

  if (
    !Number.isSafeInteger(targetBudget) ||
    targetBudget < 0
  ) {
    throw new Error(
      "목표 예산은 0 이상의 정수여야 합니다."
    );
  }

  // ----------------------------------------
  // 10-2. 활성 구독만 분석
  // ----------------------------------------

  const activeSubscriptions =
    subscriptions.filter(
      (subscription) =>
        subscription.is_active
    );

  if (
    activeSubscriptions.length >
    MAX_SERVICES
  ) {
    throw new Error(
      `최대 ${MAX_SERVICES}개의 활성 구독을 분석할 수 있습니다.`
    );
  }

  const activeIds = new Set(
    activeSubscriptions.map(
      (subscription) => subscription.id
    )
  );

  if (
    activeIds.size !==
    activeSubscriptions.length
  ) {
    throw new Error(
      "중복된 구독 서비스 ID가 존재합니다."
    );
  }

  const protectedIds = new Set(
    protectedServiceIds
  );

  // 존재하지 않거나 이미 해지된 서비스가
  // 필수 유지 대상으로 전달되는 경우 차단

  for (const id of protectedIds) {
    if (!activeIds.has(id)) {
      throw new Error(
        "필수 유지 서비스 중 유효하지 않은 구독이 존재합니다."
      );
    }
  }

  // ----------------------------------------
  // 10-3. 최신 설문 및 가치 점수 계산
  // ----------------------------------------

  const latestSurveyMap =
    getLatestSurveyMap(surveys);

  const serviceScores =
    activeSubscriptions.map(
      (subscription) =>
        calculateServiceScore(
          subscription,
          latestSurveyMap.get(
            subscription.id
          ),
          protectedIds.has(
            subscription.id
          )
        )
    );

  // ----------------------------------------
  // 10-4. 현재 구독 지출 계산
  // ----------------------------------------

  const currentMonthlyCost =
    serviceScores.reduce(
      (sum, service) =>
        sum + service.monthly_price,
      0
    );

  const currentYearlyCost =
    currentMonthlyCost * 12;

  if (
    !Number.isSafeInteger(
      currentYearlyCost
    )
  ) {
    throw new Error(
      "구독 지출 금액이 계산 가능 범위를 초과했습니다."
    );
  }

  const totalValueScore =
    serviceScores.reduce(
      (sum, service) =>
        sum + service.total_score,
      0
    );

  // ----------------------------------------
  // 10-5. 필수 유지 서비스 분리
  // ----------------------------------------

  const protectedServices =
    serviceScores.filter(
      (service) => service.is_protected
    );

  const optionalServices =
    serviceScores.filter(
      (service) => !service.is_protected
    );

  const protectedMonthlyCost =
    protectedServices.reduce(
      (sum, service) =>
        sum + service.monthly_price,
      0
    );

  const missingSurveyCount =
    serviceScores.filter(
      (service) => !service.has_survey
    ).length;

  const warnings: string[] = [];

  if (missingSurveyCount > 0) {
    warnings.push(
      `설문 미작성 서비스 ${missingSurveyCount}개에 임시 가치 점수 50점을 적용했습니다. 설문 완료 후 다시 분석하는 것을 권장합니다.`
    );
  }

  // ----------------------------------------
  // 10-6. 목표 달성 불가능 여부 확인
  // ----------------------------------------

  if (
    protectedMonthlyCost > targetBudget
  ) {
    return {
      success: true,
      feasible: false,
      optimal: false,

      algorithm:
        "0/1 Knapsack - Sparse Dynamic Programming",

      message:
        "필수 유지 서비스의 비용이 목표 예산을 초과하여 현재 조건으로는 목표를 달성할 수 없습니다.",

      target_budget: targetBudget,

      current_monthly_cost:
        currentMonthlyCost,

      current_yearly_cost:
        currentYearlyCost,

      optimized_monthly_cost: null,
      optimized_yearly_cost: null,

      monthly_savings: null,
      yearly_savings: null,
      savings_percentage: null,

      protected_monthly_cost:
        protectedMonthlyCost,

      total_service_count:
        serviceScores.length,

      keep_service_count: 0,
      cancel_review_count: 0,

      missing_survey_count:
        missingSurveyCount,

      total_value_score:
        totalValueScore,

      optimized_value_score: null,

      budget_satisfied: false,
      protected_services_satisfied: false,

      evaluated_states: 0,

      keep_services: [],
      cancel_review_services: [],
      all_services: serviceScores,

      warnings: [
        ...warnings,
        `필수 유지 서비스를 모두 유지하려면 최소 ${protectedMonthlyCost.toLocaleString(
          "ko-KR"
        )}원의 월 예산이 필요합니다.`,
      ],
    };
  }

  // ----------------------------------------
  // 10-7. 실제 최적화 가능 예산 계산
  // ----------------------------------------

  const availableBudget =
    targetBudget - protectedMonthlyCost;

  // ----------------------------------------
  // 10-8. 최적 구독 조합 탐색
  // ----------------------------------------

  const {
    bestState,
    evaluatedStates,
  } = findOptimalCombination(
    optionalServices,
    availableBudget
  );

  // 필수 유지 서비스와 최적 조합 결합

  const selectedIds = new Set([
    ...protectedServices.map(
      (service) =>
        service.subscription_id
    ),

    ...bestState.selectedIds,
  ]);

  // 무료 서비스는 추가 지출이 없으므로
  // 기본적으로 유지 대상에 포함합니다.

  for (const service of serviceScores) {
    if (service.monthly_price === 0) {
      selectedIds.add(
        service.subscription_id
      );
    }
  }

  // ----------------------------------------
  // 10-9. 유지 및 해지 검토 대상 분류
  // ----------------------------------------

  const finalServices: ServiceScore[] =
    serviceScores.map((service) => {
      const shouldKeep =
        selectedIds.has(
          service.subscription_id
        );

      let reason = service.reason;

      if (service.is_protected) {
        reason +=
          " 최적화 과정에서도 반드시 유지됩니다.";
      } else if (
        service.monthly_price === 0
      ) {
        reason +=
          " 월 구독료가 0원이므로 유지합니다.";
      } else if (shouldKeep) {
        reason +=
          " 목표 예산 내 최적 가치 조합에 포함되었습니다.";
      } else {
        reason +=
          " 목표 예산과 전체 서비스 가치 점수를 고려하여 해지 검토 대상으로 분류되었습니다.";
      }

      if (!service.has_survey) {
        reason +=
          " 실제 해지 여부는 설문 완료 후 판단하는 것을 권장합니다.";
      }

      return {
        ...service,

        recommendation: shouldKeep
          ? "keep"
          : "cancel_review",

        reason,
      };
    });

  const keepServices =
    finalServices
      .filter(
        (service) =>
          service.recommendation === "keep"
      )
      .sort(
        (a, b) =>
          b.total_score - a.total_score
      );

  const cancelReviewServices =
    finalServices
      .filter(
        (service) =>
          service.recommendation ===
          "cancel_review"
      )
      .sort(
        (a, b) =>
          a.total_score - b.total_score
      );

  // ----------------------------------------
  // 10-10. 최적화 후 구독료 계산
  // ----------------------------------------

  const optimizedMonthlyCost =
    keepServices.reduce(
      (sum, service) =>
        sum + service.monthly_price,
      0
    );

  const optimizedYearlyCost =
    optimizedMonthlyCost * 12;

  const monthlySavings =
    currentMonthlyCost -
    optimizedMonthlyCost;

  const yearlySavings =
    monthlySavings * 12;

  const savingsPercentage =
    currentMonthlyCost > 0
      ? Number(
          (
            (monthlySavings /
              currentMonthlyCost) *
            100
          ).toFixed(2)
        )
      : 0;

  const optimizedValueScore =
    keepServices.reduce(
      (sum, service) =>
        sum + service.total_score,
      0
    );

  // ----------------------------------------
  // 10-11. 기본 결과 검증
  // ----------------------------------------

  const budgetSatisfied =
    optimizedMonthlyCost <=
    targetBudget;

  const protectedServicesSatisfied =
    Array.from(protectedIds).every(
      (id) => selectedIds.has(id)
    );

  if (
    !budgetSatisfied ||
    !protectedServicesSatisfied
  ) {
    throw new Error(
      "최적화 결과가 사용자 제약 조건을 충족하지 못했습니다."
    );
  }

  // ----------------------------------------
  // 10-12. 최종 결과 반환
  // ----------------------------------------

  return {
    success: true,
    feasible: true,
    optimal: true,

    algorithm:
      "0/1 Knapsack - Sparse Dynamic Programming",

    message:
      "목표 예산과 필수 유지 조건을 충족하는 최적 구독 조합을 계산했습니다.",

    target_budget: targetBudget,

    current_monthly_cost:
      currentMonthlyCost,

    current_yearly_cost:
      currentYearlyCost,

    optimized_monthly_cost:
      optimizedMonthlyCost,

    optimized_yearly_cost:
      optimizedYearlyCost,

    monthly_savings: monthlySavings,
    yearly_savings: yearlySavings,

    savings_percentage:
      savingsPercentage,

    protected_monthly_cost:
      protectedMonthlyCost,

    total_service_count:
      finalServices.length,

    keep_service_count:
      keepServices.length,

    cancel_review_count:
      cancelReviewServices.length,

    missing_survey_count:
      missingSurveyCount,

    total_value_score:
      totalValueScore,

    optimized_value_score:
      optimizedValueScore,

    budget_satisfied:
      budgetSatisfied,

    protected_services_satisfied:
      protectedServicesSatisfied,

    evaluated_states:
      evaluatedStates,

    keep_services:
      keepServices,

    cancel_review_services:
      cancelReviewServices,

    all_services:
      finalServices,

    warnings,
  };
}