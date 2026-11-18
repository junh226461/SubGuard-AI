
import { createClient } from "@/lib/supabase/client";

// 설문 데이터 타입
export type Survey = {
  id: string;
  subscription_id: string;
  usage_count: number;
  usage_level: string;
  answer: string;
  created_at: string;
};

// 설문 입력 타입
export type SurveyInput = {
  subscription_id: string;
  usage_count: number;
  usage_level: string;
  answer: string;
};

// 로그인한 사용자 확인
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

// 현재 사용자의 모든 구독 설문 조회
export async function getSurveys(): Promise<Survey[]> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  // 현재 사용자가 소유한 구독 ID 조회
  const { data: subscriptions, error: subscriptionError } =
    await supabase
      .from("subscriptions")
      .select("id")
      .eq("user_id", userId);

  if (subscriptionError) {
    throw new Error("구독 목록을 불러오지 못했습니다.");
  }

  const subscriptionIds = (subscriptions ?? []).map(
    (item) => item.id
  );

  if (subscriptionIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from("surveys")
    .select("*")
    .in("subscription_id", subscriptionIds)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("설문 조회 오류:", error);
    throw new Error("사용량 설문을 불러오지 못했습니다.");
  }

  return (data ?? []) as Survey[];
}

// 사용량 설문 저장
export async function saveSurvey(
  input: SurveyInput
): Promise<Survey> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  // 사용자가 소유한 구독인지 확인
  const { data: subscription, error: subscriptionError } =
    await supabase
      .from("subscriptions")
      .select("id")
      .eq("id", input.subscription_id)
      .eq("user_id", userId)
      .maybeSingle();

  if (subscriptionError || !subscription) {
    throw new Error("구독 서비스를 찾을 수 없습니다.");
  }

  if (
    !Number.isSafeInteger(input.usage_count) ||
    input.usage_count < 0
  ) {
    throw new Error("올바른 이용 횟수를 입력해주세요.");
  }

  const allowedLevels = [
    "매우 필요",
    "필요",
    "보통",
    "별로 필요하지 않음",
    "전혀 필요하지 않음",
  ];

  const allowedAnswers = [
    "계속 이용",
    "잘 모르겠음",
    "해지 고려",
  ];

  if (!allowedLevels.includes(input.usage_level)) {
    throw new Error("서비스 필요성을 선택해주세요.");
  }

  if (!allowedAnswers.includes(input.answer)) {
    throw new Error("향후 이용 계획을 선택해주세요.");
  }

  const { data, error } = await supabase
    .from("surveys")
    .insert({
      subscription_id: input.subscription_id,
      usage_count: input.usage_count,
      usage_level: input.usage_level,
      answer: input.answer,
    })
    .select()
    .single();

  if (error) {
    console.error("설문 저장 오류:", error);
    throw new Error("사용량 설문 저장에 실패했습니다.");
  }

  return data as Survey;
}
