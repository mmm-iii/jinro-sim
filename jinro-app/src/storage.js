export const DEFAULT_MODEL = "gemini-3.1-flash-lite";

const SETTINGS_KEY = "jinro.gemini.settings.v1";
const GAME_KEY = "jinro.game.state.v1";

export function loadSettings() {
  const fallback = { apiKey: "", model: DEFAULT_MODEL };
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    return {
      apiKey: typeof stored?.apiKey === "string" ? stored.apiKey : "",
      model: typeof stored?.model === "string" && stored.model.trim() ? stored.model : DEFAULT_MODEL
    };
  } catch {
    return fallback;
  }
}

export function saveSettings(settings) {
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({
      apiKey: settings.apiKey || "",
      model: settings.model || DEFAULT_MODEL
    })
  );
}

export function clearApiKey() {
  const settings = loadSettings();
  saveSettings({ ...settings, apiKey: "" });
}

export function loadGame() {
  try {
    const stored = JSON.parse(localStorage.getItem(GAME_KEY) || "null");
    return stored && stored.version === 1 && stored.privateKnowledge ? stored : null;
  } catch {
    return null;
  }
}

export function saveGame(game) {
  localStorage.setItem(GAME_KEY, JSON.stringify(game));
}
