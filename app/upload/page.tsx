
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { addTransaction } from "../../lib/transactions";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

type AnalysisResult = {
  service_name: string | null;
  amount: number | null;
  currency: string | null;
  payment_date: string | null;
  is_subscription: boolean | null;
  description: string;
};

export default function UploadPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);

  const [authLoading, setAuthLoading] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(
    null
  );
  const [previewUrl, setPreviewUrl] = useState("");

  const [message, setMessage] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  const [analysisResult, setAnalysisResult] =
    useState<AnalysisResult | null>(null);

  // 사용자가 수정할 결제 정보
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState("");

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveError, setSaveError] = useState(false);

  // 로그인 확인
  useEffect(() => {
    const supabase = createClient();
    let active = true;

    const checkUser = async () => {
      const { data, error } = await supabase.auth.getUser();

      if (!active) return;

      if (error || !data.user) {
        router.replace("/login");
        return;
      }

      setAuthLoading(false);
    };

    checkUser();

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

  // 이미지 미리보기
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl("");
      return;
    }

    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  // 분석 결과와 저장 상태 초기화
  const resetAnalysis = () => {
    setAnalysisResult(null);
    setMerchant("");
    setAmount("");
    setPaymentDate("");
    setSaved(false);
    setSaveMessage("");
    setSaveError(false);
  };

  // 이미지 선택
  const handleFileChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (analyzing || saving) return;

    const file = event.target.files?.[0];
    if (!file) return;

    setMessage("");
    resetAnalysis();

    if (!ALLOWED_TYPES.includes(file.type)) {
      setSelectedFile(null);
      setMessage(
        "JPG, PNG, WEBP 이미지 파일만 선택할 수 있습니다."
      );
      event.target.value = "";
      return;
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      setSelectedFile(null);
      setMessage("이미지 파일은 5MB 이하만 허용됩니다.");
      event.target.value = "";
      return;
    }

    setSelectedFile(file);
    setMessage("이미지가 정상적으로 선택되었습니다.");
  };

  // 이미지 제거
  const handleRemoveFile = () => {
    if (analyzing || saving) return;

    setSelectedFile(null);
    setMessage("");
    resetAnalysis();

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Gemini 이미지 분석
  const handleAnalyze = async () => {
    if (!selectedFile || analyzing || saving) return;

    setAnalyzing(true);
    setMessage("");
    resetAnalysis();

    try {
      const supabase = createClient();

      const { data, error } =
        await supabase.auth.getSession();

      if (error || !data.session) {
        router.replace("/login");
        return;
      }

      const formData = new FormData();
      formData.append("image", selectedFile);

      const response = await fetch("/api/analyze-payment", {
        method: "POST",
        headers: {
          Authorization:
            `Bearer ${data.session.access_token}`,
        },
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "AI 이미지 분석에 실패했습니다."
        );
      }

      if (!result.success || !result.result) {
        throw new Error("AI 분석 결과가 올바르지 않습니다.");
      }

      const analysis = result.result as AnalysisResult;

      setAnalysisResult(analysis);

      // AI 결과를 수정 가능한 입력창에 자동 입력
      setMerchant(analysis.service_name ?? "");

      setAmount(
        analysis.amount !== null
          ? String(analysis.amount)
          : ""
      );

      setPaymentDate(analysis.payment_date ?? "");

      setMessage("Gemini 이미지 분석이 완료되었습니다.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "이미지 분석 중 오류가 발생했습니다."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  // 입력값 수정 시 저장 메시지 초기화
  const handleEdit = () => {
    setSaveMessage("");
    setSaveError(false);
  };

  // Supabase에 결제 내역 저장
  const handleSave = async () => {
    if (
      !analysisResult ||
      savingRef.current ||
      saved ||
      analyzing
    ) {
      return;
    }

    const trimmedMerchant = merchant.trim();
    const parsedAmount = Number(amount);

    if (!trimmedMerchant) {
      setSaveError(true);
      setSaveMessage("서비스명 또는 가맹점명을 입력해주세요.");
      return;
    }

    if (
      !amount.trim() ||
      !Number.isSafeInteger(parsedAmount) ||
      parsedAmount <= 0
    ) {
      setSaveError(true);
      setSaveMessage("올바른 결제 금액을 입력해주세요.");
      return;
    }

    if (!paymentDate) {
      setSaveError(true);
      setSaveMessage("결제 날짜를 입력해주세요.");
      return;
    }

    // 현재 DB에는 통화 컬럼이 없으므로 원화만 저장
    if (analysisResult.currency !== "KRW") {
      setSaveError(true);
      setSaveMessage(
        "현재는 원화(KRW) 결제 내역만 저장할 수 있습니다."
      );
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveMessage("");
    setSaveError(false);

    try {
      await addTransaction({
        merchant: trimmedMerchant,
        amount: parsedAmount,
        transaction_date: paymentDate,
      });

      setSaved(true);
      setSaveMessage(
  "결제 내역이 정상적으로 저장되었습니다. 결제 내역 관리에서 구독 서비스를 연결한 후 Agentic AI 최적화를 진행할 수 있습니다."
);
    } catch (error) {
      setSaveError(true);
      setSaveMessage(
        error instanceof Error
          ? error.message
          : "결제 내역 저장 중 오류가 발생했습니다."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const formatAmount = (value: number | null) => {
    if (value === null) return "확인 불가";
    return value.toLocaleString("ko-KR");
  };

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
      <div className="mx-auto max-w-3xl">
        {/* 상단 */}
        <div className="mb-8">
          <Link
            href="/"
            className="text-sm font-semibold text-blue-600 hover:underline"
          >
            ← 대시보드로 돌아가기
          </Link>

          <h1 className="mt-6 text-3xl font-bold">
            결제 내역 이미지 분석
          </h1>

          <p className="mt-3 text-slate-500">
            결제 내역 이미지를 업로드하면 Gemini AI가
            결제 정보를 자동으로 추출합니다.
          </p>
        </div>

        {/* 이미지 업로드 */}
        <section className="rounded-2xl bg-white p-6 shadow-sm md:p-8">
          <h2 className="text-xl font-bold">
            이미지 업로드
          </h2>

          <p className="mt-2 text-sm text-slate-500">
            JPG, PNG, WEBP / 최대 5MB
          </p>

          <div className="mt-6 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <div className="text-5xl">📸</div>

            <p className="mt-4 font-semibold">
              결제 내역 이미지를 선택해주세요
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              disabled={analyzing || saving}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={analyzing || saving}
              className="mt-5 rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              이미지 선택
            </button>
          </div>

          {/* 이미지 미리보기 */}
          {selectedFile && previewUrl && (
            <div className="mt-6 rounded-xl border border-slate-200 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold">
                    선택한 이미지
                  </h3>

                  <p className="mt-1 break-all text-sm text-slate-500">
                    {selectedFile.name}
                  </p>

                  <p className="text-xs text-slate-400">
                    {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRemoveFile}
                  disabled={analyzing || saving}
                  className="rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 disabled:opacity-50"
                >
                  이미지 제거
                </button>
              </div>

              <div className="flex justify-center rounded-xl bg-slate-100 p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="결제 내역 이미지 미리보기"
                  className="max-h-96 max-w-full rounded-lg object-contain"
                />
              </div>
            </div>
          )}

          {/* AI 분석 버튼 */}
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={!selectedFile || analyzing || saving}
            className="mt-6 w-full rounded-xl bg-slate-900 px-6 py-4 text-lg font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {analyzing
              ? "🤖 Gemini가 결제 내역을 분석하고 있습니다..."
              : "🤖 AI 결제 내역 분석하기"}
          </button>

          {message && (
            <div
              role="status"
              className="mt-5 rounded-lg bg-blue-50 p-4 text-sm leading-6 text-blue-800"
            >
              {message}
            </div>
          )}
        </section>

        {/* AI 분석 결과 */}
        {analysisResult && (
          <section className="mt-6 rounded-2xl bg-white p-6 shadow-sm md:p-8">
            <h2 className="text-xl font-bold">
              🤖 AI 분석 결과
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              AI가 추출한 정보입니다.
              실제 결제 내역과 비교해 정확한지 확인해주세요.
            </p>

            <div className="mt-6 space-y-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">
                  서비스명 / 가맹점
                </p>
                <p className="mt-1 text-lg font-bold">
                  {analysisResult.service_name ?? "확인 불가"}
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">
                  결제 금액
                </p>
                <p className="mt-1 text-lg font-bold">
                  {formatAmount(analysisResult.amount)}
                  {analysisResult.amount !== null
                    ? ` ${analysisResult.currency ?? "통화 미확인"}`
                    : ""}
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">
                  결제 날짜
                </p>
                <p className="mt-1 text-lg font-bold">
                  {analysisResult.payment_date ?? "확인 불가"}
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">
                  구독 결제 여부
                </p>
                <p className="mt-1 font-bold">
                  {analysisResult.is_subscription === true
                    ? "구독 결제로 추정"
                    : analysisResult.is_subscription === false
                    ? "일반 결제로 추정"
                    : "판단 불가"}
                </p>
              </div>

              <div className="rounded-xl bg-blue-50 p-4">
                <p className="font-semibold text-blue-900">
                  AI 분석 설명
                </p>
                <p className="mt-2 text-sm leading-6 text-blue-800">
                  {analysisResult.description}
                </p>
              </div>
            </div>

            {/* 결제 정보 확인 및 수정 */}
            <div className="mt-8 border-t border-slate-200 pt-7">
              <h3 className="text-lg font-bold">
                ✏️ 결제 정보 확인 및 수정
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                AI가 추출한 정보를 확인하고 필요한 부분을
                수정한 후 저장해주세요.
              </p>

              <div className="mt-5 space-y-5">
                <div>
                  <label
                    htmlFor="merchant"
                    className="mb-2 block text-sm font-semibold"
                  >
                    서비스명 / 가맹점
                  </label>
                  <input
                    id="merchant"
                    type="text"
                    value={merchant}
                    onChange={(event) => {
                      setMerchant(event.target.value);
                      handleEdit();
                    }}
                    disabled={saving || saved}
                    placeholder="예: Netflix"
                    maxLength={100}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-blue-500 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="amount"
                    className="mb-2 block text-sm font-semibold"
                  >
                    결제 금액 (원)
                  </label>
                  <input
                    id="amount"
                    type="number"
                    min="1"
                    step="1"
                    value={amount}
                    onChange={(event) => {
                      setAmount(event.target.value);
                      handleEdit();
                    }}
                    disabled={saving || saved}
                    placeholder="예: 17000"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-blue-500 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="paymentDate"
                    className="mb-2 block text-sm font-semibold"
                  >
                    결제 날짜
                  </label>
                  <input
                    id="paymentDate"
                    type="date"
                    value={paymentDate}
                    onChange={(event) => {
                      setPaymentDate(event.target.value);
                      handleEdit();
                    }}
                    disabled={saving || saved}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-blue-500 disabled:bg-slate-100"
                  />
                </div>
              </div>

              {analysisResult.currency !== "KRW" && (
                <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
                  현재 데이터베이스는 통화 구분 없이 금액을
                  저장하므로 원화(KRW) 결제만 저장할 수 있습니다.
                </p>
              )}

              <button
                type="button"
                onClick={handleSave}
                disabled={
                  saving ||
                  saved ||
                  analyzing ||
                  analysisResult.currency !== "KRW"
                }
                className="mt-6 w-full rounded-xl bg-blue-600 px-6 py-4 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving
                  ? "💾 결제 내역 저장 중..."
                  : saved
                  ? "✅ 저장 완료"
                  : "💾 결제 내역 저장하기"}
              </button>

              {saveMessage && (
                <div
                  role="status"
                  className={`mt-4 rounded-lg p-4 text-sm leading-6 ${
                    saveError
                      ? "bg-red-50 text-red-700"
                      : "bg-green-50 text-green-800"
                  }`}
                >
                  {saveMessage}
                </div>
              )}

              
              {saved && (
                <div className="mt-6 rounded-2xl bg-slate-950 p-6 text-white">

                  {/* 상단 헤더 */}

                  <p className="text-xs font-bold tracking-widest text-violet-400">
                    SUBGUARD AI 2.0
                  </p>

                  <h3 className="mt-3 text-xl font-bold">
                    🤖 Agentic AI 연동
                  </h3>

                  <p className="mt-3 text-sm leading-6 text-slate-300">
                    저장된 결제 내역을 구독 서비스와 연결하고
                    사용량을 진단하면 최신 구독 정보를 기반으로
                    AI 최적화 전략을 수립할 수 있습니다.
                  </p>

                  {/* 결제 분석 결과 안내 */}

                  <div className="mt-5 rounded-xl border border-slate-700 bg-slate-800 p-4">

                    <p className="text-sm font-bold text-emerald-400">
                      ✓ 결제 내역 저장 완료
                    </p>

                    <p className="mt-2 text-sm leading-6 text-slate-300">
                      {analysisResult.is_subscription === true
                        ? "AI가 구독 결제로 판단했습니다. 결제 내역 관리에서 해당 구독 서비스를 연결해주세요."
                        : analysisResult.is_subscription === false
                          ? "AI가 일반 결제로 판단했습니다. 실제 구독 결제인 경우에만 구독 서비스와 연결해주세요."
                          : "구독 결제 여부를 확인하지 못했습니다. 실제 결제 내용을 확인해주세요."}
                    </p>

                  </div>

                  {/* 서비스 연동 과정 */}

                  <div className="mt-5 space-y-3">

                    {[
                      {
                        number: "01",
                        title: "결제 내역 저장",
                        description:
                          "Gemini 이미지 분석 결과 저장 완료",
                        completed: true,
                      },
                      {
                        number: "02",
                        title: "구독 서비스 연결",
                        description:
                          "결제 내역을 실제 구독 서비스와 연결",
                        completed: false,
                      },
                      {
                        number: "03",
                        title: "사용량 진단",
                        description:
                          "이용 빈도와 필요성 및 향후 계획 입력",
                        completed: false,
                      },
                      {
                        number: "04",
                        title: "Agentic AI 최적화",
                        description:
                          "목표 예산에 맞는 전략 수립 및 검증",
                        completed: false,
                      },
                    ].map((step) => (
                      <div
                        key={step.number}
                        className="flex items-center gap-4 rounded-xl bg-slate-800 p-4"
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                            step.completed
                              ? "bg-emerald-950 text-emerald-400"
                              : "bg-violet-950 text-violet-300"
                          }`}
                        >
                          {step.completed
                            ? "✓"
                            : step.number}
                        </div>

                        <div>
                          <p className="text-sm font-bold">
                            {step.title}
                          </p>

                          <p className="mt-1 text-xs text-slate-400">
                            {step.description}
                          </p>
                        </div>
                      </div>
                    ))}

                  </div>

                  {/* 데이터 반영 안내 */}

                  <div className="mt-5 rounded-xl border border-amber-900 bg-amber-950/40 p-4">
                    <p className="text-sm leading-6 text-amber-300">
                      결제 내역을 저장하는 것만으로는
                      활성 구독 서비스나 월 구독료가
                      변경되지 않습니다.
                      필요한 경우 구독 서비스 연결을
                      먼저 진행해주세요.
                    </p>
                  </div>

                  {/* 페이지 이동 버튼 */}

                  <div className="mt-6 space-y-3">

                    <Link
                      href="/transactions"
                      className="block rounded-xl bg-violet-600 px-5 py-4 text-center text-sm font-bold text-white transition hover:bg-violet-500"
                    >
                      결제 내역 확인 및 구독 연결하기 →
                    </Link>

                    <div className="grid gap-3 sm:grid-cols-2">

                      <Link
                        href="/survey"
                        className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-center text-sm font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        사용량 진단하기 →
                      </Link>

                      <Link
                        href="/agent"
                        className="rounded-xl border border-violet-700 bg-violet-950/50 px-4 py-3 text-center text-sm font-semibold text-violet-300 hover:bg-violet-900"
                      >
                        AI Agent 실행하기 →
                      </Link>

                    </div>

                    <Link
                      href="/"
                      className="block py-2 text-center text-sm text-slate-400 hover:text-white"
                    >
                      대시보드로 돌아가기
                    </Link>

                  </div>

                </div>
              )}

            </div>
          </section>
        )}

        {/* 개인정보 안내 */}
        <section className="mt-6 rounded-xl bg-amber-50 p-5">
          <h3 className="font-semibold text-amber-900">
            개인정보 보호 안내
          </h3>

          <p className="mt-2 text-sm leading-6 text-amber-800">
            분석 버튼을 누르면 선택한 이미지가 서버를 통해
            Google Gemini API로 전송됩니다.
            카드번호, 계좌번호, 주소 등 민감한 정보는
            업로드 전에 가려주세요.
            AI 분석 결과는 사용자가 저장 버튼을 누르기
            전까지 데이터베이스에 저장되지 않습니다.
            저장 시에는 확인한 결제 정보만 저장되며,
            원본 이미지는 저장하지 않습니다.
          </p>
        </section>
      </div>
    </main>
  );
}
