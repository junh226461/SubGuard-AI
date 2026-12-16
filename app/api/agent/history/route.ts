import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// ==========================================
// 1. 기본 설정
// ==========================================

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const MAX_PAGE = 10000;

// ==========================================
// 2. 공통 오류 응답
// ==========================================

function errorResponse(
  message: string,
  status: number
) {
  return NextResponse.json(
    {
      success: false,
      error: message,
    },
    {
      status,
      headers: {
        "Cache-Control": "private, no-store",
      },
    }
  );
}

// ==========================================
// 3. UUID 검증
// ==========================================

function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

// ==========================================
// 4. 페이지네이션 입력값 검증
// ==========================================

function parsePositiveInteger(
  value: string | null,
  defaultValue: number,
  maxValue: number
): number | null {
  if (value === null) {
    return defaultValue;
  }

  if (!/^\d+$/.test(value)) {
    return null;
  }

  const parsed = Number(value);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    parsed > maxValue
  ) {
    return null;
  }

  return parsed;
}

// ==========================================
// 5. JSON 데이터 안전하게 처리
// ==========================================

function asRecord(
  value: unknown
): Record<string, unknown> {
  if (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  ) {
    return value as Record<string, unknown>;
  }

  return {};
}

// ==========================================
// 6. Agent 실행 이력 조회 API
// ==========================================

export async function GET(
  request: NextRequest
) {
  try {
    console.log(
      "[Agent History] 실행 이력 조회 요청"
    );

    // ======================================
    // 6-1. 환경 변수 확인
    // ======================================

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const supabaseKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return errorResponse(
        "서버 환경 변수가 설정되지 않았습니다.",
        500
      );
    }

    // ======================================
    // 6-2. 사용자 인증
    // ======================================

    const authorization =
      request.headers.get("authorization");

    if (
      !authorization?.startsWith("Bearer ")
    ) {
      return errorResponse(
        "로그인이 필요합니다.",
        401
      );
    }

    const accessToken =
      authorization.slice(7).trim();

    if (!accessToken) {
      return errorResponse(
        "로그인 정보가 없습니다.",
        401
      );
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseKey,
      {
        global: {
          headers: {
            Authorization:
              `Bearer ${accessToken}`,
          },
        },

        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(
      accessToken
    );

    if (authError || !user) {
      return errorResponse(
        "로그인 세션이 만료되었습니다.",
        401
      );
    }

    const userId = user.id;

    console.log(
      "[Agent History] 사용자 인증 성공"
    );

    // ======================================
    // 6-3. 조회 조건 확인
    // ======================================

    const searchParams =
      request.nextUrl.searchParams;

    const runId =
      searchParams.get("runId");

    const status =
      searchParams.get("status");

    const page =
      parsePositiveInteger(
        searchParams.get("page"),
        DEFAULT_PAGE,
        MAX_PAGE
      );

    const limit =
      parsePositiveInteger(
        searchParams.get("limit"),
        DEFAULT_LIMIT,
        MAX_LIMIT
      );

    if (page === null || limit === null) {
      return errorResponse(
        "페이지 조회 조건이 올바르지 않습니다.",
        400
      );
    }

    if (
      status !== null &&
      ![
        "all",
        "completed",
        "failed",
        "pending",
        "running",
      ].includes(status)
    ) {
      return errorResponse(
        "실행 상태 조회 조건이 올바르지 않습니다.",
        400
      );
    }

    // ======================================
    // 7. 특정 Agent 실행 상세 조회
    // ======================================

    if (runId !== null) {
      if (!isValidUuid(runId)) {
        return errorResponse(
          "실행 ID가 올바르지 않습니다.",
          400
        );
      }

      const {
        data: run,
        error: runError,
      } = await supabase
        .from("agent_runs")
        .select("*")
        .eq("id", runId)
        .eq("user_id", userId)
        .maybeSingle();

      if (runError) {
        console.error(
          "[Agent History] 실행 상세 조회 오류:",
          runError.code
        );

        return errorResponse(
          "실행 상세 정보를 조회하지 못했습니다.",
          500
        );
      }

      if (!run) {
        return errorResponse(
          "해당 실행 이력을 찾을 수 없습니다.",
          404
        );
      }

      // ====================================
      // 7-1. 세션, 메시지, 도구 기록 조회
      // ====================================

      const [
        sessionResponse,
        messagesResponse,
        toolLogsResponse,
      ] = await Promise.all([
        supabase
          .from("agent_sessions")
          .select("*")
          .eq("id", run.session_id)
          .eq("user_id", userId)
          .maybeSingle(),

        supabase
          .from("agent_messages")
          .select("*")
          .eq("session_id", run.session_id)
          .eq("user_id", userId)
          .order("created_at", {
            ascending: true,
          }),

        supabase
          .from("agent_tool_logs")
          .select("*")
          .eq("run_id", runId)
          .eq("user_id", userId)
          .order("step_number", {
            ascending: true,
          }),
      ]);

      if (
        sessionResponse.error ||
        messagesResponse.error ||
        toolLogsResponse.error
      ) {
        console.error(
          "[Agent History] 연결 데이터 조회 오류"
        );

        return errorResponse(
          "실행 이력의 연결 데이터를 조회하지 못했습니다.",
          500
        );
      }

      if (!sessionResponse.data) {
        return errorResponse(
          "연결된 세션 정보를 찾을 수 없습니다.",
          500
        );
      }

      const messages =
        messagesResponse.data ?? [];

      const toolLogs =
        toolLogsResponse.data ?? [];

      console.log(
        "[Agent History] 실행 상세 조회 성공"
      );

      console.log(
        "[Agent History] 메시지 수:",
        messages.length
      );

      console.log(
        "[Agent History] 도구 기록 수:",
        toolLogs.length
      );

      return NextResponse.json(
        {
          success: true,
          mode: "detail",

          result: {
            run,

            session:
              sessionResponse.data,

            messages,

            tool_logs:
              toolLogs,

            message_count:
              messages.length,

            tool_log_count:
              toolLogs.length,
          },
        },
        {
          headers: {
            "Cache-Control":
              "private, no-store",
          },
        }
      );
    }

    // ======================================
    // 8. 전체 실행 이력 목록 조회
    // ======================================

    const from =
      (page - 1) * limit;

    const to =
      from + limit - 1;

    let historyQuery =
      supabase
        .from("agent_runs")
        .select(
          `
          id,
          session_id,
          goal,
          status,
          target_budget,
          current_monthly_cost,
          optimized_monthly_cost,
          monthly_savings,
          yearly_savings,
          goal_achieved,
          result,
          error_message,
          created_at,
          completed_at
          `,
          {
            count: "exact",
          }
        )
        .eq("user_id", userId);

    // ======================================
    // 8-1. 실행 상태 필터
    // ======================================

    if (
      status !== null &&
      status !== "all"
    ) {
      historyQuery =
        historyQuery.eq(
          "status",
          status
        );
    }

    const {
      data: runs,
      error: historyError,
      count,
    } = await historyQuery
      .order("created_at", {
        ascending: false,
      })
      .order("id", {
        ascending: false,
      })
      .range(from, to);

    if (historyError) {
      console.error(
        "[Agent History] 실행 이력 조회 오류:",
        historyError.code
      );

      return errorResponse(
        "Agent 실행 이력을 조회하지 못했습니다.",
        500
      );
    }

    // ======================================
    // 9. 목록 표시용 데이터 정리
    // ======================================

    const histories =
      (runs ?? []).map((run) => {
        const memory =
          asRecord(run.result);

        const verification =
          asRecord(
            memory.verification
          );

        const reliability =
          asRecord(
            memory.reliability
          );

        return {
          id:
            run.id,

          session_id:
            run.session_id,

          goal:
            run.goal,

          status:
            run.status,

          target_budget:
            run.target_budget,

          current_monthly_cost:
            run.current_monthly_cost,

          optimized_monthly_cost:
            run.optimized_monthly_cost,

          monthly_savings:
            run.monthly_savings,

          yearly_savings:
            run.yearly_savings,

          goal_achieved:
            run.goal_achieved,

          verification_status:
            memory.verification_status ??
            "NOT_EXECUTED",

          verification_score:
            verification.verification_score ??
            null,

          replanning_status:
            memory.replanning_status ??
            "NOT_EXECUTED",

          requires_user_approval:
            memory.requires_user_approval ===
            true,

          tool_call_count:
            memory.tool_call_count ?? 0,

          successful_tool_count:
            memory.successful_tool_count ?? 0,

          failed_tool_count:
            memory.failed_tool_count ?? 0,

          logical_api_calls:
            reliability.logical_api_calls ??
            0,

          retry_count:
            reliability.retry_count ?? 0,

          recovered_api_calls:
            reliability.recovered_api_calls ??
            0,

          elapsed_ms:
            memory.elapsed_ms ?? null,

          error_message:
            run.error_message,

          created_at:
            run.created_at,

          completed_at:
            run.completed_at,
        };
      });

    // ======================================
    // 10. 페이지네이션 결과 계산
    // ======================================

    const totalCount =
      count ?? 0;

    const totalPages =
      Math.ceil(
        totalCount / limit
      );

    const hasNextPage =
      page < totalPages;

    const hasPreviousPage =
      page > 1;

    // ======================================
    // 11. 조회 성공 로그
    // ======================================

    console.log(
      "======================================"
    );

    console.log(
      "[Agent History] 실행 이력 조회 완료"
    );

    console.log(
      "[Agent History] 전체 실행 기록:",
      totalCount
    );

    console.log(
      "[Agent History] 현재 조회 기록:",
      histories.length
    );

    console.log(
      "[Agent History] 현재 페이지:",
      page
    );

    console.log(
      "[Agent History] 전체 페이지:",
      totalPages
    );

    console.log(
      "======================================"
    );

    // ======================================
    // 12. 최종 API 응답
    // ======================================

    return NextResponse.json(
      {
        success: true,
        mode: "list",

        result: {
          histories,

          pagination: {
            page,
            limit,

            total_count:
              totalCount,

            total_pages:
              totalPages,

            has_next_page:
              hasNextPage,

            has_previous_page:
              hasPreviousPage,
          },
        },
      },
      {
        headers: {
          "Cache-Control":
            "private, no-store",
        },
      }
    );

  } catch (error) {
    console.error(
      "[Agent History] 서버 오류:",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return errorResponse(
      "Agent 실행 이력 조회 중 오류가 발생했습니다.",
      500
    );
  }
}