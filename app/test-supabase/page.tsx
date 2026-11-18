
"use client";

import { useState } from "react";
import { createClient } from "../../lib/supabase/client";

export default function TestSupabasePage() {
  const [message, setMessage] = useState(
    "아직 연결 테스트를 실행하지 않았습니다."
  );

  const [loading, setLoading] = useState(false);

  const testConnection = async () => {
    setLoading(true);
    setMessage("Supabase 연결 확인 중...");

    try {
      const supabase = createClient();

      // 현재 로그인 세션 확인
      const { data, error } =
        await supabase.auth.getSession();

      if (error) {
        setMessage(
          `Supabase 인증 서버 오류: ${error.message}`
        );
        return;
      }

      if (data.session) {
        setMessage(
          "Supabase 연결 성공! 현재 로그인된 세션이 있습니다."
        );
      } else {
        setMessage(
          "Supabase 연결 성공! 현재 로그인된 사용자는 없습니다. 다음 단계에서 로그인 기능을 구현합니다."
        );
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "알 수 없는 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-md">
        <h1 className="text-2xl font-bold text-slate-900">
          SubGuard AI
        </h1>

        <h2 className="mt-2 text-lg text-slate-600">
          Supabase 연결 테스트
        </h2>

        <p className="mt-5 rounded-lg bg-slate-100 p-4 text-sm text-slate-700">
          {message}
        </p>

        <button
          onClick={testConnection}
          disabled={loading}
          className="mt-6 w-full rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "확인 중..." : "Supabase 연결 확인"}
        </button>

        <a
          href="/"
          className="mt-5 block text-center text-sm text-blue-600"
        >
          대시보드로 돌아가기
        </a>
      </div>
    </main>
  );
}
