
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const handleLogin = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    setLoading(true);
    setMessage("");

    try {
      const supabase = createClient();

      // Supabase 이메일 및 비밀번호 로그인
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) {
        if (error.message.toLowerCase().includes("email not confirmed")) {
          setMessage(
            "이메일 인증이 완료되지 않았습니다. 받은편지함에서 인증 링크를 클릭해주세요."
          );
        } else {
          setMessage(
            "로그인에 실패했습니다. 이메일과 비밀번호를 확인해주세요."
          );
        }
        return;
      }

      if (!data.session) {
        setMessage(
          "로그인 세션을 생성하지 못했습니다. 다시 시도해주세요."
        );
        return;
      }

      // 로그인 성공 시 대시보드로 이동
      router.replace("/");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "로그인 중 알 수 없는 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-5">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">

        {/* SubGuard AI 로고 */}
        <div className="text-center">
          <h1 className="text-3xl font-bold text-slate-900">
            SubGuard{" "}
            <span className="text-blue-600">AI</span>
          </h1>

          <p className="mt-3 text-sm text-slate-500">
            AI 기반 스마트 구독 관리 서비스
          </p>

          <h2 className="mt-6 text-xl font-semibold text-slate-800">
            로그인
          </h2>
        </div>

        {/* 로그인 폼 */}
        <form
          onSubmit={handleLogin}
          className="mt-7 space-y-5"
        >
          {/* 이메일 */}
          <div>
            <label
              htmlFor="login-email"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              이메일
            </label>

            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@email.com"
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500"
            />
          </div>

          {/* 비밀번호 */}
          <div>
            <label
              htmlFor="login-password"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              비밀번호
            </label>

            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호 입력"
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500"
            />
          </div>

          {/* 오류 메시지 */}
          {message && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 p-4 text-sm leading-6 text-red-700"
            >
              {message}
            </div>
          )}

          {/* 로그인 버튼 */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "로그인 중..." : "로그인"}
          </button>
        </form>

        {/* 회원가입 이동 */}
        <p className="mt-6 text-center text-sm text-slate-500">
          아직 계정이 없으신가요?{" "}
          <Link
            href="/signup"
            className="font-semibold text-blue-600 hover:underline"
          >
            회원가입
          </Link>
        </p>

        <p className="mt-8 text-center text-xs text-slate-400">
          © 2026 SubGuard AI
        </p>
      </div>
    </main>
  );
}
