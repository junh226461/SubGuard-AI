
"use client";

import { useState } from "react";
import Link from "next/link";

import {
  getSubscriptions,
  addSubscription,
  deleteSubscription,
  type Subscription,
} from "../../lib/subscriptions";

export default function TestDBPage() {
  const [subscriptions, setSubscriptions] =
    useState<Subscription[]>([]);

  const [serviceName, setServiceName] = useState("");
  const [monthlyPrice, setMonthlyPrice] = useState("");

  const [message, setMessage] = useState(
    "구독 목록 불러오기 버튼을 눌러주세요."
  );

  const [loading, setLoading] = useState(false);

  const loadSubscriptions = async () => {
    setLoading(true);

    try {
      const data = await getSubscriptions();
      setSubscriptions(data);

      setMessage(
        `구독 목록 조회 성공! ${data.length}개의 구독이 있습니다.`
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "조회 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async () => {
    setLoading(true);

    try {
      const price = Number(monthlyPrice);

      await addSubscription(serviceName, price);

      setServiceName("");
      setMonthlyPrice("");

      await loadSubscriptions();

      setMessage("구독 정보가 Supabase에 저장되었습니다.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "추가 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("이 구독을 삭제하시겠습니까?")) {
      return;
    }

    setLoading(true);

    try {
      await deleteSubscription(id);
      await loadSubscriptions();

      setMessage("구독 정보가 삭제되었습니다.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "삭제 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-8 shadow-md">
        <h1 className="text-2xl font-bold">
          SubGuard AI
        </h1>

        <h2 className="mt-2 text-lg text-slate-600">
          Supabase 구독 데이터 테스트
        </h2>

        <p className="mt-5 rounded-lg bg-blue-50 p-4 text-sm text-blue-800">
          {message}
        </p>

        <button
          onClick={loadSubscriptions}
          disabled={loading}
          className="mt-6 rounded-lg bg-slate-800 px-5 py-3 text-white disabled:opacity-50"
        >
          구독 목록 불러오기
        </button>

        <div className="mt-8 space-y-3 rounded-xl bg-slate-50 p-5">
          <h3 className="font-bold">
            새로운 구독 추가
          </h3>

          <input
            type="text"
            placeholder="서비스명 (예: Netflix)"
            value={serviceName}
            onChange={(e) => setServiceName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white p-3"
          />

          <input
            type="number"
            min="1"
            step="1"
            placeholder="월 구독료 (예: 17000)"
            value={monthlyPrice}
            onChange={(e) => setMonthlyPrice(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white p-3"
          />

          <button
            onClick={handleAdd}
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
          >
            구독 저장
          </button>
        </div>

        <div className="mt-8">
          <h3 className="mb-4 text-lg font-bold">
            저장된 구독 목록
          </h3>

          <div className="space-y-3">
            {subscriptions.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"
              >
                <div>
                  <p className="font-semibold">
                    {item.service_name}
                  </p>

                  <p className="text-sm text-slate-500">
                    월 {item.monthly_price.toLocaleString()}원
                  </p>
                </div>

                <button
                  onClick={() => handleDelete(item.id)}
                  disabled={loading}
                  className="text-sm font-semibold text-red-600 disabled:opacity-50"
                >
                  삭제
                </button>
              </div>
            ))}

            {subscriptions.length === 0 && (
              <p className="text-sm text-slate-500">
                표시할 구독 정보가 없습니다.
              </p>
            )}
          </div>
        </div>

        <Link
          href="/"
          className="mt-8 block text-center text-sm font-semibold text-blue-600"
        >
          대시보드로 돌아가기
        </Link>
      </div>
    </main>
  );
}
