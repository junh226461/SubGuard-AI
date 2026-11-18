
import { createClient } from "@/lib/supabase/client";

export type RecommendationStatus =
  | "keep"
  | "review"
  | "cancel";

export type Recommendation = {
  subscription_id: string;
  service_name: string;
  monthly_price: number;
  status: RecommendationStatus;
  reason: string;
  monthly_savings: number;
  yearly_savings: number;
};

export type AnalysisResult = {
  recommendations: Recommendation[];
  analyzed_count: number;
  skipped_count: number;
  total_monthly_savings: number;
  total_yearly_savings: number;
};

export type AnalysisHistory = AnalysisResult & {
  id: string;
  user_id: string;
  created_at: string;
};

// 현재 로그인 사용자 확인
async function getCurrentUserId(): Promise<string> {
  const supabase = createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("로그인이 필요합니다.");
  }

  return user.id;
}

// AI 분석 결과 저장
export async function saveAnalysisHistory(
  result: AnalysisResult
): Promise<AnalysisHistory> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  if (
    !Array.isArray(result.recommendations) ||
    result.recommendations.length === 0
  ) {
    throw new Error("저장할 AI 분석 결과가 없습니다.");
  }

  const { data, error } = await supabase
    .from("ai_analysis_history")
    .insert({
      user_id: userId,
      analyzed_count: result.analyzed_count,
      skipped_count: result.skipped_count,
      total_monthly_savings:
        result.total_monthly_savings,
      total_yearly_savings:
        result.total_yearly_savings,
      recommendations: result.recommendations,
    })
    .select("*")
    .single();

  if (error) {
    console.error("AI 분석 기록 저장 오류:", error);
    throw new Error(
      "AI 분석은 성공했지만 결과 저장에 실패했습니다."
    );
  }

  return data as AnalysisHistory;
}

// AI 분석 기록 목록 조회
export async function getAnalysisHistory(): Promise<
  AnalysisHistory[]
> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  const { data, error } = await supabase
    .from("ai_analysis_history")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (error) {
    console.error("AI 분석 기록 조회 오류:", error);
    throw new Error(
      "이전 AI 분석 기록을 불러오지 못했습니다."
    );
  }

  return (data ?? []) as AnalysisHistory[];
}

// AI 분석 기록 삭제
export async function deleteAnalysisHistory(
  historyId: string
): Promise<void> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  const { data, error } = await supabase
    .from("ai_analysis_history")
    .delete()
    .eq("id", historyId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("AI 분석 기록 삭제 오류:", error);
    throw new Error("AI 분석 기록 삭제에 실패했습니다.");
  }

  if (!data) {
    throw new Error("삭제할 분석 기록을 찾을 수 없습니다.");
  }
}

// 가장 최근 AI 분석 기록 1개 조회
export async function getLatestAnalysisHistory():
  Promise<AnalysisHistory | null> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  const { data, error } = await supabase
    .from("ai_analysis_history")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("최신 AI 분석 기록 조회 오류:", error);
    throw new Error(
      "최신 AI 분석 결과를 불러오지 못했습니다."
    );
  }

  return (data ?? null) as AnalysisHistory | null;
}
