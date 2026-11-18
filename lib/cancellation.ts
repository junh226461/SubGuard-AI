
// lib/cancellation.ts

// 서비스별 공식 해지 안내 페이지
// 실제 해지 가능 여부와 경로는 서비스 정책에 따라 달라질 수 있습니다.

const cancellationPages: Record<string, string> = {
  netflix: "https://www.netflix.com/cancelplan",
  spotify: "https://www.spotify.com/account/subscription/",
  youtube: "https://www.youtube.com/paid_memberships",
  disney: "https://www.disneyplus.com/account",
  adobe: "https://account.adobe.com/plans",
  chatgpt: "https://chatgpt.com/#settings",
};

// 서비스명으로 해지 안내 URL 찾기
export function getCancellationUrl(
  serviceName: string
): string | null {
  const normalized = serviceName
    .trim()
    .toLowerCase();

  if (normalized.includes("netflix")) {
    return cancellationPages.netflix;
  }

  if (normalized.includes("spotify")) {
    return cancellationPages.spotify;
  }

  if (
    normalized.includes("youtube") ||
    normalized.includes("유튜브")
  ) {
    return cancellationPages.youtube;
  }

  if (
    normalized.includes("disney") ||
    normalized.includes("디즈니")
  ) {
    return cancellationPages.disney;
  }

  if (normalized.includes("adobe")) {
    return cancellationPages.adobe;
  }

  if (normalized.includes("chatgpt")) {
    return cancellationPages.chatgpt;
  }

  return null;
}
