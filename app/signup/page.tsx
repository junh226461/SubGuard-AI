
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

export default function SignupPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  const handleSignup = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    setMessage("");
    setSuccess(false);

    if (password !== confirmPassword) {
      setMessage("비밀번호가 일치하지 않습니다.");
      return;
    }

    if (password.length < 8) {
      setMessage("비밀번호는 8자 이상 입력해주세요.");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();

      // Supabase 이메일 회원가입
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });

      if (error) {
        setMessage(`회원가입 오류: ${error.message}`);
        return;
      }

      setSuccess(true);

      // 이메일 인증 없이 세션이 생성되는 설정인 경우
      if (data.session) {
        setMessage("회원가입 성공! 대시보드로 이동합니다.");
        router.replace("/");
        router.refresh();
        return;
      }

      // 이메일 인증이 필요한 경우
      setMessage(
        "회원가입 요청이 완료되었습니다. 이메일 인증이 필요한 경우 받은편지함에서 인증 링크를 클릭해주세요."
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "회원가입 중 알 수 없는 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-5">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">

        {/* 로고 */}
        <div className="text-center">
          <h1 className="text-3xl font-bold text-slate-900">
            SubGuard{" "}
            <span className="text-blue-600">AI</span>
          </h1>

          <p className="mt-3 text-sm text-slate-500">
            AI 기반 스마트 구독 관리 서비스
          </p>

          <h2 className="mt-6 text-xl font-semibold text-slate-800">
            회원가입
          </h2>
        </div>

        {/* 회원가입 폼 */}
        <form
          onSubmit={handleSignup}
          className="mt-7 space-y-5"
        >
          {/* 이메일 */}
          <div>
            <label
              htmlFor="signup-email"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              이메일
            </label>

            <input
              id="signup-email"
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
              htmlFor="signup-password"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              비밀번호
            </label>

            <input
              id="signup-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="8자 이상 입력"
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500"
            />
          </div>

          {/* 비밀번호 확인 */}
          <div>
            <label
              htmlFor="signup-confirm-password"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              비밀번호 확인
            </label>

            <input
              id="signup-confirm-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(e.target.value)
              }
              placeholder="비밀번호 다시 입력"
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500"
            />
          </div>

          {/* 결과 메시지 */}
          {message && (
            <div
              role="status"
              className={`rounded-lg p-4 text-sm leading-6 ${
                success
                  ? "bg-green-50 text-green-800"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {message}
            </div>
          )}

          {/* 회원가입 버튼 */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "회원가입 처리 중..." : "회원가입"}
          </button>
        </form>

        {/* 로그인 페이지 이동 */}
        <p className="mt-6 text-center text-sm text-slate-500">
          이미 계정이 있으신가요?{" "}
          <Link
            href="/login"
            className="font-semibold text-blue-600 hover:underline"
          >
            로그인
          </Link>
        </p>

        <p className="mt-8 text-center text-xs text-slate-400">
          © 2026 SubGuard AI
        </p>
      </div>
    </main>
  );
}
