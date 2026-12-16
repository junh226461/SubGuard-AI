
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

import {
  getSubscriptions,
  type Subscription,
} from "../../lib/subscriptions";

import {
  getSurveys,
  saveSurvey,
  type Survey,
} from "../../lib/surveys";

type SurveyForm = {
  usage_count: string;
  usage_level: string;
  answer: string;
};

const initialForm: SurveyForm = {
  usage_count: "",
  usage_level: "",
  answer: "",
};

export default function SurveyPage() {
  const router = useRouter();

  const [authLoading, setAuthLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [subscriptions, setSubscriptions] =
    useState<Subscription[]>([]);

  const [surveys, setSurveys] = useState<Survey[]>([]);

  const [forms, setForms] = useState<
    Record<string, SurveyForm>
  >({});

  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // 로그인 확인 및 데이터 조회
  useEffect(() => {
    const supabase = createClient();
    let active = true;

    const initialize = async () => {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (!active) return;

        if (error || !data.user) {
          router.replace("/login");
          return;
        }

        setAuthLoading(false);

        const [subscriptionList, surveyList] =
          await Promise.all([
            getSubscriptions(),
            getSurveys(),
          ]);

        if (!active) return;

        setSubscriptions(subscriptionList);
        setSurveys(surveyList);

        // 각 구독의 가장 최근 설문 정보를 입력창에 반영
        const initialForms: Record<string, SurveyForm> = {};

        subscriptionList.forEach((subscription) => {
          const latestSurvey = surveyList
            .filter(
              (survey) =>
                survey.subscription_id === subscription.id
            )
            .sort(
              (a, b) =>
                new Date(b.created_at).getTime() -
                new Date(a.created_at).getTime()
            )[0];

          initialForms[subscription.id] = latestSurvey
            ? {
                usage_count: String(
                  latestSurvey.usage_count
                ),
                usage_level: latestSurvey.usage_level,
                answer: latestSurvey.answer,
              }
            : { ...initialForm };
        });

        setForms(initialForms);
      } catch (error) {
        if (!active) return;

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "사용량 진단 정보를 불러오지 못했습니다."
        );
      } finally {
        if (active) {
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
  }, [router]);

  // 입력값 변경
  const updateForm = (
    subscriptionId: string,
    field: keyof SurveyForm,
    value: string
  ) => {
    setForms((previous) => ({
      ...previous,
      [subscriptionId]: {
        ...(previous[subscriptionId] ?? initialForm),
        [field]: value,
      },
    }));
  };

  // 설문 저장
  const handleSave = async (subscriptionId: string) => {
    if (savingId || loading) return;

    // 활성 구독인지 확인
    const targetSubscription = subscriptions.find(
      (subscription) =>
        subscription.id === subscriptionId &&
        subscription.is_active
    );

    if (!targetSubscription) {
      setErrorMessage(
        "해지 완료된 구독은 사용량 진단을 저장할 수 없습니다."
      );
      return;
    }

    const form = forms[subscriptionId];

    if (!form) return;

    const usageCount = Number(form.usage_count);

    if (
      form.usage_count.trim() === "" ||
      !Number.isSafeInteger(usageCount) ||
      usageCount < 0
    ) {
      setErrorMessage(
        "최근 30일 이용 횟수를 올바르게 입력해주세요."
      );
      return;
    }

    if (!form.usage_level) {
      setErrorMessage(
        "서비스 필요성을 선택해주세요."
      );
      return;
    }

    if (!form.answer) {
      setErrorMessage(
        "향후 이용 계획을 선택해주세요."
      );
      return;
    }

    setSavingId(subscriptionId);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      // 저장 직전에 최신 구독 상태 확인
      const latestSubscriptions = await getSubscriptions();

      const stillActive = latestSubscriptions.some(
        (subscription) =>
          subscription.id === subscriptionId &&
          subscription.is_active
      );

      if (!stillActive) {
        setSubscriptions(latestSubscriptions);

        throw new Error(
          "해당 구독이 해지 완료 상태로 변경되었습니다. " +
          "활성 구독만 사용량 진단을 저장할 수 있습니다."
        );
      }

      const savedSurvey = await saveSurvey({
        subscription_id: subscriptionId,
        usage_count: usageCount,
        usage_level: form.usage_level,
        answer: form.answer,
      });

      setSurveys((previous) => [
        savedSurvey,
        ...previous,
      ]);

      setSuccessMessage(
  `${targetSubscription.service_name} 사용량 진단이 저장되었습니다. AI Agent를 다시 실행하면 최신 사용량 정보가 최적화 전략에 반영됩니다.`
);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "설문 저장에 실패했습니다."
      );
    } finally {
      setSavingId(null);
    }
  };

  const formatPrice = (price: number) =>
    price.toLocaleString("ko-KR") + "원";

  // STEP 13-2: 활성 구독과 해지 구독 구분
  const activeSubscriptions = subscriptions.filter(
    (subscription) => subscription.is_active
  );

  const canceledSubscriptions = subscriptions.filter(
    (subscription) => !subscription.is_active
  );

  // 구독별 가장 최근 설문 조회
  const getLatestSurvey = (
    subscriptionId: string
  ): Survey | undefined => {
    return surveys
      .filter(
        (survey) =>
          survey.subscription_id === subscriptionId
      )
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() -
          new Date(a.created_at).getTime()
      )[0];
  };

  // 활성 구독 중 설문 완료된 개수
  const completedCount = activeSubscriptions.filter(
    (subscription) =>
      surveys.some(
        (survey) =>
          survey.subscription_id === subscription.id
      )
  ).length;

  // 활성 구독 개수
  const activeCount = activeSubscriptions.length;

  // 진행률
  const progressPercent =
    activeCount === 0
      ? 0
      : Math.round((completedCount / activeCount) * 100);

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
      <div className="mx-auto max-w-4xl">

        {/* 상단 */}
        <div className="mb-8">
          <Link
            href="/"
            className="text-sm font-semibold text-blue-600 hover:underline"
          >
            ← 대시보드로 돌아가기
          </Link>

          <h1 className="mt-6 text-3xl font-bold">
            구독 서비스 사용량 진단
          </h1>

          <p className="mt-3 text-slate-500">
            현재 활성화된 구독 서비스의 사용량을 입력하면
            Gemini AI가 구독 유지 및 해지 여부를
            분석할 수 있습니다.
          </p>
        </div>

        {/* 진행 상황 */}
        <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold">
              사용량 진단 진행 상황
            </h2>

            <span className="font-bold text-blue-600">
              {loading
                ? "..."
                : `${completedCount}/${activeCount}`}
            </span>
          </div>

          <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{
                width: loading
                  ? "0%"
                  : `${progressPercent}%`,
              }}
            />
          </div>

          <p className="mt-3 text-sm text-slate-500">
            활성 구독 {loading ? "..." : activeCount}개 중{" "}
            {loading ? "..." : completedCount}개 진단 완료
          </p>

          {!loading && canceledSubscriptions.length > 0 && (
            <p className="mt-2 text-xs text-slate-400">
              해지 완료 구독 {canceledSubscriptions.length}개는
              사용량 진단 대상에서 제외되었습니다.
            </p>
          )}
        </section>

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
            className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5"
          >
            <p className="font-bold text-emerald-700">
              ✓ 사용량 진단 저장 완료
            </p>

            <p className="mt-2 text-sm leading-6 text-emerald-700">
              {successMessage}
            </p>

            <div className="mt-5 rounded-2xl bg-slate-950 p-5 text-white">

              <p className="text-xs font-bold tracking-widest text-violet-400">
                SUBGUARD AI 2.0
              </p>

              <h3 className="mt-3 text-lg font-bold">
                🤖 Agentic AI 재분석
              </h3>

              <p className="mt-3 text-sm leading-6 text-slate-300">
                변경된 사용량과 서비스 필요성,
                향후 이용 계획을 반영하여
                새로운 구독 최적화 전략을 수립합니다.
              </p>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {[
                  "최신 사용량 데이터 반영",
                  "서비스 가치 점수 재계산",
                  "목표 예산 기반 최적화",
                  "독립적인 목표 달성 검증",
                ].map((item) => (
                  <div
                    key={item}
                    className="rounded-xl bg-slate-800 p-3 text-xs text-slate-300"
                  >
                    ✓ {item}
                  </div>
                ))}
              </div>

              <Link
                href="/agent"
                className="mt-5 block rounded-xl bg-violet-600 px-5 py-3 text-center text-sm font-bold text-white transition hover:bg-violet-500"
              >
                최신 데이터로 AI 재분석하기 →
              </Link>

              <p className="mt-3 text-center text-xs text-slate-400">
                AI Agent 페이지에서 목표를 설정하고
                분석을 실행할 수 있습니다.
              </p>

            </div>
          </div>
        )}


        {/* 설문 목록 */}
        {loading ? (
          <section className="rounded-2xl bg-white p-10 text-center text-slate-500">
            구독 목록과 설문을 불러오는 중입니다...
          </section>
        ) : subscriptions.length === 0 ? (
          // 구독 자체가 없는 경우
          <section className="rounded-2xl bg-white p-10 text-center">
            <div className="text-5xl">📦</div>

            <h2 className="mt-5 text-xl font-bold">
              등록된 구독 서비스가 없습니다.
            </h2>

            <p className="mt-3 text-slate-500">
              대시보드에서 먼저 구독 서비스를 등록해주세요.
            </p>

            <Link
              href="/"
              className="mt-6 inline-block rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
            >
              구독 등록하러 가기
            </Link>
          </section>
        ) : activeSubscriptions.length === 0 ? (
          // 구독은 있지만 모두 해지된 경우
          <section className="rounded-2xl bg-white p-10 text-center">
            <div className="text-5xl">✅</div>

            <h2 className="mt-5 text-xl font-bold">
              현재 활성화된 구독이 없습니다.
            </h2>

            <p className="mt-3 text-slate-500">
              모든 구독이 해지 완료 상태이므로
              사용량 진단 대상이 없습니다.
            </p>

            <p className="mt-2 text-sm text-slate-400">
              기존에 작성한 설문 기록은
              삭제되지 않고 보관됩니다.
            </p>

            <Link
              href="/"
              className="mt-6 inline-block rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
            >
              대시보드로 돌아가기
            </Link>
          </section>
        ) : (
          <div className="space-y-6">
            {activeSubscriptions.map((subscription) => {
              const form =
                forms[subscription.id] ?? initialForm;

              const latestSurvey =
                getLatestSurvey(subscription.id);

              return (
                <section
                  key={subscription.id}
                  className="rounded-2xl bg-white p-6 shadow-sm md:p-8"
                >
                  {/* 서비스 정보 */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold">
                        {subscription.service_name}
                      </h2>

                      <p className="mt-2 text-sm text-slate-500">
                        월 구독료:{" "}
                        {formatPrice(
                          subscription.monthly_price
                        )}
                      </p>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        latestSurvey
                          ? "bg-green-100 text-green-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {latestSurvey
                        ? "진단 완료"
                        : "진단 필요"}
                    </span>
                  </div>

                  <div className="mt-6 space-y-5">

                    {/* 최근 30일 이용 횟수 */}
                    <div>
                      <label
                        htmlFor={`usage-${subscription.id}`}
                        className="mb-2 block text-sm font-semibold"
                      >
                        최근 30일 동안 몇 번 이용했나요?
                      </label>

                      <input
                        id={`usage-${subscription.id}`}
                        type="number"
                        min="0"
                        step="1"
                        value={form.usage_count}
                        onChange={(event) =>
                          updateForm(
                            subscription.id,
                            "usage_count",
                            event.target.value
                          )
                        }
                        disabled={savingId !== null}
                        placeholder="예: 2"
                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-blue-500 disabled:bg-slate-100"
                      />
                    </div>

                    {/* 서비스 필요성 */}
                    <div>
                      <label
                        htmlFor={`level-${subscription.id}`}
                        className="mb-2 block text-sm font-semibold"
                      >
                        이 서비스가 얼마나 필요한가요?
                      </label>

                      <select
                        id={`level-${subscription.id}`}
                        value={form.usage_level}
                        onChange={(event) =>
                          updateForm(
                            subscription.id,
                            "usage_level",
                            event.target.value
                          )
                        }
                        disabled={savingId !== null}
                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-blue-500 disabled:bg-slate-100"
                      >
                        <option value="">
                          선택해주세요
                        </option>
                        <option value="매우 필요">
                          매우 필요
                        </option>
                        <option value="필요">
                          필요
                        </option>
                        <option value="보통">
                          보통
                        </option>
                        <option value="별로 필요하지 않음">
                          별로 필요하지 않음
                        </option>
                        <option value="전혀 필요하지 않음">
                          전혀 필요하지 않음
                        </option>
                      </select>
                    </div>

                    {/* 향후 이용 계획 */}
                    <div>
                      <label
                        htmlFor={`answer-${subscription.id}`}
                        className="mb-2 block text-sm font-semibold"
                      >
                        앞으로도 계속 이용할 계획인가요?
                      </label>

                      <select
                        id={`answer-${subscription.id}`}
                        value={form.answer}
                        onChange={(event) =>
                          updateForm(
                            subscription.id,
                            "answer",
                            event.target.value
                          )
                        }
                        disabled={savingId !== null}
                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-blue-500 disabled:bg-slate-100"
                      >
                        <option value="">
                          선택해주세요
                        </option>
                        <option value="계속 이용">
                          계속 이용
                        </option>
                        <option value="잘 모르겠음">
                          잘 모르겠음
                        </option>
                        <option value="해지 고려">
                          해지 고려
                        </option>
                      </select>
                    </div>
                  </div>

                  {/* 저장 버튼 */}
                  <button
                    type="button"
                    onClick={() =>
                      void handleSave(subscription.id)
                    }
                    disabled={savingId !== null}
                    className="mt-6 w-full rounded-xl bg-blue-600 px-6 py-4 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {savingId === subscription.id
                      ? "설문 저장 중..."
                      : latestSurvey
                      ? "진단 다시 저장하기"
                      : "사용량 진단 저장하기"}
                  </button>

                  {latestSurvey && (
                    <p className="mt-3 text-center text-xs text-slate-500">
                      마지막 진단:{" "}
                      {new Date(
                        latestSurvey.created_at
                      ).toLocaleString("ko-KR")}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {/* 하단 안내 */}
        {!loading && subscriptions.length > 0 && (
          <p className="mt-6 text-center text-xs leading-6 text-slate-500">
            사용량 진단은 활성 구독을 대상으로 진행됩니다.
            해지 완료된 구독의 기존 설문 기록은
            삭제되지 않습니다.
          </p>
        )}
      </div>
    </main>
  );
}
