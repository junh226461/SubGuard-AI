
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.error("GEMINI_API_KEY가 설정되지 않았습니다.");
  process.exit(1);
}

const ai = new GoogleGenAI({
  apiKey,
});

try {
  const models = await ai.models.list();

  console.log("=== Gemini 사용 가능 모델 ===");

  for await (const model of models) {
    if (model.supportedActions?.includes("generateContent")) {
      console.log(model.name);
    }
  }
} catch (error) {
  console.error("모델 목록 조회 실패:", error);
}
