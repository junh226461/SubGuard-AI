import "server-only";

import { createClient } from "@supabase/supabase-js";

import type {
  OptimizationResult,
} from "./subscriptionOptimizer";

import type {
  VerificationResult,
} from "./goalVerifier";

import type {
  StrategyReplanningResult,
} from "./strategyReplanner";

import type {
  GeminiRetryLog,
} from "./geminiRetry";

// ==========================================
// 1. 기본 데이터 타입
// ==========================================

export type AgentMemoryStep = {
  step: number;
  tool: string;
  title: string;
  status: "success" | "error";
  description: string;
  created_at: string;
};

export type AgentMemoryConstraints = {
  target_budget: number | null;
  protected_service_ids: string[];
};

export type AgentMemoryReliability = {
  logical_api_calls: number;
  total_api_attempts: number;
  retry_count: number;
  recovered_api_calls: number;
  failed_api_calls: number;
  recovery_occurred: boolean;
  max_retries_per_call: number;
  total_timeout_ms: number;
  elapsed_ms: number;
  logs: GeminiRetryLog[];
};

export type AgentMemoryStatus =
  | "completed"
  | "failed";

// ==========================================
// 2. 실행 이력 저장 입력 타입
// ==========================================

export type SaveAgentMemoryInput = {
  userId: string;

  goal: string;

  answer: string | null;

  status: AgentMemoryStatus;

  constraints: AgentMemoryConstraints;

  effectiveConstraints:
    AgentMemoryConstraints | null;

  steps: AgentMemoryStep[];

  optimization: OptimizationResult | null;

  verification: VerificationResult | null;

  replanning: StrategyReplanningResult | null;

  reliability: AgentMemoryReliability | null;

  errorMessage?: string | null;

  startedAt: string;

  completedAt: string;
};

// ==========================================
// 3. 저장 결과 타입
// ==========================================

export type SaveAgentMemoryResult = {
  success: boolean;

  session_id: string | null;

  run_id: string | null;

  saved_message_count: number;

  saved_tool_log_count: number;

  saved_at: string | null;

  error: string | null;
};

// ==========================================
// 4. 장기 기억 데이터 타입
// ==========================================

export type AgentMemoryRecord = {
  schema_version: number;

  goal: string;

  answer: string | null;

  status: AgentMemoryStatus;

  constraints: AgentMemoryConstraints;

  effective_constraints:
    AgentMemoryConstraints | null;

  optimization: OptimizationResult | null;

  verification: VerificationResult | null;

  replanning: StrategyReplanningResult | null;

  reliability: AgentMemoryReliability | null;

  steps: AgentMemoryStep[];

  tool_call_count: number;

  successful_tool_count: number;

  failed_tool_count: number;

  verification_status:
    | "PASS"
    | "FAIL"
    | "INFEASIBLE"
    | "NOT_EXECUTED";

  goal_achieved: boolean | null;

  replanning_status: string;

  requires_user_approval: boolean;

  error_message: string | null;

  started_at: string;

  completed_at: string;

  elapsed_ms: number;
};

// ==========================================
// 5. 서버 전용 Supabase 클라이언트
// ==========================================

function createMemoryClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const serverSecretKey =
    process.env.SUPABASE_SERVER_SECRET_KEY;

  if (!supabaseUrl) {
    throw new Error(
      "Supabase URL이 설정되지 않았습니다."
    );
  }

  if (!serverSecretKey) {
    throw new Error(
      "Supabase 서버 전용 키가 설정되지 않았습니다."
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

// ==========================================
// 6. 공통 유틸리티
// ==========================================

const MAX_DATABASE_INTEGER = 2147483647;

const MEMORY_SCHEMA_VERSION = 1;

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

function isValidDate(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    Number.isFinite(
      new Date(value).getTime()
    )
  );
}

function isValidInteger(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_DATABASE_INTEGER
  );
}

function isValidBigInteger(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function toDatabaseInteger(
  value: number | null | undefined
): number | null {
  if (!isValidInteger(value)) {
    return null;
  }

  return value;
}

function toDatabaseBigInteger(
  value: number | null | undefined
): number | null {
  if (!isValidBigInteger(value)) {
    return null;
  }

  return value;
}

function createSessionTitle(
  goal: string
): string {
  const normalizedGoal =
    goal.replace(/\s+/g, " ").trim();

  if (normalizedGoal.length <= 50) {
    return normalizedGoal;
  }

  return `${normalizedGoal.slice(0, 50)}...`;
}

// ==========================================
// 7. 제약 조건 검증
// ==========================================

function validateConstraints(
  constraints: AgentMemoryConstraints
): void {
  if (
    constraints.target_budget !== null &&
    !isValidInteger(
      constraints.target_budget
    )
  ) {
    throw new Error(
      "저장할 목표 예산이 올바르지 않습니다."
    );
  }

  if (
    !Array.isArray(
      constraints.protected_service_ids
    ) ||
    constraints.protected_service_ids.length >
      200
  ) {
    throw new Error(
      "필수 유지 서비스 목록이 올바르지 않습니다."
    );
  }

  for (
    const serviceId of
    constraints.protected_service_ids
  ) {
    if (
      typeof serviceId !== "string" ||
      serviceId.trim().length === 0 ||
      serviceId.length > 128
    ) {
      throw new Error(
        "필수 유지 서비스 ID가 올바르지 않습니다."
      );
    }
  }
}

// ==========================================
// 8. 저장 입력 데이터 검증
// ==========================================

function validateMemoryInput(
  input: SaveAgentMemoryInput
): void {
  if (!isValidUuid(input.userId)) {
    throw new Error(
      "사용자 ID가 올바르지 않습니다."
    );
  }

  if (
    typeof input.goal !== "string" ||
    input.goal.trim().length === 0 ||
    input.goal.length > 1000
  ) {
    throw new Error(
      "저장할 사용자 목표가 올바르지 않습니다."
    );
  }

  if (
    input.status !== "completed" &&
    input.status !== "failed"
  ) {
    throw new Error(
      "Agent 실행 상태가 올바르지 않습니다."
    );
  }

  if (
    input.status === "completed" &&
    (
      typeof input.answer !== "string" ||
      input.answer.trim().length === 0
    )
  ) {
    throw new Error(
      "완료된 Agent 실행에는 최종 답변이 필요합니다."
    );
  }

  validateConstraints(
    input.constraints
  );

  if (
    input.effectiveConstraints !== null
  ) {
    validateConstraints(
      input.effectiveConstraints
    );
  }

  if (
    !isValidDate(input.startedAt) ||
    !isValidDate(input.completedAt)
  ) {
    throw new Error(
      "Agent 실행 시간이 올바르지 않습니다."
    );
  }

  if (
    new Date(input.completedAt).getTime() <
    new Date(input.startedAt).getTime()
  ) {
    throw new Error(
      "완료 시간이 시작 시간보다 빠릅니다."
    );
  }

  if (!Array.isArray(input.steps)) {
    throw new Error(
      "Agent 실행 기록이 올바르지 않습니다."
    );
  }

  const stepNumbers = new Set<number>();

  for (const step of input.steps) {
    if (
      !isValidInteger(step.step) ||
      step.step === 0
    ) {
      throw new Error(
        "도구 실행 순서가 올바르지 않습니다."
      );
    }

    if (stepNumbers.has(step.step)) {
      throw new Error(
        "중복된 도구 실행 순서가 존재합니다."
      );
    }

    stepNumbers.add(step.step);

    if (
      typeof step.tool !== "string" ||
      step.tool.trim().length === 0
    ) {
      throw new Error(
        "도구 이름이 올바르지 않습니다."
      );
    }

    if (
      step.status !== "success" &&
      step.status !== "error"
    ) {
      throw new Error(
        "도구 실행 상태가 올바르지 않습니다."
      );
    }

    if (!isValidDate(step.created_at)) {
      throw new Error(
        "도구 실행 시간이 올바르지 않습니다."
      );
    }
  }
}

// ==========================================
// 9. 검증된 최적화 금액 추출
// ==========================================

function getVerifiedFinancialData(
  input: SaveAgentMemoryInput
) {
  const verification =
    input.verification;

  const hasValidVerification =
    verification !== null &&
    verification.success &&
    verification.is_valid &&
    (
      verification.status === "PASS" ||
      verification.status === "INFEASIBLE"
    );

  const hasAchievedGoal =
    hasValidVerification &&
    verification?.status === "PASS" &&
    verification.goal_achieved;

  return {
    current_monthly_cost:
      hasValidVerification
        ? toDatabaseInteger(
            verification
              ?.verified_current_monthly_cost
          )
        : null,

    optimized_monthly_cost:
      hasAchievedGoal
        ? toDatabaseInteger(
            verification
              ?.verified_optimized_monthly_cost
          )
        : null,

    monthly_savings:
      hasAchievedGoal
        ? toDatabaseInteger(
            verification
              ?.verified_monthly_savings
          )
        : null,

    yearly_savings:
      hasAchievedGoal
        ? toDatabaseBigInteger(
            verification
              ?.verified_yearly_savings
          )
        : null,

    goal_achieved:
      hasValidVerification
        ? verification?.goal_achieved ?? null
        : null,
  };
}

// ==========================================
// 10. 장기 기억 JSON 데이터 생성
// ==========================================

function buildMemoryRecord(
  input: SaveAgentMemoryInput
): AgentMemoryRecord {
  const successfulSteps =
    input.steps.filter(
      (step) => step.status === "success"
    );

  const failedSteps =
    input.steps.filter(
      (step) => step.status === "error"
    );

  const elapsedMs =
    new Date(
      input.completedAt
    ).getTime() -
    new Date(
      input.startedAt
    ).getTime();

  return {
    schema_version:
      MEMORY_SCHEMA_VERSION,

    goal:
      input.goal.trim(),

    answer:
      input.answer,

    status:
      input.status,

    constraints:
      input.constraints,

    effective_constraints:
      input.effectiveConstraints,

    optimization:
      input.optimization,

    verification:
      input.verification,

    replanning:
      input.replanning,

    reliability:
      input.reliability,

    steps:
      input.steps,

    tool_call_count:
      input.steps.length,

    successful_tool_count:
      successfulSteps.length,

    failed_tool_count:
      failedSteps.length,

    verification_status:
      input.verification?.status ??
      "NOT_EXECUTED",

    goal_achieved:
      getVerifiedFinancialData(input)
        .goal_achieved,

    replanning_status:
      input.replanning?.status ??
      "NOT_EXECUTED",

    requires_user_approval:
      input.replanning
        ?.requires_user_approval ??
      false,

    error_message:
      input.errorMessage ?? null,

    started_at:
      input.startedAt,

    completed_at:
      input.completedAt,

    elapsed_ms:
      Math.max(0, elapsedMs),
  };
}

// ==========================================
// 11. Agent 실행 이력 저장
// ==========================================

export async function saveAgentMemory(
  input: SaveAgentMemoryInput
): Promise<SaveAgentMemoryResult> {
  let sessionId: string | null = null;

  let runId: string | null = null;

  let savedMessageCount = 0;

  let savedToolLogCount = 0;

  let client:
    ReturnType<typeof createMemoryClient>
    | null = null;

  try {
    console.log(
      "[Agent Memory] 실행 이력 저장 시작"
    );

    // --------------------------------------
    // 11-1. 입력 데이터 검증
    // --------------------------------------

    validateMemoryInput(input);

    client = createMemoryClient();

    const memoryRecord =
      buildMemoryRecord(input);

    const financialData =
      getVerifiedFinancialData(input);

    // --------------------------------------
    // 11-2. Agent 세션 생성
    // --------------------------------------

    const { data: session, error: sessionError } =
      await client
        .from("agent_sessions")
        .insert({
          user_id:
            input.userId,

          title:
            createSessionTitle(input.goal),

          goal:
            input.goal.trim(),

          target_budget:
            input.constraints.target_budget,

          protected_services:
            Array.from(
              new Set(
                input.constraints
                  .protected_service_ids
              )
            ),

          created_at:
            input.startedAt,

          updated_at:
            input.completedAt,
        })
        .select("id")
        .single();

    if (sessionError || !session?.id) {
      console.error(
        "[Agent Memory] 세션 저장 오류:",
        sessionError?.code
      );

      throw new Error(
        "Agent 세션을 저장하지 못했습니다."
      );
    }

    sessionId = session.id;

    console.log(
      "[Agent Memory] 세션 저장 성공"
    );

    // --------------------------------------
    // 11-3. Agent 실행 결과 저장
    // --------------------------------------

    const { data: run, error: runError } =
      await client
        .from("agent_runs")
        .insert({
          session_id:
            sessionId,

          user_id:
            input.userId,

          goal:
            input.goal.trim(),

          status:
            input.status,

          target_budget:
            input.effectiveConstraints
              ?.target_budget ??
            input.constraints.target_budget,

          current_monthly_cost:
            financialData.current_monthly_cost,

          optimized_monthly_cost:
            financialData.optimized_monthly_cost,

          monthly_savings:
            financialData.monthly_savings,

          yearly_savings:
            financialData.yearly_savings,

          goal_achieved:
            financialData.goal_achieved,

          result:
            memoryRecord,

          error_message:
            input.errorMessage ?? null,

          created_at:
            input.startedAt,

          completed_at:
            input.completedAt,
        })
        .select("id")
        .single();

    if (runError || !run?.id) {
      console.error(
        "[Agent Memory] 실행 결과 저장 오류:",
        runError?.code
      );

      throw new Error(
        "Agent 실행 결과를 저장하지 못했습니다."
      );
    }

    runId = run.id;

    console.log(
      "[Agent Memory] 실행 결과 저장 성공"
    );

    // --------------------------------------
    // 11-4. 사용자 및 AI 메시지 저장
    // --------------------------------------

    const messages: {
      session_id: string | null;
      user_id: string;
      role: "user" | "assistant";
      content: string;
      created_at: string;
    }[] = [
      {
        session_id:
          sessionId,

        user_id:
          input.userId,

        role:
          "user",

        content:
          input.goal.trim(),

        created_at:
          input.startedAt,
      },
    ];

    if (
      typeof input.answer === "string" &&
      input.answer.trim().length > 0
    ) {
      messages.push({
        session_id:
          sessionId,

        user_id:
          input.userId,

        role:
          "assistant",

        content:
          input.answer,

        created_at:
          input.completedAt,
      });
    }

    const { error: messageError } =
      await client
        .from("agent_messages")
        .insert(messages);

    if (messageError) {
      console.error(
        "[Agent Memory] 메시지 저장 오류:",
        messageError.code
      );

      throw new Error(
        "Agent 메시지를 저장하지 못했습니다."
      );
    }

    savedMessageCount =
      messages.length;

    console.log(
      "[Agent Memory] 메시지 저장 성공:",
      savedMessageCount
    );

    // --------------------------------------
    // 11-5. 도구 실행 기록 저장
    // --------------------------------------

    if (input.steps.length > 0) {
      const toolLogs =
        input.steps.map((step) => ({
          run_id:
            runId,

          user_id:
            input.userId,

          step_number:
            step.step,

          tool_name:
            step.tool,

          tool_input: {},

          tool_output: {
            title:
              step.title,

            description:
              step.description,
          },

          status:
            step.status === "success"
              ? "completed"
             : "failed",

          execution_time_ms:
            null,

          error_message:
            step.status === "error"
              ? step.description
              : null,

          created_at:
            step.created_at,
        }));

      const { error: toolLogError } =
        await client
          .from("agent_tool_logs")
          .insert(toolLogs);

      if (toolLogError) {
        console.error(
          "[Agent Memory] 도구 기록 저장 오류:",
          toolLogError.code
        );

        throw new Error(
          "Agent 도구 실행 기록을 저장하지 못했습니다."
        );
      }

      savedToolLogCount =
        toolLogs.length;
    }

    console.log(
      "[Agent Memory] 도구 기록 저장 성공:",
      savedToolLogCount
    );

    // --------------------------------------
    // 11-6. 저장 완료
    // --------------------------------------

    const savedAt =
      new Date().toISOString();

    console.log(
      "======================================"
    );

    console.log(
      "[Agent Memory] 실행 이력 저장 완료"
    );

    console.log(
      "[Agent Memory] 세션 ID:",
      sessionId
    );

    console.log(
      "[Agent Memory] 실행 ID:",
      runId
    );

    console.log(
      "[Agent Memory] 저장 메시지:",
      savedMessageCount
    );

    console.log(
      "[Agent Memory] 저장 도구 기록:",
      savedToolLogCount
    );

    console.log(
      "[Agent Memory] 기억 데이터 버전:",
      MEMORY_SCHEMA_VERSION
    );

    console.log(
      "======================================"
    );

    return {
      success: true,

      session_id:
        sessionId,

      run_id:
        runId,

      saved_message_count:
        savedMessageCount,

      saved_tool_log_count:
        savedToolLogCount,

      saved_at:
        savedAt,

      error:
        null,
    };

  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "실행 이력 저장 중 오류가 발생했습니다.";

    console.error(
      "[Agent Memory] 저장 실패:",
      message
    );

    // --------------------------------------
    // 11-7. 불완전한 저장 결과 정리
    // --------------------------------------

    if (client !== null) {
      try {
        if (runId !== null) {
          const { error: logDeleteError } =
            await client
              .from("agent_tool_logs")
              .delete()
              .eq("run_id", runId)
              .eq("user_id", input.userId);

          if (logDeleteError) {
            throw new Error(
              "도구 기록 정리 실패"
            );
          }

          const { error: runDeleteError } =
            await client
              .from("agent_runs")
              .delete()
              .eq("id", runId)
              .eq("user_id", input.userId);

          if (runDeleteError) {
            throw new Error(
              "실행 결과 정리 실패"
            );
          }

          runId = null;
          savedToolLogCount = 0;
        }

        if (sessionId !== null) {
          const { error: messageDeleteError } =
            await client
              .from("agent_messages")
              .delete()
              .eq("session_id", sessionId)
              .eq("user_id", input.userId);

          if (messageDeleteError) {
            throw new Error(
              "메시지 정리 실패"
            );
          }

          savedMessageCount = 0;

          const { error: sessionDeleteError } =
            await client
              .from("agent_sessions")
              .delete()
              .eq("id", sessionId)
              .eq("user_id", input.userId);

          if (sessionDeleteError) {
            throw new Error(
              "세션 정리 실패"
            );
          }

          sessionId = null;
        }

        console.log(
          "[Agent Memory] 불완전한 저장 결과 정리 완료"
        );

      } catch (cleanupError) {
        console.error(
          "[Agent Memory] 저장 결과 정리 실패:",
          cleanupError instanceof Error
            ? cleanupError.message
            : "알 수 없는 오류"
        );
      }
    }

    return {
      success: false,

      session_id:
        sessionId,

      run_id:
        runId,

      saved_message_count:
        savedMessageCount,

      saved_tool_log_count:
        savedToolLogCount,

      saved_at:
        null,

      error:
        message,
    };
  }
}