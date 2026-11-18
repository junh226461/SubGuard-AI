
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

import {
  deleteTransaction,
  getTransactions,
  linkTransactionToSubscription,
  type Transaction,
} from "../../lib/transactions";

import {
  getSubscriptions,
  type Subscription,
} from "../../lib/subscriptions";

const formatAmount = (amount: number) => {
  return amount.toLocaleString("ko-KR") + "원";
};

export default function TransactionsPage() {
  const router = useRouter();

  const [authLoading, setAuthLoading] = useState(true);
  const [loading, setLoading] = useState(true);

  const [transactions, setTransactions] =
    useState<Transaction[]>([]);

  const [subscriptions, setSubscriptions] =
    useState<Subscription[]>([]);

  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [deletingId, setDeletingId] =
    useState<string | null>(null);

  const [linkingId, setLinkingId] =
    useState<string | null>(null);

  // 결제 내역 및 구독 목록 조회
  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");

    try {
      const [transactionList, subscriptionList] =
        await Promise.all([
          getTransactions(),
          getSubscriptions(),
        ]);

      setTransactions(transactionList);
      setSubscriptions(subscriptionList);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "데이터를 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // 로그인 확인
  useEffect(() => {
    const supabase = createClient();
    let active = true;

    const initialize = async () => {
      try {
        const { data, error } =
          await supabase.auth.getUser();

        if (!active) return;

        if (error || !data.user) {
          router.replace("/login");
          return;
        }

        setAuthLoading(false);
        await loadData();
      } catch {
        if (active) {
          setErrorMessage(
            "로그인 상태를 확인하지 못했습니다."
          );
          setAuthLoading(false);
          setLoading(false);
        }
      }
    };

    void initialize();

    const { data: listener } =
      supabase.auth.onAuthStateChange(
        (_event, session) => {
          if (!session) {
            router.replace("/login");
          }
        }
      );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [router, loadData]);

  // 구독 연결 및 해제
  const handleLinkSubscription = async (
    transactionId: string,
    subscriptionId: string | null
  ) => {
    if (linkingId || deletingId || loading) return;

    setLinkingId(transactionId);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await linkTransactionToSubscription(
        transactionId,
        subscriptionId
      );

      // 결제 내역 상태 변경
      // 상단 통계도 자동으로 다시 계산됨
      setTransactions((previous) =>
        previous.map((item) =>
          item.id === transactionId
            ? {
                ...item,
                subscription_id: subscriptionId,
              }
            : item
        )
      );

      setSuccessMessage(
        subscriptionId
          ? "결제 내역과 구독 서비스가 연결되었습니다."
          : "구독 서비스 연결이 해제되었습니다."
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "구독 연결 중 오류가 발생했습니다."
      );
    } finally {
      setLinkingId(null);
    }
  };

  // 결제 내역 삭제
  const handleDelete = async (
    transaction: Transaction
  ) => {
    if (deletingId || linkingId || loading) return;

    const confirmed = window.confirm(
      `${transaction.merchant} 결제 내역을 삭제하시겠습니까?\n삭제한 내역은 복구할 수 없습니다.`
    );

    if (!confirmed) return;

    setDeletingId(transaction.id);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await deleteTransaction(transaction.id);

      setTransactions((previous) =>
        previous.filter(
          (item) => item.id !== transaction.id
        )
      );

      setSuccessMessage(
        "결제 내역이 삭제되었습니다."
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "결제 내역 삭제에 실패했습니다."
      );
    } finally {
      setDeletingId(null);
    }
  };

  // STEP 13-1: 결제 내역 통계 계산

  // 전체 결제 건수
  const totalCount = transactions.length;

  // 전체 결제 금액
  const totalAmount = transactions.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  // 구독에 연결된 결제 내역
  const linkedTransactions = transactions.filter(
    (item) => item.subscription_id !== null
  );

  // 구독에 연결되지 않은 결제 내역
  const unlinkedTransactions = transactions.filter(
    (item) => item.subscription_id === null
  );

  // 구독 연결 건수
  const linkedCount = linkedTransactions.length;

  // 미연결 건수
  const unlinkedCount = unlinkedTransactions.length;

  // 구독 연결 결제 금액
  const linkedAmount = linkedTransactions.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  // 미연결 결제 금액
  const unlinkedAmount = unlinkedTransactions.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">
          로그인 상태 확인 중...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-5 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl">

        {/* 상단 */}
        <div className="mb-8">
          <Link
            href="/"
            className="text-sm font-semibold text-blue-600 hover:underline"
          >
            ← 대시보드로 돌아가기
          </Link>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">
                결제 내역 관리
              </h1>

              <p className="mt-3 text-slate-500">
                결제 내역을 확인하고 구독 서비스와 연결하세요.
              </p>
            </div>

            <Link
              href="/upload"
              className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
            >
              + 결제 내역 추가
            </Link>
          </div>
        </div>

        {/* 오류 메시지 */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {/* 성공 메시지 */}
        {successMessage && (
          <div
            role="status"
            className="mb-5 rounded-xl bg-green-50 p-4 text-sm text-green-800"
          >
            {successMessage}
          </div>
        )}

        {/* STEP 13-1: 결제 내역 요약 카드 */}
        <section className="mb-6 grid gap-4 sm:grid-cols-2">

          {/* 전체 결제 건수 */}
          <div className="rounded-2xl bg-white p-6 shadow-sm">
            <p className="text-sm text-slate-500">
              저장된 결제 건수
            </p>

            <p className="mt-3 text-3xl font-bold">
              {loading ? "..." : totalCount}
              {!loading && (
                <span className="ml-1 text-lg text-slate-500">
                  건
                </span>
              )}
            </p>

            <p className="mt-2 text-xs text-slate-400">
              Supabase에 저장된 모든 결제 내역
            </p>
          </div>

          {/* 전체 결제 금액 */}
          <div className="rounded-2xl bg-white p-6 shadow-sm">
            <p className="text-sm text-slate-500">
              전체 결제 금액
            </p>

            <p className="mt-3 text-3xl font-bold text-blue-600">
              {loading
                ? "..."
                : formatAmount(totalAmount)}
            </p>

            <p className="mt-2 text-xs text-slate-400">
              구독 연결 여부와 관계없는 총 결제 금액
            </p>
          </div>

          {/* 구독 연결 결제 금액 */}
          <div className="rounded-2xl bg-white p-6 shadow-sm">
            <p className="text-sm text-slate-500">
              구독 연결 결제 금액
            </p>

            <p className="mt-3 text-3xl font-bold text-green-600">
              {loading
                ? "..."
                : formatAmount(linkedAmount)}
            </p>

            <p className="mt-2 text-xs text-slate-400">
              구독 서비스에 연결된 결제 금액 합계
            </p>
          </div>

          {/* 미연결 결제 금액 */}
          <div className="rounded-2xl bg-white p-6 shadow-sm">
            <p className="text-sm text-slate-500">
              미연결 결제 금액
            </p>

            <p className="mt-3 text-3xl font-bold text-amber-600">
              {loading
                ? "..."
                : formatAmount(unlinkedAmount)}
            </p>

            <p className="mt-2 text-xs text-slate-400">
              구독 서비스에 연결되지 않은 결제 금액
            </p>
          </div>
        </section>

        {/* 연결 건수 통계 */}
        <section className="mb-6 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">
            🔗 구독 연결 현황
          </h2>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-blue-50 p-4">
              <p className="text-sm text-blue-700">
                전체 결제 건수
              </p>

              <p className="mt-2 text-2xl font-bold">
                {loading ? "..." : `${totalCount}건`}
              </p>
            </div>

            <div className="rounded-xl bg-green-50 p-4">
              <p className="text-sm text-green-700">
                구독 연결 건수
              </p>

              <p className="mt-2 text-2xl font-bold">
                {loading ? "..." : `${linkedCount}건`}
              </p>
            </div>

            <div className="rounded-xl bg-amber-50 p-4">
              <p className="text-sm text-amber-700">
                미연결 건수
              </p>

              <p className="mt-2 text-2xl font-bold">
                {loading ? "..." : `${unlinkedCount}건`}
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-5 text-slate-500">
            구독 연결 여부는 AI 분석에서 어떤 서비스의
            결제 기록으로 활용할지를 결정합니다.
            연결 해제는 구독 해지를 의미하지 않습니다.
          </p>
        </section>

        {/* 결제 내역 목록 */}
        <section className="rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">
              결제 내역 목록
            </h2>

            <button
              type="button"
              onClick={() => {
                setSuccessMessage("");
                void loadData();
              }}
              disabled={
                loading ||
                deletingId !== null ||
                linkingId !== null
              }
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? "불러오는 중..." : "새로고침"}
            </button>
          </div>

          {loading ? (
            <div className="py-16 text-center text-slate-500">
              결제 내역을 불러오는 중입니다...
            </div>
          ) : transactions.length === 0 ? (
            <div className="py-16 text-center">
              <div className="text-5xl">🧾</div>

              <h3 className="mt-5 text-lg font-bold">
                저장된 결제 내역이 없습니다.
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                결제 내역 이미지를 분석하고 저장해보세요.
              </p>

              <Link
                href="/upload"
                className="mt-6 inline-block rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
              >
                이미지 분석하러 가기
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {transactions.map((transaction) => {
                const linkedSubscription =
                  subscriptions.find(
                    (subscription) =>
                      subscription.id ===
                      transaction.subscription_id
                  );

                return (
                  <div
                    key={transaction.id}
                    className="rounded-xl border border-slate-200 p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-bold">
                          {transaction.merchant}
                        </h3>

                        <p className="mt-2 text-sm text-slate-500">
                          결제 날짜:{" "}
                          {transaction.transaction_date}
                        </p>

                        <p className="mt-1 text-xs text-slate-400">
                          {transaction.source ===
                          "gemini_image"
                            ? "Gemini AI 이미지 분석"
                            : transaction.source}
                        </p>
                      </div>

                      <div className="flex items-center gap-5">
                        <p className="text-lg font-bold">
                          {formatAmount(
                            transaction.amount
                          )}
                        </p>

                        <button
                          type="button"
                          onClick={() =>
                            void handleDelete(transaction)
                          }
                          disabled={
                            deletingId !== null ||
                            linkingId !== null ||
                            loading
                          }
                          className="rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50"
                        >
                          {deletingId === transaction.id
                            ? "삭제 중..."
                            : "삭제"}
                        </button>
                      </div>
                    </div>

                    {/* 구독 연결 영역 */}
                    <div className="mt-5 border-t border-slate-200 pt-4">
                      {linkedSubscription ? (
                        <p className="mb-3 text-sm font-semibold text-green-700">
                          🔗 연결된 구독:{" "}
                          {linkedSubscription.service_name}
                          {!linkedSubscription.is_active &&
                            " (해지 완료)"}
                        </p>
                      ) : (
                        <p className="mb-3 text-sm text-slate-500">
                          연결된 구독 서비스가 없습니다.
                        </p>
                      )}

                      <label
                        htmlFor={`subscription-${transaction.id}`}
                        className="mb-2 block text-sm font-semibold"
                      >
                        구독 서비스 연결
                      </label>

                      <select
                        id={`subscription-${transaction.id}`}
                        value={
                          transaction.subscription_id ?? ""
                        }
                        onChange={(event) =>
                          void handleLinkSubscription(
                            transaction.id,
                            event.target.value || null
                          )
                        }
                        disabled={
                          linkingId !== null ||
                          deletingId !== null ||
                          loading ||
                          subscriptions.length === 0
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-blue-500 disabled:bg-slate-100"
                      >
                        <option value="">
                          연결하지 않음
                        </option>

                        {subscriptions.map((subscription) => (
                          <option
                            key={subscription.id}
                            value={subscription.id}
                          >
                            {subscription.service_name} (
                            {formatAmount(
                              subscription.monthly_price
                            )}
                            /월)
                            {!subscription.is_active &&
                              " - 해지 완료"}
                          </option>
                        ))}
                      </select>

                      {linkingId === transaction.id && (
                        <p className="mt-2 text-sm text-blue-600">
                          구독 연결 정보를 저장하는 중...
                        </p>
                      )}

                      {subscriptions.length === 0 && (
                        <p className="mt-3 text-sm text-amber-700">
                          등록된 구독이 없습니다.
                          먼저 대시보드에서 구독 서비스를
                          등록해주세요.
                        </p>
                      )}

                      <p className="mt-3 text-xs leading-5 text-slate-400">
                        구독 연결을 변경해도 과거 결제 기록은
                        삭제되지 않습니다.
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <p className="mt-5 text-center text-xs leading-5 text-slate-500">
          전체 결제 금액은 저장된 결제 내역의 합계입니다.
          대시보드의 월 구독료 합계와는 다를 수 있습니다.
        </p>
      </div>
    </main>
  );
}
