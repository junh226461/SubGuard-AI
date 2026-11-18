
import { createClient } from "@/lib/supabase/client";

export type TransactionInput = {
  merchant: string;
  amount: number;
  transaction_date: string;
};

export type Transaction = TransactionInput & {
  id: string;
  user_id: string;
  source: string;
  created_at: string;
  subscription_id: string | null;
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

// 결제 내역 저장
export async function addTransaction(
  input: TransactionInput
): Promise<Transaction> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  const merchant = input.merchant.trim();

  if (!merchant) {
    throw new Error("서비스명 또는 가맹점명을 입력해주세요.");
  }

  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0
  ) {
    throw new Error("올바른 결제 금액을 입력해주세요.");
  }

  const date = input.transaction_date;

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  ) {
    throw new Error("올바른 결제 날짜를 입력해주세요.");
  }

  const { data, error } = await supabase
    .from("transactions")
    .insert({
      user_id: userId,
      merchant,
      amount: input.amount,
      transaction_date: date,
      source: "gemini_image",
    })
    .select()
    .single();

  if (error) {
    console.error("결제 내역 저장 오류:", error);
    throw new Error("결제 내역 저장에 실패했습니다.");
  }

  return data as Transaction;
}

// 결제 내역 조회
export async function getTransactions(): Promise<Transaction[]> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("user_id", userId)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    console.error("결제 내역 조회 오류:", error);
    throw new Error("결제 내역을 불러오지 못했습니다.");
  }

  return (data ?? []) as Transaction[];
}

// 결제 내역 삭제
export async function deleteTransaction(
  transactionId: string
): Promise<void> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", transactionId)
    .eq("user_id", userId);

  if (error) {
    console.error("결제 내역 삭제 오류:", error);
    throw new Error("결제 내역 삭제에 실패했습니다.");
  }
}

// 결제 내역과 구독 서비스 연결 또는 해제
export async function linkTransactionToSubscription(
  transactionId: string,
  subscriptionId: string | null
): Promise<void> {
  const supabase = createClient();
  const userId = await getCurrentUserId();

  // 연결할 구독이 현재 사용자 소유인지 확인
  if (subscriptionId !== null) {
    const { data: subscription, error: subscriptionError } =
      await supabase
        .from("subscriptions")
        .select("id")
        .eq("id", subscriptionId)
        .eq("user_id", userId)
        .maybeSingle();

    if (subscriptionError || !subscription) {
      throw new Error(
        "연결할 구독 서비스를 찾을 수 없습니다."
      );
    }
  }

  // 현재 사용자 소유의 결제 내역만 수정
  const { data, error } = await supabase
    .from("transactions")
    .update({
      subscription_id: subscriptionId,
    })
    .eq("id", transactionId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("구독 연결 오류:", error);
    throw new Error("구독 서비스 연결에 실패했습니다.");
  }

  if (!data) {
    throw new Error("수정할 결제 내역을 찾을 수 없습니다.");
  }
}
