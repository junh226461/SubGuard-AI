
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";
import AgentOverview from "./components/AgentOverview";

import {
  getSubscriptions,
  addSubscription,
  deleteSubscription,
  updateSubscriptionStatus,
  type Subscription,
} from "../lib/subscriptions";

import {
  getLatestAnalysisHistory,
  type AnalysisHistory,
} from "../lib/aiAnalysisHistory";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("ko-KR").format(price);

const formatDate = (date: string) =>
  new Date(date).toLocaleString("ko-KR");

const getServiceIcon = (name: string) => {
  const lower = name.toLowerCase();

  if (lower.includes("netflix")) return "🎬";
  if (lower.includes("spotify")) return "🎵";
  if (lower.includes("youtube")) return "▶️";
  if (lower.includes("google")) return "☁️";
  if (lower.includes("adobe")) return "🎨";
  if (lower.includes("chatgpt")) return "🤖";
  if (lower.includes("disney")) return "🏰";

  return "📦";
};

const getServiceCategory = (name: string) => {
  const lower = name.toLowerCase();

  if (
    lower.includes("netflix") ||
    lower.includes("disney") ||
    lower.includes("youtube")
  ) {
    return "OTT / 영상";
  }

  if (lower.includes("spotify")) return "음악";
  if (lower.includes("google")) return "클라우드";
  if (lower.includes("adobe")) return "디자인";
  if (lower.includes("chatgpt")) return "AI";

  return "기타";
};

// 사이드바 메뉴
// SMS 알림 설정 추가
const menus = [
  "대시보드",
  "구독 관리",
  "결제내역 분석",
  "결제 내역 관리",
  "사용량 진단",
  "AI 추천",
  "AI Agent",
  "SMS 알림 설정",
];

export default function Home() {
  const router = useRouter();

  const [authLoading, setAuthLoading] = useState(true);
  const [userEmail, setUserEmail] = useState("");

  const [subscriptions, setSubscriptions] =
    useState<Subscription[]>([]);

  const [dataLoading, setDataLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [latestAnalysis, setLatestAnalysis] =
    useState<AnalysisHistory | null>(null);

  const [analysisLoading, setAnalysisLoading] =
    useState(true);

  const [analysisError, setAnalysisError] = useState("");

  const [activeMenu, setActiveMenu] =
    useState("대시보드");

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("");

  // 로그인 확인 및 데이터 로딩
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

        setUserEmail(data.user.email ?? "");
        setAuthLoading(false);

        const [subscriptionResult, analysisResult] =
          await Promise.allSettled([
            getSubscriptions(),
            getLatestAnalysisHistory(),
          ]);

        if (!active) return;

        if (subscriptionResult.status === "fulfilled") {
          setSubscriptions(subscriptionResult.value);
        } else {
          const error = subscriptionResult.reason;

          setErrorMessage(
            error instanceof Error
              ? error.message
              : "구독 목록을 불러오지 못했습니다."
          );
        }

        if (analysisResult.status === "fulfilled") {
          setLatestAnalysis(analysisResult.value);
          setAnalysisError("");
        } else {
          const error = analysisResult.reason;

          setAnalysisError(
            error instanceof Error
              ? error.message
              : "AI 분석 기록을 불러오지 못했습니다."
          );
        }
      } catch (error) {
        if (!active) return;

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "데이터를 불러오는 중 오류가 발생했습니다."
        );
      } finally {
        if (active) {
          setDataLoading(false);
          setAnalysisLoading(false);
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
  }, [router]);

  // 구독 목록 새로고침
  const refreshSubscriptions = async () => {
    const list = await getSubscriptions();
    setSubscriptions(list);
  };

  // AI 분석 기록 새로고침
  const refreshAnalysis = async () => {
    if (analysisLoading) return;

    setAnalysisLoading(true);
    setAnalysisError("");

    try {
      const latest = await getLatestAnalysisHistory();
      setLatestAnalysis(latest);
    } catch (error) {
      setAnalysisError(
        error instanceof Error
          ? error.message
          : "AI 분석 기록을 불러오지 못했습니다."
      );
    } finally {
      setAnalysisLoading(false);
    }
  };

  // 구독 추가
  const handleAddSubscription = async () => {
    const price = Number(newPrice);

    if (
      !newName.trim() ||
      !newPrice.trim() ||
      !Number.isSafeInteger(price) ||
      price <= 0
    ) {
      alert("서비스명과 올바른 월 구독료를 입력해주세요.");
      return;
    }

    if (saving) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await addSubscription(newName.trim(), price);
      await refreshSubscriptions();

      setNewName("");
      setNewPrice("");
      setShowAddForm(false);
      setSuccessMessage("새 구독 서비스가 등록되었습니다.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "구독 추가 중 오류가 발생했습니다."
      );
    } finally {
      setSaving(false);
    }
  };

  // 구독 상태 변경
  const handleChangeStatus = async (
    item: Subscription
  ) => {
    if (saving) return;

    const nextStatus = !item.is_active;

    const message = nextStatus
      ? `${item.service_name}을(를) 활성 구독으로 복원하시겠습니까?\n\n실제 서비스 재가입은 진행되지 않습니다.`
      : `${item.service_name}의 실제 해지가 완료되었나요?\n\n확인하면 SubGuard AI에서 해지 완료로 표시하며, 활성 구독료 합계에서 제외합니다.\n실제 서비스의 해지는 진행되지 않습니다.`;

    if (!window.confirm(message)) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await updateSubscriptionStatus(
        item.id,
        nextStatus
      );

      await refreshSubscriptions();

      setSuccessMessage(
        nextStatus
          ? `${item.service_name}이(가) 활성 구독으로 변경되었습니다.`
          : `${item.service_name}이(가) 해지 완료로 표시되었습니다.`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "구독 상태 변경에 실패했습니다."
      );
    } finally {
      setSaving(false);
    }
  };

  // 구독 삭제
  const handleDeleteSubscription = async (
    id: string
  ) => {
    if (saving) return;

    if (
      !window.confirm(
        "이 구독을 완전히 삭제하시겠습니까?\n\n해지 완료 표시와 달리 구독 기록이 삭제됩니다."
      )
    ) {
      return;
    }

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await deleteSubscription(id);
      await refreshSubscriptions();

      setSuccessMessage(
        "구독 서비스가 삭제되었습니다."
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "구독 삭제 중 오류가 발생했습니다."
      );
    } finally {
      setSaving(false);
    }
  };

  // 로그아웃
  const handleLogout = async () => {
    const supabase = createClient();

    const { error } = await supabase.auth.signOut();

    if (error) {
      alert("로그아웃 중 오류가 발생했습니다.");
      return;
    }

    router.replace("/login");
    router.refresh();
  };

  // 사이드바 메뉴 이동
  const handleMenuClick = (menu: string) => {
    if (menu === "결제내역 분석") {
      router.push("/upload");
      return;
    }

    if (menu === "결제 내역 관리") {
      router.push("/transactions");
      return;
    }

    if (menu === "사용량 진단") {
      router.push("/survey");
      return;
    }

    if (menu === "AI 추천") {
      router.push("/recommendations");
      return;
    }

    // 새 기능: SMS 알림 설정
    if (menu === "AI Agent") {
      router.push("/agent");
      return;
    }

    if (menu === "SMS 알림 설정") {
      router.push("/sms-settings");
      return;
    }

    setActiveMenu(menu);

    if (menu === "대시보드") {
      void refreshAnalysis();
    }
  };

  // 활성 / 해지 구독 구분
  const activeSubscriptions = subscriptions.filter(
    (item) => item.is_active
  );

  const canceledSubscriptions = subscriptions.filter(
    (item) => !item.is_active
  );

  // 활성 구독만 구독료 합계에 포함
  const totalMonthly = activeSubscriptions.reduce(
    (sum, item) => sum + item.monthly_price,
    0
  );

  const totalYearly = totalMonthly * 12;

  // 해지 완료 처리된 구독의 월 요금 합계
  const canceledMonthly = canceledSubscriptions.reduce(
    (sum, item) => sum + item.monthly_price,
    0
  );

  // AI 추천 상태별 개수
  const keepCount =
    latestAnalysis?.recommendations.filter(
      (item) => item.status === "keep"
    ).length ?? 0;

  const reviewCount =
    latestAnalysis?.recommendations.filter(
      (item) => item.status === "review"
    ).length ?? 0;

  const cancelCount =
    latestAnalysis?.recommendations.filter(
      (item) => item.status === "cancel"
    ).length ?? 0;

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">
          로그인 상태 확인 중...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen flex-col md:flex-row">

        {/* 사이드바 */}
        <aside className="w-full bg-slate-950 p-6 text-white md:w-64">
          <h1 className="text-2xl font-bold">
            SubGuard{" "}
            <span className="text-blue-400">
              AI 2.0
            </span>
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Agentic AI 기반 구독 관리 서비스
          </p>

          
<nav className="mt-8 space-y-2">
  {menus.map((menu) => (
    <button
      key={menu}
      type="button"
      onClick={() => handleMenuClick(menu)}
      className={`w-full rounded-lg px-4 py-3 text-left text-sm transition ${
        activeMenu === menu
          ? "bg-blue-600 text-white"
          : "text-slate-300 hover:bg-slate-800"
      }`}
    >
      {menu === "AI Agent"
        ? "Agentic AI"
        : menu === "AI 추천"
          ? "기본 AI 추천"
          : menu === "결제내역 분석"
            ? "결제 내역 분석"
            : menu}
    </button>
  ))}
</nav>


          <div className="mt-6 border-t border-slate-700 pt-5">
            <p className="mb-3 break-all text-xs text-slate-400">
              {userEmail}
            </p>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full rounded-lg bg-slate-800 px-4 py-3 text-left text-sm text-white hover:bg-red-600"
            >
              로그아웃
            </button>
          </div>

          <div className="mt-10 rounded-xl bg-slate-800 p-4">
            <p className="text-sm font-semibold">
              AI 구독 관리 도우미
            </p>

            <p className="mt-2 text-xs text-slate-400">
              불필요한 구독을 분석하고 절약 방법을 추천합니다.
            </p>
          </div>
        </aside>

        {/* 메인 콘텐츠 */}
        <main className="min-w-0 flex-1 p-5 md:p-10">
          <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold">
                {activeMenu}
              </h2>

              <p className="mt-2 text-sm text-slate-500">
                나의 구독 서비스를 한눈에 관리하세요.
              </p>
            </div>

            <span className="rounded-full bg-violet-100 px-4 py-2 text-sm font-semibold text-violet-700">
  SubGuard AI 2.0
</span>
          </header>

          {errorMessage && (
            <div
              role="alert"
              className="mb-6 rounded-xl bg-red-50 p-4 text-sm text-red-700"
            >
              {errorMessage}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="mb-6 rounded-xl bg-green-50 p-4 text-sm text-green-700"
            >
              ✅ {successMessage}
            </div>
          )}

          {activeMenu === "대시보드" ||
          activeMenu === "구독 관리" ? (
            <>
              {/* 구독 요약 카드 */}
              <section className="grid gap-5 md:grid-cols-3">
                <div className="rounded-2xl bg-white p-6 shadow-sm">
                  <p className="text-sm text-slate-500">
                    이번 달 활성 구독료
                  </p>

                  <h3 className="mt-3 text-3xl font-bold">
                    ₩{formatPrice(totalMonthly)}
                  </h3>

                  <p className="mt-3 text-sm text-slate-400">
                    활성 구독의 월 요금 합계
                  </p>
                </div>

                <div className="rounded-2xl bg-white p-6 shadow-sm">
                  <p className="text-sm text-slate-500">
                    활성 구독 서비스
                  </p>

                  <h3 className="mt-3 text-3xl font-bold">
                    {activeSubscriptions.length}개
                  </h3>

                  <p className="mt-3 text-sm text-blue-600">
                    해지 완료 {canceledSubscriptions.length}개
                  </p>
                </div>

                <div className="rounded-2xl bg-white p-6 shadow-sm">
                  <p className="text-sm text-slate-500">
                    연간 예상 구독 지출
                  </p>

                  <h3 className="mt-3 text-3xl font-bold">
                    ₩{formatPrice(totalYearly)}
                  </h3>

                  <p className="mt-3 text-sm text-slate-400">
                    활성 월 구독료 × 12개월
                  </p>
                </div>
              </section>

              <AgentOverview
  currentMonthly={totalMonthly}
  dataLoading={dataLoading}
/>

              {/* 해지 완료 현황 */}
              <section className="mt-5 rounded-2xl border border-green-100 bg-green-50 p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-green-900">
                      💰 구독 해지 관리 현황
                    </h3>

                    <p className="mt-2 text-sm text-green-800">
                      해지 완료로 기록한 서비스{" "}
                      {canceledSubscriptions.length}개
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-sm text-green-700">
                      해지 완료 서비스의 월 요금 합계
                    </p>

                    <p className="mt-1 text-2xl font-bold text-green-900">
                      ₩{formatPrice(canceledMonthly)}
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-xs text-green-700">
                  실제 절약액을 검증한 값이 아니라,
                  해지 완료로 표시한 서비스의 월 요금 합계입니다.
                </p>
              </section>

              {/* AI 분석 요약 */}
              <section className="mt-8 rounded-2xl bg-white p-6 shadow-sm">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-xl font-bold">
                      📊 기본 AI 추천 분석 요약
                    </h3>

                    <p className="mt-2 text-sm text-slate-500">
                      사용량 설문을 기반으로 생성한 기본 Gemini AI 추천 결과입니다.
목표 예산 기반의 심층 분석은 Agentic AI를 이용해주세요.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void refreshAnalysis()}
                    disabled={analysisLoading}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                  >
                    {analysisLoading
                      ? "불러오는 중..."
                      : "새로고침"}
                  </button>
                </div>


                {/* Agentic AI 심층 분석 안내 */}

                <div className="mb-6 rounded-2xl border border-violet-200 bg-violet-50 p-5">

                  <div className="flex flex-wrap items-center justify-between gap-4">

                    <div>
                      <p className="text-xs font-bold tracking-widest text-violet-600">
                        SUBGUARD AI 2.0
                      </p>

                      <h4 className="mt-2 text-lg font-bold text-slate-900">
                        더 정교한 구독 관리가 필요하신가요?
                      </h4>

                      <p className="mt-2 text-sm leading-6 text-slate-600">
                        Agentic AI는 목표 예산, 필수 유지 서비스,
                        사용량 및 과거 의사결정 기록을 종합하여
                        검증된 최적화 전략을 제안합니다.
                      </p>
                    </div>

                    <Link
                      href="/agent"
                      className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-violet-700"
                    >
                      Agentic AI 심층 분석 →
                    </Link>

                  </div>

                </div>



                {analysisLoading ? (
                  <p className="py-8 text-center text-slate-500">
                    AI 분석 기록을 불러오는 중...
                  </p>
                ) : analysisError ? (
                  <div className="rounded-xl bg-red-50 p-5">
                    <p className="font-semibold text-red-700">
                      AI 분석 기록 조회 실패
                    </p>

                    <p className="mt-2 text-sm text-red-600">
                      {analysisError}
                    </p>

                    <button
                      type="button"
                      onClick={() => void refreshAnalysis()}
                      className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm text-white"
                    >
                      다시 시도
                    </button>
                  </div>
                ) : latestAnalysis ? (
                  <>
                    <div className="mb-5 rounded-xl bg-blue-50 p-4">
                      <p className="font-semibold text-blue-800">
                        ✅ 최근 AI 분석 완료
                      </p>

                      <p className="mt-2 text-sm text-blue-700">
                        분석 날짜:{" "}
                        {formatDate(latestAnalysis.created_at)}
                      </p>

                      <p className="mt-1 text-xs text-blue-600">
                        총 {latestAnalysis.analyzed_count}개 서비스 분석
                      </p>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-xl bg-slate-50 p-5">
                        <p className="text-sm text-slate-500">
                          월 예상 절약 가능 금액
                        </p>

                        <h4 className="mt-3 text-2xl font-bold text-blue-600">
                          {formatPrice(
                            latestAnalysis.total_monthly_savings
                          )}원
                        </h4>

                        <p className="mt-2 text-xs text-slate-400">
                          AI가 해지 검토로 분류한 구독 기준
                        </p>
                      </div>

                      <div className="rounded-xl bg-slate-50 p-5">
                        <p className="text-sm text-slate-500">
                          연간 예상 절약 가능 금액
                        </p>

                        <h4 className="mt-3 text-2xl font-bold text-green-600">
                          {formatPrice(
                            latestAnalysis.total_yearly_savings
                          )}원
                        </h4>

                        <p className="mt-2 text-xs text-slate-400">
                          저장 당시 분석 결과 기준
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-3 gap-3">
                      <div className="rounded-xl bg-green-50 p-4 text-center">
                        <p className="text-sm font-semibold text-green-700">
                          유지 추천
                        </p>

                        <p className="mt-3 text-2xl font-bold">
                          {keepCount}개
                        </p>
                      </div>

                      <div className="rounded-xl bg-amber-50 p-4 text-center">
                        <p className="text-sm font-semibold text-amber-700">
                          재검토
                        </p>

                        <p className="mt-3 text-2xl font-bold">
                          {reviewCount}개
                        </p>
                      </div>

                      <div className="rounded-xl bg-red-50 p-4 text-center">
                        <p className="text-sm font-semibold text-red-700">
                          해지 검토
                        </p>

                        <p className="mt-3 text-2xl font-bold">
                          {cancelCount}개
                        </p>
                      </div>
                    </div>

                    {latestAnalysis.skipped_count > 0 && (
                      <p className="mt-4 text-sm text-amber-700">
                        설문 미작성 구독{" "}
                        {latestAnalysis.skipped_count}개는
                        분석에서 제외되었습니다.
                      </p>
                    )}

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
                      <p className="text-xs text-slate-500">
                        과거 분석 결과이므로 현재 구독 상태와
                        다를 수 있습니다.
                      </p>

                      <Link
                        href="/recommendations"
                        className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                      >
                        AI 추천 결과 자세히 보기 →
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl bg-slate-50 p-6 text-center">
                    <div className="text-4xl">📊</div>

                    <h4 className="mt-4 text-lg font-bold">
                      아직 저장된 AI 분석 기록이 없습니다.
                    </h4>

                    <p className="mt-3 text-sm text-slate-500">
                      사용량 설문을 작성하고 AI 분석을 실행해주세요.
                    </p>

                    <div className="mt-5 flex flex-wrap justify-center gap-3">
                      <Link
                        href="/survey"
                        className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold"
                      >
                        사용량 진단하기
                      </Link>

                      <Link
                        href="/recommendations"
                        className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white"
                      >
                        AI 분석 시작하기
                      </Link>
                    </div>
                  </div>
                )}
              </section>

              {/* 구독 서비스 목록 */}
              <section className="mt-8 rounded-2xl bg-white p-6 shadow-sm">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-bold">
                      나의 구독 서비스
                    </h3>

                    <p className="mt-1 text-sm text-slate-500">
                      활성 구독과 해지 완료 구독을 관리합니다.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAddForm(!showAddForm)}
                    disabled={saving}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    + 구독 추가
                  </button>
                </div>

                {/* 구독 추가 폼 */}
                {showAddForm && (
                  <div className="mb-6 rounded-xl bg-slate-50 p-4">
                    <h4 className="mb-3 font-semibold">
                      새로운 구독 등록
                    </h4>

                    <div className="flex flex-col gap-3 md:flex-row">
                      <input
                        type="text"
                        placeholder="서비스명"
                        value={newName}
                        onChange={(event) =>
                          setNewName(event.target.value)
                        }
                        disabled={saving}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-3"
                      />

                      <input
                        type="number"
                        min="1"
                        step="1"
                        placeholder="월 구독료 (원)"
                        value={newPrice}
                        onChange={(event) =>
                          setNewPrice(event.target.value)
                        }
                        disabled={saving}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-3"
                      />

                      <button
                        type="button"
                        onClick={() =>
                          void handleAddSubscription()
                        }
                        disabled={saving}
                        className="rounded-lg bg-blue-600 px-5 py-3 text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {saving ? "저장 중..." : "등록"}
                      </button>
                    </div>
                  </div>
                )}

                {/* 상태별 서비스 개수 */}
                <div className="mb-5 flex flex-wrap gap-3">
                  <span className="rounded-full bg-green-100 px-4 py-2 text-sm font-semibold text-green-700">
                    활성 {activeSubscriptions.length}개
                  </span>

                  <span className="rounded-full bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-600">
                    해지 완료 {canceledSubscriptions.length}개
                  </span>

                  <span className="rounded-full bg-blue-100 px-4 py-2 text-sm font-semibold text-blue-700">
                    전체 {subscriptions.length}개
                  </span>
                </div>

                <div className="space-y-3">
                  {dataLoading ? (
                    <p className="py-8 text-center text-slate-500">
                      구독 목록 불러오는 중...
                    </p>
                  ) : subscriptions.length === 0 ? (
                    <div className="py-8 text-center text-slate-500">
                      <p>등록된 구독 서비스가 없습니다.</p>
                      <p className="mt-2">
                        구독 추가 버튼으로 첫 구독을 등록해보세요.
                      </p>
                    </div>
                  ) : (
                    [...subscriptions]
                      .sort(
                        (a, b) =>
                          Number(b.is_active) -
                          Number(a.is_active)
                      )
                      .map((item) => (
                        <div
                          key={item.id}
                          className={`rounded-xl border p-4 ${
                            item.is_active
                              ? "border-slate-200 bg-white"
                              : "border-slate-200 bg-slate-50"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-4">
                              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-2xl">
                                {getServiceIcon(item.service_name)}
                              </div>

                              <div>
                                <p className="font-semibold">
                                  {item.service_name}
                                </p>

                                <p className="mt-1 text-sm text-slate-500">
                                  {getServiceCategory(
                                    item.service_name
                                  )}
                                </p>

                                <span
                                  className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                                    item.is_active
                                      ? "bg-green-100 text-green-700"
                                      : "bg-slate-200 text-slate-600"
                                  }`}
                                >
                                  {item.is_active
                                    ? "활성 구독"
                                    : "해지 완료"}
                                </span>
                              </div>
                            </div>

                            <div className="text-right">
                              <p className="font-bold">
                                ₩{formatPrice(item.monthly_price)}
                                <span className="text-sm font-normal text-slate-400">
                                  /월
                                </span>
                              </p>

                              {!item.is_active && (
                                <p className="mt-1 text-xs text-slate-400">
                                  활성 구독료 합계에서 제외
                                </p>
                              )}
                            </div>
                          </div>

                          {/* 구독 관리 버튼 */}
                          <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                            <button
                              type="button"
                              onClick={() =>
                                void handleChangeStatus(item)
                              }
                              disabled={saving}
                              className={`rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                                item.is_active
                                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                  : "bg-green-100 text-green-800 hover:bg-green-200"
                              }`}
                            >
                              {item.is_active
                                ? "해지 완료로 표시"
                                : "활성 구독으로 복원"}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteSubscription(
                                  item.id
                                )
                              }
                              disabled={saving}
                              className="rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50"
                            >
                              삭제
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </section>

              {/* 결제 내역 관리 */}
              <section className="mt-8 rounded-2xl bg-white p-6 shadow-sm">
                <div className="mb-5">
                  <h3 className="text-xl font-bold">
                    결제 내역 관리
                  </h3>

                  <p className="mt-2 text-sm text-slate-500">
                    Gemini AI로 결제 내역을 분석하거나
                    저장된 결제 정보를 확인할 수 있습니다.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <Link
                    href="/upload"
                    className="rounded-xl bg-blue-600 p-5 text-white transition hover:bg-blue-700"
                  >
                    <div className="text-3xl">📸</div>

                    <h4 className="mt-4 text-lg font-bold">
                      AI 결제 내역 분석
                    </h4>

                    <p className="mt-2 text-sm text-blue-100">
                      결제 이미지를 업로드하고
                      Gemini AI로 분석한 뒤 저장합니다.
                    </p>

                    <p className="mt-5 text-sm font-semibold">
                      이미지 분석하기 →
                    </p>
                  </Link>

                  <Link
                    href="/transactions"
                    className="rounded-xl border border-slate-200 bg-slate-50 p-5 transition hover:border-blue-300 hover:bg-blue-50"
                  >
                    <div className="text-3xl">🧾</div>

                    <h4 className="mt-4 text-lg font-bold">
                      결제 내역 관리
                    </h4>

                    <p className="mt-2 text-sm text-slate-500">
                      Supabase에 저장된 결제 내역을
                      조회하고 삭제할 수 있습니다.
                    </p>

                    <p className="mt-5 text-sm font-semibold text-blue-600">
                      결제 내역 확인하기 →
                    </p>
                  </Link>
                </div>
              </section>

              {/* AI 구독 분석 바로가기 */}
              <section className="mt-8 rounded-2xl bg-white p-6 shadow-sm">
                <div className="mb-4 flex items-center gap-2">
                  <span className="text-2xl">🤖</span>
                  <h3 className="text-xl font-bold">
                    AI 구독 분석
                  </h3>
                </div>

                <p className="text-sm leading-7 text-slate-500">
                  사용량 설문과 결제 내역을 바탕으로
                  Gemini AI가 구독 유지, 재검토,
                  해지 검토 여부를 추천합니다.
                </p>

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <Link
                    href="/survey"
                    className="rounded-xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100"
                  >
                    <div className="text-3xl">📝</div>

                    <h4 className="mt-3 font-bold">
                      사용량 진단
                    </h4>

                    <p className="mt-2 text-sm text-slate-500">
                      구독 서비스별 이용 횟수와
                      필요성을 입력합니다.
                    </p>

                    <p className="mt-4 text-sm font-semibold text-blue-600">
                      설문 작성하기 →
                    </p>
                  </Link>

                  <Link
                    href="/recommendations"
                    className="rounded-xl bg-blue-600 p-5 text-white transition hover:bg-blue-700"
                  >
                    <div className="text-3xl">✨</div>

                    <h4 className="mt-3 font-bold">
                      Gemini AI 추천
                    </h4>

                    <p className="mt-2 text-sm text-blue-100">
                      맞춤형 추천과 예상 절약액,
                      이전 분석 기록을 확인합니다.
                    </p>

                    <p className="mt-4 text-sm font-semibold">
                      AI 추천 확인하기 →
                    </p>
                  </Link>
                </div>
              </section>
            </>
          ) : (
            <section className="rounded-2xl bg-white p-10 text-center shadow-sm">
              <div className="mb-4 text-5xl">🚀</div>

              <h3 className="text-xl font-bold">
                {activeMenu} 기능 준비 중
              </h3>

              <p className="mt-3 text-slate-500">
                이 기능은 다음 개발 단계에서 구현할 예정입니다.
              </p>

              <button
                type="button"
                onClick={() => setActiveMenu("대시보드")}
                className="mt-6 rounded-lg bg-blue-600 px-5 py-3 text-white hover:bg-blue-700"
              >
                대시보드로 돌아가기
              </button>
            </section>
          )}

          <footer className="mt-10 text-center text-sm text-slate-400">
            © 2026 SubGuard AI. University Project.
          </footer>
        </main>
      </div>
    </div>
  );
}
