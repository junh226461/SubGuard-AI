
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

type SmsSettings = {
  user_id: string;
  phone_number: string | null;
  phone_verified: boolean;
  sms_enabled: boolean;
};

export default function SmsSettingsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [settings, setSettings] = useState<SmsSettings | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function loadSettings() {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
      );

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      const { data, error } = await supabase
        .from("sms_notification_settings")
        .select(
          "user_id, phone_number, phone_verified, sms_enabled"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        setMessage("설정을 불러오지 못했습니다: " + error.message);
      } else if (data) {
        setSettings(data);
        setPhone(data.phone_number ?? "");
        setConsent(data.sms_enabled);
      }

      setLoading(false);
    }

    loadSettings();
  }, [router]);

  async function handleSave() {
    setMessage("");

    const normalizedPhone = phone.replace(/[\s-]/g, "");

    if (!/^01[016789]\d{7,8}$/.test(normalizedPhone)) {
      setMessage("올바른 휴대전화 번호를 입력해 주세요.");
      return;
    }

    if (!consent) {
      setMessage("SMS 알림 수신 동의가 필요합니다.");
      return;
    }

    if (settings?.phone_verified) {
      setMessage(
        "인증된 번호의 변경은 추후 인증 기능에서 지원합니다."
      );
      return;
    }

    setSaving(true);

    try {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
      );

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      if (settings) {
  setMessage(
    "이미 저장된 전화번호가 있습니다. 번호 변경 기능은 다음 단계에서 구현합니다."
  );
  return;
}

const { error } = await supabase
  .from("sms_notification_settings")
  .insert({
    user_id: user.id,
    phone_number: normalizedPhone,
    phone_verified: false,
    sms_enabled: false,
  });

      if (error) {
        setMessage("저장 실패: " + error.message);
        return;
      }

      setPhone(normalizedPhone);
      setSettings({
        user_id: user.id,
        phone_number: normalizedPhone,
        phone_verified: false,
        sms_enabled: false,
      });

      setMessage(
        "전화번호가 임시 저장되었습니다. 다음 단계에서 SMS 인증을 진행합니다."
      );
    } catch {
      setMessage("저장 중 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main style={{ padding: 32 }}>
        <p>SMS 알림 설정을 불러오는 중...</p>
      </main>
    );
  }

  return (
    <main
      style={{
        maxWidth: 560,
        margin: "60px auto",
        padding: 24,
        fontFamily: "sans-serif",
      }}
    >
      <button
        type="button"
        onClick={() => router.push("/")}
        style={{
          marginBottom: 24,
          cursor: "pointer",
          padding: "8px 14px",
        }}
      >
        ← 대시보드로 돌아가기
      </button>

      <h1 style={{ fontSize: 28, fontWeight: 700 }}>
        SMS 알림 설정
      </h1>

      <p style={{ color: "#666", lineHeight: 1.7 }}>
        매월 구독 서비스 사용량 설문을 잊지 않도록
        휴대전화 문자 알림을 신청할 수 있습니다.
      </p>

      <div style={{ marginTop: 32 }}>
        <label
          htmlFor="phone"
          style={{ display: "block", marginBottom: 10 }}
        >
          휴대전화 번호
        </label>

        <input
          id="phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="01012345678"
          disabled={settings?.phone_verified}
          style={{
            width: "100%",
            padding: 14,
            border: "1px solid #ccc",
            borderRadius: 8,
            boxSizing: "border-box",
          }}
        />
      </div>

      <label
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          marginTop: 24,
          lineHeight: 1.6,
        }}
      >
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />

        <span>
          월간 구독 사용량 설문 안내를 위한
          SMS 알림 수신에 동의합니다.
        </span>
      </label>

      <p
        style={{
          fontSize: 13,
          color: "#777",
          marginTop: 12,
        }}
      >
        현재는 전화번호 임시 저장 단계입니다.
        실제 문자 알림은 번호 인증과 발송 서비스
        연동이 완료된 이후 활성화됩니다.
      </p>

      <button
        type="button"
        onClick={handleSave}
        disabled={saving || settings?.phone_verified}
        style={{
          width: "100%",
          marginTop: 24,
          padding: 14,
          background: "#2563eb",
          color: "white",
          border: "none",
          borderRadius: 8,
          cursor: "pointer",
          opacity: saving ? 0.6 : 1,
        }}
      >
        {saving ? "저장 중..." : "전화번호 임시 저장"}
      </button>

      {message && (
        <p
          role="status"
          style={{
            marginTop: 20,
            padding: 14,
            background: "#f3f4f6",
            borderRadius: 8,
            lineHeight: 1.6,
            color: "#111827",
          }}
        >
          {message}
        </p>
      )}
    </main>
  );
}
