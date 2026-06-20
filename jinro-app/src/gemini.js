const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";

export async function generateJson({
  apiKey,
  model,
  prompt,
  signal,
  temperature = 0.72,
  maxOutputTokens = 512,
  timeoutMs = 12000
}) {
  if (!apiKey) {
    throw new Error("Gemini APIキーが保存されていません。");
  }

  const modelName = normalizeModel(model);
  const timeoutController = new AbortController();
  let timedOut = false;
  let userAborted = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);
  const abortFromUser = () => {
    userAborted = true;
    timeoutController.abort();
  };

  if (signal) {
    if (signal.aborted) {
      abortFromUser();
    } else {
      signal.addEventListener("abort", abortFromUser, { once: true });
    }
  }

  try {
  const response = await fetch(`${API_ROOT}/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    signal: timeoutController.signal,
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: "You are a strict JSON generator for a Japanese werewolf browser game."
          }
        ]
      },
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature,
        topP: 0.9,
        maxOutputTokens,
        responseMimeType: "application/json"
      }
    })
  });

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const errorBody = await response.json();
      message = errorBody?.error?.message || message;
    } catch {
      // Keep the HTTP status message.
    }
    const error = new Error(`Gemini APIエラー: ${message}`);
    error.status = response.status;
    const retryAfter = Number(response.headers.get("retry-after"));
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      error.retryAfterMs = retryAfter * 1000;
    }
    throw error;
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
  return parseJson(text);
  } catch (error) {
    if (userAborted) {
      throw new DOMException("処理を停止しました。", "AbortError");
    }
    if (timedOut) {
      throw new Error(`Gemini APIが${Math.round(timeoutMs / 1000)}秒以内に応答しませんでした。`);
    }
    if (error instanceof TypeError) {
      throw new Error("Gemini APIに接続できません。ネットワークまたはAPIキー制限を確認してください。");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abortFromUser);
  }
}

function normalizeModel(model) {
  return (model || "gemini-3.1-flash-lite").trim().replace(/^models\//, "");
}

function parseJson(text) {
  const trimmed = text.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("Geminiの応答をJSONとして解析できませんでした。");
  }
}
