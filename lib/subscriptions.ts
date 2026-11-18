
import { createClient } from "./supabase/client";

// Supabase 구독 데이터 타입
export type Subscription = {
  id: string;
  user_id: string;
  service_name: string;
  monthly_price: number;
  cancellation_url: string | null;
  is_active: boolean;
  created_at: string;
};

// 현재 로그인한 사용자 확인
async function getCurrentUser() {
  const supabase = createClient();

  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    throw new Error("로그인이 필요합니다.");
  }

  return {
    supabase,
    user: data.user,
  };
}

// 구독 목록 불러오기
export async function getSubscriptions() {
  const { supabase, user } = await getCurrentUser();

  const { data, error } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(
      `구독 목록 조회 실패: ${error.message}`
    );
  }

  return (data ?? []) as Subscription[];
}

// 새로운 구독 추가
export async function addSubscription(
  serviceName: string,
  monthlyPrice: number
) {
  const { supabase, user } = await getCurrentUser();

  const name = serviceName.trim();

  if (!name) {
    throw new Error("서비스명을 입력해주세요.");
  }

  if (
    !Number.isSafeInteger(monthlyPrice) ||
    monthlyPrice <= 0
  ) {
    throw new Error("올바른 월 구독료를 입력해주세요.");
  }

  const { data, error } = await supabase
    .from("subscriptions")
    .insert({
      user_id: user.id,
      service_name: name,
      monthly_price: monthlyPrice,
      is_active: true,
    })
    .select()
    .single();

  if (error) {
    throw new Error(
      `구독 추가 실패: ${error.message}`
    );
  }

  return data as Subscription;
}

// 구독 삭제
export async function deleteSubscription(id: string) {
  const { supabase, user } = await getCurrentUser();

  const { error } = await supabase
    .from("subscriptions")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    throw new Error(
      `구독 삭제 실패: ${error.message}`
    );
  }
}

// 구독 활성화 / 해지 완료 상태 변경
export async function updateSubscriptionStatus(
  subscriptionId: string,
  isActive: boolean
): Promise<void> {
  const supabase = createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("로그인이 필요합니다.");
  }

  const { data, error } = await supabase
    .from("subscriptions")
    .update({
      is_active: isActive,
    })
    .eq("id", subscriptionId)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("구독 상태 변경 오류:", error);
    throw new Error(
      "구독 상태를 변경하지 못했습니다."
    );
  }

  if (!data) {
    throw new Error(
      "변경할 구독 서비스를 찾지 못했습니다."
    );
  }
}
