import {
  NextRequest,
  NextResponse,
} from "next/server";

import {
  createClient,
} from "@supabase/supabase-js";

import {
  getAgentApprovalState,
  submitAgentApproval,
  type ApprovalDecision,
  type ApprovalErrorCode,
} from "../../../../lib/agentApproval";

// ==========================================
// SubGuard AI 2.0
// Human-in-the-Loop Approval API
// ==========================================

// ==========================================
// 1. 기본 상수
// ==========================================

const MAX_REASON_LENGTH = 1000;

const MAX_STRATEGY_ID_LENGTH = 128;

const MAX_REQUEST_BYTES = 16384;

// ==========================================
// 2. API 오류 타입
// ==========================================

class ApprovalApiError extends Error {
  readonly status: number;

  readonly code: string;

  constructor(
    message: string,
    status: number,
    code: string
  ) {
    super(message);

    this.name = "ApprovalApiError";

    this.status = status;

    this.code = code;
  }
}

// ==========================================
// 3. API 응답 생성
// ==========================================

function jsonResponse(
  data: unknown,
  status: number = 200
) {
  return NextResponse.json(data, {
    status,

    headers: {
      "Cache-Control":
        "private, no-store, max-age=0",

      "X-Content-Type-Options":
        "nosniff",

      Vary:
        "Authorization",
    },
  });
}

function errorResponse(
  message: string,
  status: number,
  code: string
) {
  return jsonResponse(
    {
      success: false,

      error: message,

      error_code: code,
    },
    status
  );
}

// ==========================================
// 4. 공통 유틸리티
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

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

// ==========================================
// 5. Supabase 사용자 인증
// ==========================================

async function authenticateUser(
  request: NextRequest
): Promise<string> {
  const authorization =
    request.headers.get(
      "authorization"
    );

  if (!authorization) {
    throw new ApprovalApiError(
      "로그인이 필요합니다.",
      401,
      "UNAUTHORIZED"
    );
  }

  const match =
    authorization.match(
      /^Bearer\s+(\S+)$/i
    );

  if (!match) {
    throw new ApprovalApiError(
      "인증 토큰 형식이 올바르지 않습니다.",
      401,
      "INVALID_TOKEN"
    );
  }

  const accessToken = match[1];

  const supabaseUrl =
    process.env
      .NEXT_PUBLIC_SUPABASE_URL;

  const publishableKey =
    process.env
      .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (
    !supabaseUrl ||
    !publishableKey
  ) {
    throw new ApprovalApiError(
      "사용자 인증 서버 설정이 올바르지 않습니다.",
      500,
      "SERVER_CONFIGURATION_ERROR"
    );
  }

  const supabase =
    createClient(
      supabaseUrl,
      publishableKey,
      {
        auth: {
          persistSession: false,

          autoRefreshToken: false,

          detectSessionInUrl: false,
        },
      }
    );

  const {
    data,
    error,
  } = await supabase.auth.getUser(
    accessToken
  );

  if (
    error ||
    !data.user ||
    !isValidUuid(data.user.id)
  ) {
    if (
      error &&
      typeof error.status === "number" &&
      error.status >= 500
    ) {
      throw new ApprovalApiError(
        "인증 서버에 일시적인 오류가 발생했습니다.",
        503,
        "AUTH_SERVICE_UNAVAILABLE"
      );
    }

    throw new ApprovalApiError(
      "유효하지 않거나 만료된 로그인 정보입니다.",
      401,
      "UNAUTHORIZED"
    );
  }

  return data.user.id;
}

// ==========================================
// 6. 실행 ID 검증
// ==========================================

function validateRunId(
  runId: unknown
): string {
  if (!isValidUuid(runId)) {
    throw new ApprovalApiError(
      "Agent 실행 ID가 올바르지 않습니다.",
      400,
      "INVALID_INPUT"
    );
  }

  return runId;
}

// ==========================================
// 7. 요청 본문 크기 및 JSON 검증
// ==========================================

async function readRequestBody(
  request: NextRequest
): Promise<Record<string, unknown>> {
  const contentType =
    request.headers.get(
      "content-type"
    );

  const mediaType =
    contentType
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (
    mediaType !==
    "application/json"
  ) {
    throw new ApprovalApiError(
      "JSON 형식의 요청이 필요합니다.",
      415,
      "UNSUPPORTED_MEDIA_TYPE"
    );
  }

  const contentLength =
    request.headers.get(
      "content-length"
    );

  if (
    contentLength !== null &&
    Number(contentLength) >
      MAX_REQUEST_BYTES
  ) {
    throw new ApprovalApiError(
      "요청 데이터가 너무 큽니다.",
      413,
      "PAYLOAD_TOO_LARGE"
    );
  }

  if (!request.body) {
    throw new ApprovalApiError(
      "요청 데이터가 없습니다.",
      400,
      "INVALID_INPUT"
    );
  }

  const reader =
    request.body.getReader();

  const decoder =
    new TextDecoder(
      "utf-8",
      { fatal: true }
    );

  let totalBytes = 0;

  let rawBody = "";

  try {
    while (true) {
      const {
        done,
        value,
      } = await reader.read();

      if (done) {
        break;
      }

      totalBytes +=
        value.byteLength;

      if (
        totalBytes >
        MAX_REQUEST_BYTES
      ) {
        await reader
          .cancel()
          .catch(() => undefined);

        throw new ApprovalApiError(
          "요청 데이터가 너무 큽니다.",
          413,
          "PAYLOAD_TOO_LARGE"
        );
      }

      rawBody += decoder.decode(
        value,
        { stream: true }
      );
    }

    rawBody += decoder.decode();
  } catch (error) {
    if (
      error instanceof
      ApprovalApiError
    ) {
      throw error;
    }

    throw new ApprovalApiError(
      "요청 데이터를 읽을 수 없습니다.",
      400,
      "INVALID_INPUT"
    );
  } finally {
    reader.releaseLock();
  }

  let body: unknown;

  try {
    body = JSON.parse(rawBody);
  } catch {
    throw new ApprovalApiError(
      "JSON 데이터 형식이 올바르지 않습니다.",
      400,
      "INVALID_JSON"
    );
  }

  if (!isRecord(body)) {
    throw new ApprovalApiError(
      "요청 데이터가 올바르지 않습니다.",
      400,
      "INVALID_INPUT"
    );
  }

  return body;
}

// ==========================================
// 8. 사용자 의사결정 요청 검증
// ==========================================

function validateDecisionBody(
  body: Record<string, unknown>
): {
  runId: string;

  decision: ApprovalDecision;

  strategyId: string | null;

  reason: string | null;
} {
  // 허용된 입력값만 처리
  const allowedFields =
    new Set([
      "runId",
      "decision",
      "strategyId",
      "reason",
    ]);

  for (
    const key of Object.keys(body)
  ) {
    if (!allowedFields.has(key)) {
      throw new ApprovalApiError(
        "허용되지 않은 요청 필드가 포함되어 있습니다.",
        400,
        "INVALID_INPUT"
      );
    }
  }

  const runId =
    validateRunId(body.runId);

  const decision =
    body.decision;

  if (
    decision !== "APPROVED" &&
    decision !== "REJECTED"
  ) {
    throw new ApprovalApiError(
      "승인 또는 거절 상태가 올바르지 않습니다.",
      400,
      "INVALID_INPUT"
    );
  }

  let strategyId:
    string | null = null;

  // 승인 요청 시 전략 ID 필수
  if (decision === "APPROVED") {
    if (
      typeof body.strategyId !==
        "string" ||
      body.strategyId.trim()
        .length === 0 ||
      body.strategyId.length >
        MAX_STRATEGY_ID_LENGTH
    ) {
      throw new ApprovalApiError(
        "승인할 전략을 선택해주세요.",
        400,
        "INVALID_INPUT"
      );
    }

    strategyId =
      body.strategyId.trim();
  }

  // 거절은 실행 결과 전체에 적용
  if (
    decision === "REJECTED" &&
    body.strategyId != null
  ) {
    throw new ApprovalApiError(
      "거절 요청에는 전략 ID를 포함하지 마세요.",
      400,
      "INVALID_INPUT"
    );
  }

  let reason:
    string | null = null;

  if (body.reason != null) {
    if (
      typeof body.reason !==
      "string"
    ) {
      throw new ApprovalApiError(
        "의사결정 사유가 올바르지 않습니다.",
        400,
        "INVALID_INPUT"
      );
    }

    const normalizedReason =
      body.reason.trim();

    if (
      normalizedReason.length >
      MAX_REASON_LENGTH
    ) {
      throw new ApprovalApiError(
        "의사결정 사유는 1000자 이하로 작성해주세요.",
        400,
        "INVALID_INPUT"
      );
    }

    reason =
      normalizedReason || null;
  }

  return {
    runId,

    decision,

    strategyId,

    reason,
  };
}

// ==========================================
// 9. 서버 모듈 오류 코드 변환
// ==========================================

function getErrorStatus(
  code: ApprovalErrorCode | null
): number {
  switch (code) {
    case "INVALID_INPUT":
      return 400;

    case "RUN_NOT_FOUND":
    case "STRATEGY_NOT_FOUND":
      return 404;

    case "RUN_NOT_COMPLETED":
    case "STALE_STRATEGY":
    case "ALREADY_DECIDED":
      return 409;

    case "NO_APPROVABLE_STRATEGY":
    case "VERIFICATION_FAILED":
      return 422;

    case "INVALID_MEMORY":
    case "DATABASE_ERROR":
    case "INTERNAL_ERROR":
    default:
      return 500;
  }
}

// ==========================================
// 10. 공통 예외 처리
// ==========================================

function handleError(
  error: unknown
) {
  if (
    error instanceof
    ApprovalApiError
  ) {
    console.warn(
      "[Agent Approval API] 요청 실패:",
      error.code
    );

    return errorResponse(
      error.message,
      error.status,
      error.code
    );
  }

  console.error(
    "[Agent Approval API] 내부 서버 오류"
  );

  return errorResponse(
    "사용자 의사결정 처리 중 서버 오류가 발생했습니다.",
    500,
    "INTERNAL_ERROR"
  );
}

// ==========================================
// 11. GET - 승인 상태 및 전략 조회
// ==========================================

export async function GET(
  request: NextRequest
) {
  try {
    console.log(
      "[Agent Approval API] GET 요청 수신"
    );

    // 11-1. 사용자 인증

    const userId =
      await authenticateUser(
        request
      );

    // 11-2. 실행 ID 확인

    const runId =
      validateRunId(
        request.nextUrl
          .searchParams
          .get("runId")
      );

    // 11-3. 승인 서버 모듈 실행

    const result =
      await getAgentApprovalState({
        userId,

        runId,
      });

    // 11-4. 오류 처리

    if (!result.success) {
      return errorResponse(
        result.error ??
          "승인 상태를 조회하지 못했습니다.",

        getErrorStatus(
          result.error_code
        ),

        result.error_code ??
          "INTERNAL_ERROR"
      );
    }

    // 11-5. 조회 결과 반환

    console.log(
      "[Agent Approval API] 승인 상태 조회 성공"
    );

    console.log(
      "[Agent Approval API] 승인 상태:",
      result.status
    );

    console.log(
      "[Agent Approval API] 승인 가능한 전략 수:",
      result.strategies.length
    );

    return jsonResponse({
      success: true,

      result,
    });
  } catch (error) {
    return handleError(error);
  }
}

// ==========================================
// 12. POST - 사용자 승인 및 거절 처리
// ==========================================

export async function POST(
  request: NextRequest
) {
  try {
    console.log(
      "[Agent Approval API] POST 요청 수신"
    );

    // 12-1. 사용자 인증

    const userId =
      await authenticateUser(
        request
      );

    // 12-2. 요청 데이터 조회

    const body =
      await readRequestBody(
        request
      );

    // 12-3. 요청 데이터 검증

    const input =
      validateDecisionBody(body);

    console.log(
      "[Agent Approval API] 의사결정:",
      input.decision
    );

    // 12-4. 승인 서버 모듈 실행
    // 사용자 ID는 인증 결과만 사용

    const result =
      await submitAgentApproval({
        userId,

        runId:
          input.runId,

        decision:
          input.decision,

        strategyId:
          input.strategyId,

        reason:
          input.reason,
      });

    // 12-5. 오류 처리

    if (!result.success) {
      console.warn(
        "[Agent Approval API] 의사결정 실패:",
        result.error_code
      );

      return errorResponse(
        result.error ??
          "사용자 의사결정을 저장하지 못했습니다.",

        getErrorStatus(
          result.error_code
        ),

        result.error_code ??
          "INTERNAL_ERROR"
      );
    }

    // 12-6. 성공 결과 반환

    console.log(
      "[Agent Approval API] 의사결정 저장 성공"
    );

    console.log(
      "[Agent Approval API] 최종 상태:",
      result.status
    );

    console.log(
      "[Agent Approval API] 외부 구독 자동 변경 없음"
    );

    return jsonResponse({
      success: true,

      result,

      execution_scope:
        "PLAN_ONLY",

      external_cancellation_executed:
        false,
    });
  } catch (error) {
    return handleError(error);
  }
}