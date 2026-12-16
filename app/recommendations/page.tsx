
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { getCancellationUrl } from "../../lib/cancellation";

import {
  saveAnalysisHistory,
  getAnalysisHistory,
  deleteAnalysisHistory,
  type AnalysisHistory,
  type AnalysisResult,
  type RecommendationStatus,
} from "../../lib/aiAnalysisHistory";

// 금액 표시
const formatPrice = (price: number) =>
  new Intl.NumberFormat("ko-KR").format(price) + "원";

// 날짜 표시
const formatDate = (date: string) =>
  new Date(date).toLocaleString("ko-KR");

// 추천 상태 표시
const getStatusLabel = (status: RecommendationStatus) => {
  switch (status) {
    case "keep":
      return "유지 추천";
    case "review":
      return "재검토 추천";
    case "cancel":
      return "해지 검토";
  }
};

const getStatusColor = (status: RecommendationStatus) => {
  switch (status) {
    case "keep":
      return "bg-green-100 text-green-700";
    case "review":
      return "bg-amber-100 text-amber-700";
    case "cancel":
      return "bg-red-100 text-red-700";
  }
};

const getStatusIcon = (status: RecommendationStatus) => {
  switch (status) {
    case "keep":
      return "✅";
    case "review":
      return "🔎";
    case "cancel":
      return "💡";
  }
};

export default function RecommendationsPage() {
  const router = useRouter();

  const [authLoading, setAuthLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);

  const [deletingId, setDeletingId] =
    useState<string | null>(null);

  const [result, setResult] =
    useState<AnalysisResult | null>(null);

  const [histories, setHistories] =
    useState<AnalysisHistory[]>([]);

  const [selectedHistoryId, setSelectedHistoryId] =
    useState<string | null>(null);

  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [warningMessage, setWarningMessage] = useState("");

  // 이전 분석 기록 조회
  const loadHistories = useCallback(async () => {
    setHistoryLoading(true);

    try {
      const historyList = await getAnalysisHistory();

      setHistories(historyList);

      if (historyList.length > 0) {
        setResult(historyList[0]);
        setSelectedHistoryId(historyList[0].id);
      } else {
        setResult(null);
        setSelectedHistoryId(null);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "분석 기록을 불러오지 못했습니다."
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // 로그인 확인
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
        await loadHistories();
      } catch {
        if (active) {
          router.replace("/login");
        }
      }
    };

    void initialize();

    const { data: listener } =
      supabase.auth.onAuthStateChange((_event, session) => {
        if (!session) {
          router.replace("/login");
        }
      });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [router, loadHistories]);

  // Gemini AI 분석 시작
  const handleAnalyze = async () => {
    if (analyzing || deletingId !== null) return;

    setAnalyzing(true);
    setErrorMessage("");
    setSuccessMessage("");
    setWarningMessage("");

    try {
      const supabase = createClient();

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error(
          "로그인 세션이 만료되었습니다. 다시 로그인해주세요."
        );
      }

      const response = await fetch(
        "/api/analyze-subscriptions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "AI 구독 분석에 실패했습니다."
        );
      }

      if (
        !data.result ||
        !Array.isArray(data.result.recommendations)
      ) {
        throw new Error(
          "AI 분석 결과 형식이 올바르지 않습니다."
        );
      }

      const analysisResult = data.result as AnalysisResult;

      // AI 분석 결과를 먼저 표시
      setResult(analysisResult);
      setSelectedHistoryId(null);

      // Supabase에 자동 저장
      try {
        const savedHistory = await saveAnalysisHistory(
          analysisResult
        );

        setHistories((previous) => [
          savedHistory,
          ...previous,
        ]);

        setSelectedHistoryId(savedHistory.id);

        setSuccessMessage(
          "AI 분석이 완료되었고 결과가 자동 저장되었습니다."
        );
      } catch (saveError) {
        setWarningMessage(
          saveError instanceof Error
            ? saveError.message
            : "AI 분석 결과 저장에 실패했습니다."
        );
      }
    } catch (error) {
      console.error("AI 구독 분석 오류:", error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "AI 분석 중 오류가 발생했습니다."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  // 이전 기록 선택
  const handleSelectHistory = (history: AnalysisHistory) => {
    setResult(history);
    setSelectedHistoryId(history.id);

    setErrorMessage("");
    setSuccessMessage("");
    setWarningMessage("");
  };

  // 분석 기록 삭제
  const handleDeleteHistory = async (
    history: AnalysisHistory
  ) => {
    if (analyzing || deletingId !== null) return;

    const confirmed = window.confirm(
      "선택한 AI 분석 기록을 삭제하시겠습니까?\n" +
        "삭제한 기록은 복구할 수 없습니다."
    );

    if (!confirmed) return;

    setDeletingId(history.id);
    setErrorMessage("");
    setSuccessMessage("");
    setWarningMessage("");

    try {
      await deleteAnalysisHistory(history.id);

      const remaining = histories.filter(
        (item) => item.id !== history.id
      );

      setHistories(remaining);

      if (selectedHistoryId === history.id) {
        if (remaining.length > 0) {
          setResult(remaining[0]);
          setSelectedHistoryId(remaining[0].id);
        } else {
          setResult(null);
          setSelectedHistoryId(null);
        }
      }

      setSuccessMessage(
        "AI 분석 기록이 삭제되었습니다."
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "분석 기록 삭제에 실패했습니다."
      );
    } finally {
      setDeletingId(null);
    }
  };

  // 구독 해지 페이지 열기
  const handleOpenCancellation = (
    serviceName: string,
    url: string
  ) => {
    const confirmed = window.confirm(
      `${serviceName}의 구독 관리 페이지로 이동하시겠습니까?\n\n` +
        "외부 서비스에서 직접 해지해야 합니다.\n" +
        "SubGuard AI는 자동으로 구독을 해지하지 않습니다."
    );

    if (!confirmed) return;

    // 외부 링크는 새 탭으로 열기
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // 추천 상태별 개수
  const keepCount =
    result?.recommendations.filter(
      (item) => item.status === "keep"
    ).length ?? 0;

  const reviewCount =
    result?.recommendations.filter(
      (item) => item.status === "review"
    ).length ?? 0;

  const cancelCount =
    result?.recommendations.filter(
      (item) => item.status === "cancel"
    ).length ?? 0;

  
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

        {/* 페이지 상단 */}

        <header className="mb-8">
          <Link
            href="/"
            className="text-sm font-semibold text-blue-600 hover:underline"
          >
            ← 대시보드로 돌아가기
          </Link>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">
                🤖 AI 구독 추천
              </h1>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                Gemini AI가 구독료, 결제 내역,
                사용량 설문을 종합적으로 분석합니다.
              </p>
            </div>

            <span className="rounded-full bg-violet-100 px-4 py-2 text-sm font-semibold text-violet-700">
              SubGuard AI 2.0
            </span>
          </div>
        </header>

        {/* Agentic AI 심층 분석 안내 */}

        <section className="mb-8 rounded-3xl bg-slate-950 p-6 text-white shadow-lg md:p-8">

          <p className="text-xs font-bold tracking-widest text-violet-400">
            SUBGUARD AI 2.0
          </p>

          <h2 className="mt-3 text-2xl font-bold md:text-3xl">
            🤖 Agentic AI 심층 분석
          </h2>

          <p className="mt-3 text-sm leading-7 text-slate-300">
            기존 AI 추천을 넘어 사용자의 목표 예산과
            필수 유지 서비스를 고려한 최적화 전략을
            자율적으로 수립합니다.
          </p>

          {/* Agentic AI 주요 기능 */}

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">

            {[
              {
                icon: "🎯",
                title: "목표 기반 분석",
                description:
                  "사용자가 설정한 목표와 예산 반영",
              },
              {
                icon: "📊",
                title: "구독료 최적화",
                description:
                  "동적 계획법 기반 최적 구독 조합 탐색",
              },
              {
                icon: "✅",
                title: "독립적인 목표 검증",
                description:
                  "최적화 결과의 목표 달성 여부 검증",
              },
              {
                icon: "🔄",
                title: "자율적인 전략 재수립",
                description:
                  "목표 달성이 불가능할 때 대안 제시",
              },
              {
                icon: "🧠",
                title: "장기 기억 및 피드백",
                description:
                  "과거 분석 경험과 사용자 선호도 활용",
              },
              {
                icon: "👤",
                title: "사용자 의사결정",
                description:
                  "최종 전략에 대한 사용자 승인 및 거절",
              },
            ].map((feature) => (
              <div
                key={feature.title}
                className="rounded-2xl border border-slate-700 bg-slate-800 p-4"
              >
                <div className="text-2xl">
                  {feature.icon}
                </div>

                <h3 className="mt-3 text-sm font-bold">
                  {feature.title}
                </h3>

                <p className="mt-2 text-xs leading-6 text-slate-400">
                  {feature.description}
                </p>
              </div>
            ))}

          </div>

          {/* Agentic AI 페이지 이동 */}

          <div className="mt-6 grid gap-3 sm:grid-cols-2">

            <Link
              href="/agent"
              className="rounded-xl bg-violet-600 px-5 py-4 text-center text-sm font-bold text-white transition hover:bg-violet-500"
            >
              Agentic AI 심층 분석 시작하기 →
            </Link>

            <Link
              href="/agent/history"
              className="rounded-xl border border-slate-700 bg-slate-800 px-5 py-4 text-center text-sm font-semibold text-slate-200 transition hover:bg-slate-700"
            >
              Agent 실행 이력 확인하기 →
            </Link>

          </div>

          <p className="mt-5 text-xs leading-6 text-slate-400">
            아래에서는 기존 사용량 설문 기반의
            기본 Gemini AI 추천 기능을 이용할 수 있습니다.
          </p>

        </section>

        {/* 기존 기본 AI 추천 기능 구분 */}

        <div className="mb-6 border-l-4 border-blue-500 pl-4">

          <h2 className="text-xl font-bold text-slate-900">
            기본 AI 추천 분석
          </h2>

          <p className="mt-2 text-sm text-slate-500">
            사용량 설문을 기반으로 구독 서비스별
            유지 및 해지 검토 의견을 제공합니다.
          </p>

        </div>

      

        {/* AI 분석 실행 */}
        <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="max-w-xl">
              <h2 className="text-xl font-bold">
                내 구독 서비스 AI 분석
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                등록된 구독 서비스와 최근 사용량,
                연결된 결제 내역을 바탕으로
                유지 및 해지 검토 여부를 추천합니다.
              </p>

              <p className="mt-3 text-xs text-slate-400">
                사용량 설문을 작성한 구독 서비스만
                AI 분석에 포함됩니다.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={
                analyzing ||
                historyLoading ||
                deletingId !== null
              }
              className="w-full rounded-xl bg-blue-600 px-6 py-4 font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {analyzing
                ? "AI 분석 중..."
                : result
                ? "✨ AI 다시 분석하기"
                : "✨ AI 분석 시작"}
            </button>
          </div>

          {analyzing && (
            <div
              role="status"
              className="mt-6 rounded-xl bg-blue-50 p-5"
            >
              <div className="flex items-center gap-3">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />

                <div>
                  <p className="font-semibold text-blue-800">
                    Gemini AI가 구독을 분석하고 있습니다.
                  </p>

                  <p className="mt-1 text-sm text-blue-600">
                    분석이 완료되면 결과를 자동 저장합니다.
                    잠시 기다려주세요.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 오류 메시지 */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-5"
          >
            <p className="font-semibold text-red-700">
              오류가 발생했습니다.
            </p>

            <p className="mt-2 text-sm text-red-600">
              {errorMessage}
            </p>
          </div>
        )}

        {/* 성공 메시지 */}
        {successMessage && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-green-200 bg-green-50 p-5 text-sm font-semibold text-green-800"
          >
            ✅ {successMessage}
          </div>
        )}

        {/* 저장 실패 안내 */}
        {warningMessage && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5"
          >
            <p className="font-semibold text-amber-800">
              AI 분석은 성공했지만 기록 저장에 실패했습니다.
            </p>

            <p className="mt-2 text-sm text-amber-700">
              {warningMessage}
            </p>
          </div>
        )}

        {/* 이전 AI 분석 기록 */}
        <section className="mb-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">
                🕒 이전 AI 분석 기록
              </h2>

              <p className="mt-2 text-sm text-slate-500">
                저장된 분석 기록을 선택하면
                Gemini API를 다시 호출하지 않고
                결과를 확인할 수 있습니다.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadHistories()}
              disabled={
                historyLoading ||
                analyzing ||
                deletingId !== null
              }
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
            >
              기록 새로고침
            </button>
          </div>

          {historyLoading ? (
            <p className="py-8 text-center text-slate-500">
              분석 기록을 불러오는 중입니다...
            </p>
          ) : histories.length === 0 ? (
            <div className="rounded-xl bg-slate-50 p-6 text-center">
              <p className="font-semibold">
                아직 저장된 AI 분석 기록이 없습니다.
              </p>

              <p className="mt-2 text-sm text-slate-500">
                AI 분석을 실행하면 결과가 자동 저장됩니다.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {histories.map((history) => {
                const isSelected =
                  selectedHistoryId === history.id;

                return (
                  <div
                    key={history.id}
                    className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 ${
                      isSelected
                        ? "border-blue-400 bg-blue-50"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div>
                      <p className="font-semibold">
                        {formatDate(history.created_at)}
                      </p>

                      <p className="mt-2 text-sm text-slate-500">
                        분석 {history.analyzed_count}개 ·
                        월 예상 절약액{" "}
                        {formatPrice(
                          history.total_monthly_savings
                        )}
                      </p>

                      {isSelected && (
                        <p className="mt-2 text-xs font-semibold text-blue-600">
                          현재 표시 중인 분석 기록
                        </p>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleSelectHistory(history)
                        }
                        disabled={
                          analyzing ||
                          deletingId !== null
                        }
                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        결과 보기
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleDeleteHistory(history)
                        }
                        disabled={
                          analyzing ||
                          deletingId !== null
                        }
                        className="rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50"
                      >
                        {deletingId === history.id
                          ? "삭제 중..."
                          : "삭제"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 분석 결과가 없을 때 */}
        {!result && !analyzing && !historyLoading && (
          <section className="rounded-2xl bg-white p-6 shadow-sm md:p-8">
            <div className="mb-5 text-4xl">📊</div>

            <h2 className="text-xl font-bold">
              AI 분석을 시작해보세요.
            </h2>

            <p className="mt-3 text-sm leading-7 text-slate-500">
              AI 분석 시작 버튼을 누르면
              Gemini가 등록된 구독 서비스를 분석하고,
              결과를 Supabase에 자동 저장합니다.
            </p>

            <Link
              href="/survey"
              className="mt-5 inline-block rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              사용량 진단하러 가기
            </Link>
          </section>
        )}

        {/* AI 분석 결과 */}
        {result && (
          <>
            {/* 분석 완료 정보 */}
            <section className="mb-6 rounded-2xl border border-green-200 bg-green-50 p-5">
              <h2 className="font-bold text-green-800">
                ✅ AI 구독 분석 결과
              </h2>

              <p className="mt-2 text-sm text-green-700">
                총 {result.analyzed_count}개의
                구독 서비스를 분석했습니다.
              </p>

              {selectedHistoryId && (
                <p className="mt-2 text-xs text-green-700">
                  저장된 분석 기록을 표시하고 있습니다.
                </p>
              )}

              {result.skipped_count > 0 && (
                <p className="mt-2 text-sm text-amber-800">
                  사용량 설문이 없는 구독 서비스{" "}
                  {result.skipped_count}개는
                  분석에서 제외되었습니다.
                </p>
              )}
            </section>

            {/* 예상 절약액 */}
            <section className="mb-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl bg-white p-6 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">
                  월 예상 절약 가능 금액
                </p>

                <h2 className="mt-4 text-3xl font-bold text-blue-600">
                  {formatPrice(
                    result.total_monthly_savings
                  )}
                </h2>

                <p className="mt-3 text-sm text-slate-400">
                  해지 검토 구독의 월 구독료 합계
                </p>
              </div>

              <div className="rounded-2xl bg-white p-6 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">
                  연간 예상 절약 가능 금액
                </p>

                <h2 className="mt-4 text-3xl font-bold text-green-600">
                  {formatPrice(
                    result.total_yearly_savings
                  )}
                </h2>

                <p className="mt-3 text-sm text-slate-400">
                  월 예상 절약액 × 12개월
                </p>
              </div>
            </section>

            {/* 추천 상태 요약 */}
            <section className="mb-6 grid grid-cols-3 gap-3">
              <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
                <p className="text-sm font-semibold text-green-700">
                  유지 추천
                </p>

                <p className="mt-3 text-2xl font-bold">
                  {keepCount}
                  <span className="ml-1 text-sm font-normal text-slate-500">
                    개
                  </span>
                </p>
              </div>

              <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
                <p className="text-sm font-semibold text-amber-700">
                  재검토
                </p>

                <p className="mt-3 text-2xl font-bold">
                  {reviewCount}
                  <span className="ml-1 text-sm font-normal text-slate-500">
                    개
                  </span>
                </p>
              </div>

              <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
                <p className="text-sm font-semibold text-red-700">
                  해지 검토
                </p>

                <p className="mt-3 text-2xl font-bold">
                  {cancelCount}
                  <span className="ml-1 text-sm font-normal text-slate-500">
                    개
                  </span>
                </p>
              </div>
            </section>

            {/* 구독별 AI 추천 */}
            <section className="rounded-2xl bg-white p-6 shadow-sm md:p-8">
              <div className="mb-6">
                <h2 className="text-xl font-bold">
                  구독 서비스별 AI 추천
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  사용량과 구독료를 종합적으로
                  분석한 결과입니다.
                </p>
              </div>

              <div className="space-y-5">
                {result.recommendations.map(
                  (recommendation) => {
                    // 서비스별 해지 안내 URL 확인
                    const cancellationUrl =
                      getCancellationUrl(
                        recommendation.service_name
                      );

                    const canReviewCancellation =
                      recommendation.status === "review" ||
                      recommendation.status === "cancel";

                    return (
                      <article
                        key={recommendation.subscription_id}
                        className="rounded-xl border border-slate-200 p-5"
                      >
                        {/* 서비스 정보 */}
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="text-lg font-bold">
                              {getStatusIcon(
                                recommendation.status
                              )}{" "}
                              {recommendation.service_name}
                            </h3>

                            <p className="mt-2 text-sm text-slate-500">
                              월 구독료:{" "}
                              {formatPrice(
                                recommendation.monthly_price
                              )}
                            </p>
                          </div>

                          <span
                            className={`rounded-full px-3 py-2 text-xs font-bold ${getStatusColor(
                              recommendation.status
                            )}`}
                          >
                            {getStatusLabel(
                              recommendation.status
                            )}
                          </span>
                        </div>

                        {/* AI 추천 이유 */}
                        <div className="mt-5 rounded-xl bg-slate-50 p-4">
                          <p className="text-sm font-bold text-slate-700">
                            🤖 Gemini AI 분석 의견
                          </p>

                          <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-600">
                            {recommendation.reason}
                          </p>
                        </div>

                        {/* 해지 검토 예상 절약액 */}
                        {recommendation.status === "cancel" && (
                          <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4">
                            <p className="text-sm font-semibold text-blue-800">
                              예상 절약 가능 금액
                            </p>

                            <div className="mt-3 flex flex-wrap gap-6">
                              <div>
                                <p className="text-xs text-blue-600">
                                  월간
                                </p>

                                <p className="mt-1 text-lg font-bold text-blue-800">
                                  {formatPrice(
                                    recommendation.monthly_savings
                                  )}
                                </p>
                              </div>

                              <div>
                                <p className="text-xs text-blue-600">
                                  연간
                                </p>

                                <p className="mt-1 text-lg font-bold text-blue-800">
                                  {formatPrice(
                                    recommendation.yearly_savings
                                  )}
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* 새 기능: 구독 해지 지원 */}
                        {canReviewCancellation ? (
                          <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
                            <div className="flex items-center gap-2">
                              <span className="text-xl">
                                🔗
                              </span>

                              <h4 className="font-bold">
                                구독 해지 지원
                              </h4>
                            </div>

                            <p className="mt-3 text-sm leading-6 text-slate-500">
                              AI 추천을 참고하여 구독을
                              계속 유지할지 직접 결정할 수 있습니다.
                              해지를 원한다면 서비스의 공식
                              구독 관리 페이지를 확인하세요.
                            </p>

                            {cancellationUrl ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenCancellation(
                                      recommendation.service_name,
                                      cancellationUrl
                                    )
                                  }
                                  className="mt-4 w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-700 sm:w-auto"
                                >
                                  🔗 구독 해지 페이지 열기 ↗
                                </button>

                                <p className="mt-3 text-xs leading-5 text-slate-400">
                                  외부 서비스 페이지가 새 탭으로 열립니다.
                                  실제 해지는 해당 서비스에서
                                  직접 진행해야 합니다.
                                </p>
                              </>
                            ) : (
                              <div className="mt-4 rounded-lg bg-amber-50 p-4">
                                <p className="text-sm font-semibold text-amber-800">
                                  공식 해지 페이지를 찾지 못했습니다.
                                </p>

                                <p className="mt-2 text-sm leading-6 text-amber-700">
                                  해당 서비스의 공식 웹사이트나
                                  앱에서 계정 설정 및 구독 관리
                                  메뉴를 확인해주세요.
                                </p>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="mt-5 rounded-xl border border-green-100 bg-green-50 p-4">
                            <p className="text-sm font-semibold text-green-800">
                              ✅ 현재는 유지 추천 서비스입니다.
                            </p>

                            <p className="mt-2 text-sm leading-6 text-green-700">
                              AI 분석 결과에 따라 현재 구독을
                              유지하는 것이 적절할 수 있습니다.
                              필요할 때 다시 분석해보세요.
                            </p>
                          </div>
                        )}
                      </article>
                    );
                  }
                )}
              </div>
            </section>

            {/* AI 추천 안내 */}
            <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm">
              <h3 className="font-bold">
                📌 AI 추천 결과 안내
              </h3>

              <p className="mt-3 text-sm leading-7 text-slate-500">
                AI 추천은 입력된 사용량 설문과
                구독 정보를 기반으로 생성된 참고 의견입니다.
                실제 서비스 해지는 자동으로 진행되지 않습니다.
              </p>

              <p className="mt-2 text-sm leading-7 text-slate-500">
                예상 절약액은 해지 검토 대상으로 분류된
                구독을 모두 해지하고 향후 12개월 동안
                동일한 구독료가 유지된다고 가정한 금액입니다.
                실제 절약액은 청구 주기와 해지 조건에 따라
                달라질 수 있습니다.
              </p>

              <p className="mt-2 text-sm leading-7 text-slate-500">
                구독 해지 페이지는 서비스 정책과
                결제 경로에 따라 달라질 수 있습니다.
                Apple App Store 또는 Google Play에서
                결제한 구독은 해당 스토어에서
                관리해야 할 수도 있습니다.
              </p>

              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href="/survey"
                  className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold hover:bg-slate-50"
                >
                  사용량 설문 수정
                </Link>

                <Link
                  href="/"
                  className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  대시보드로 돌아가기
                </Link>
              </div>
            </section>
          </>
        )}

        <footer className="mt-10 text-center text-sm text-slate-400">
          © 2026 SubGuard AI. University Project.
        </footer>
      </div>
    </main>
  );
}
