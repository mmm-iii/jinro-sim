import {
  PHASE_LABELS,
  addGuardRecord,
  addInspectionResult,
  addPrivateMemory,
  addPublicLog,
  advanceToNextDay,
  advanceToNight,
  advanceToVoting,
  aliveCharacters,
  allowedGuardTargets,
  allowedSeerTargets,
  allowedVoteTargets,
  allowedWerewolfTargets,
  checkWinner,
  chooseRandom,
  createGame,
  findCharacter,
  killCharacter,
  publicName,
  recordVote,
  resolveVotes,
  roleLabel
} from "./game.js";
import {
  buildDiscussionPrompt,
  buildGuardPrompt,
  buildSeerPrompt,
  buildVotePrompt,
  buildWerewolfPrompt
} from "./prompting.js";
import { generateJson } from "./gemini.js";
import { DEFAULT_MODEL, clearApiKey, loadGame, loadSettings, saveGame, saveSettings } from "./storage.js";

const elements = {
  settingsPanel: document.getElementById("settingsPanel"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  modelInput: document.getElementById("modelInput"),
  saveSettingsButton: document.getElementById("saveSettingsButton"),
  clearKeyButton: document.getElementById("clearKeyButton"),
  settingsStatus: document.getElementById("settingsStatus"),
  keyStatus: document.getElementById("keyStatus"),
  knowledgeToggle: document.getElementById("knowledgeToggle"),
  knowledgePanel: document.getElementById("knowledgePanel"),
  phasePill: document.getElementById("phasePill"),
  dayValue: document.getElementById("dayValue"),
  aliveValue: document.getElementById("aliveValue"),
  voteValue: document.getElementById("voteValue"),
  winBanner: document.getElementById("winBanner"),
  nextActionText: document.getElementById("nextActionText"),
  newGameButton: document.getElementById("newGameButton"),
  primaryActionButton: document.getElementById("primaryActionButton"),
  discussionButton: document.getElementById("discussionButton"),
  goVotingButton: document.getElementById("goVotingButton"),
  runVoteButton: document.getElementById("runVoteButton"),
  runNightButton: document.getElementById("runNightButton"),
  stopButton: document.getElementById("stopButton"),
  busyText: document.getElementById("busyText"),
  joinPanel: document.getElementById("joinPanel"),
  playerPanel: document.getElementById("playerPanel"),
  playerBadge: document.getElementById("playerBadge"),
  playerSelect: document.getElementById("playerSelect"),
  joinPlayerButton: document.getElementById("joinPlayerButton"),
  playerStatus: document.getElementById("playerStatus"),
  playerActionPanel: document.getElementById("playerActionPanel"),
  playerRoleValue: document.getElementById("playerRoleValue"),
  playerPrivateList: document.getElementById("playerPrivateList"),
  playerSpeechInput: document.getElementById("playerSpeechInput"),
  playerSpeechButton: document.getElementById("playerSpeechButton"),
  playerVoteSelect: document.getElementById("playerVoteSelect"),
  playerVoteButton: document.getElementById("playerVoteButton"),
  playerNightLabel: document.getElementById("playerNightLabel"),
  playerNightSelect: document.getElementById("playerNightSelect"),
  playerNightButton: document.getElementById("playerNightButton"),
  rosterList: document.getElementById("rosterList"),
  publicLog: document.getElementById("publicLog"),
  logCount: document.getElementById("logCount"),
  logPhaseText: document.getElementById("logPhaseText"),
  logCountText: document.getElementById("logCountText"),
  logNextText: document.getElementById("logNextText"),
  votePanel: document.getElementById("votePanel"),
  voteList: document.getElementById("voteList"),
  votePhaseLabel: document.getElementById("votePhaseLabel"),
  knowledgeList: document.getElementById("knowledgeList"),
  statusTabButton: document.getElementById("statusTabButton"),
  logTabButton: document.getElementById("logTabButton"),
  impactOverlay: document.getElementById("impactOverlay"),
  impactKicker: document.getElementById("impactKicker"),
  impactTitle: document.getElementById("impactTitle"),
  impactDetail: document.getElementById("impactDetail"),
  impactCloseButton: document.getElementById("impactCloseButton")
};

let settings = loadSettings();
let game = loadGame() || createGame();
let busy = false;
let abortController = null;
let fallbackCount = 0;
let lastShownImpactId = sessionStorage.getItem("jinro.lastImpactEventId") || "";

const REQUEST_TIMEOUT_MS = 20000;
const AI_REQUEST_INTERVAL_MS = 4300;
const AI_RETRY_COUNT = 2;
const AI_RETRY_BASE_MS = 4500;
const MIN_DISCUSSION_ROUNDS = 2;
const MAX_DISCUSSION_ROUNDS = 3;
const LOW_SPEECH_THRESHOLD = 1;

let lastAiRequestAt = Number(localStorage.getItem("jinro.lastAiRequestAt")) || 0;

init();

function init() {
  if (!Object.hasOwn(game, "playerId")) {
    game.playerId = null;
  }
  if (!game.discussionRound) {
    game.discussionRound = 1;
  }
  ensureRuntimeGameFields();

  elements.apiKeyInput.value = settings.apiKey;
  elements.modelInput.value = settings.model || DEFAULT_MODEL;

  elements.saveSettingsButton.addEventListener("click", handleSaveSettings);
  elements.clearKeyButton.addEventListener("click", handleClearKey);
  elements.knowledgeToggle.addEventListener("click", toggleKnowledgePanel);
  elements.newGameButton.addEventListener("click", () => {
    game = createGame();
    ensureRuntimeGameFields();
    persistAndRender("新しい村を作成しました。参加キャラクターを選び直してください。");
  });
  elements.primaryActionButton.addEventListener("click", handlePrimaryAction);
  elements.joinPlayerButton.addEventListener("click", joinAsPlayer);
  elements.playerSelect.addEventListener("change", updateJoinButtonState);
  elements.playerSpeechButton.addEventListener("click", addPlayerSpeech);
  elements.playerVoteSelect.addEventListener("change", updatePlayerVoteSubmitState);
  elements.playerVoteButton.addEventListener("click", submitPlayerVote);
  elements.playerNightButton.addEventListener("click", submitPlayerNightAction);
  elements.discussionButton.addEventListener("click", runDiscussionFlow);
  elements.goVotingButton.addEventListener("click", () => {
    advanceToVoting(game);
    persistAndRender("投票フェーズに移りました。");
  });
  elements.runVoteButton.addEventListener("click", runVotingFlow);
  elements.runNightButton.addEventListener("click", runNightFlow);
  elements.stopButton.addEventListener("click", () => abortController?.abort());
  elements.statusTabButton.addEventListener("click", () => setActiveView("status"));
  elements.logTabButton.addEventListener("click", () => setActiveView("log"));
  elements.impactCloseButton.addEventListener("click", dismissImpact);
  elements.impactOverlay.addEventListener("click", (event) => {
    if (event.target === elements.impactOverlay) dismissImpact();
  });

  registerServiceWorker();

  setActiveView("log");
  persistAndRender();
}

function handleSaveSettings() {
  settings = {
    apiKey: elements.apiKeyInput.value.trim(),
    model: elements.modelInput.value.trim() || DEFAULT_MODEL
  };
  saveSettings(settings);
  render("設定を保存しました。");
}

function handleClearKey() {
  clearApiKey();
  settings = loadSettings();
  elements.apiKeyInput.value = "";
  elements.modelInput.value = settings.model || DEFAULT_MODEL;
  render("APIキーを削除しました。");
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;

  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    location.reload();
  });

  navigator.serviceWorker.register("./service-worker.js").then((registration) => {
    registration.update().catch(() => {});
    if (registration.waiting) {
      registration.waiting.postMessage({ type: "SKIP_WAITING" });
    }
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          worker.postMessage({ type: "SKIP_WAITING" });
        }
      });
    });
  }).catch(() => {});
}

function ensureRuntimeGameFields() {
  if (!Object.hasOwn(game, "playerId")) game.playerId = null;
  if (!game.discussionRound) game.discussionRound = 1;
  game.awaitingPlayer = game.awaitingPlayer || null;
  game.discussionQueue = Array.isArray(game.discussionQueue) ? game.discussionQueue : [];
  game.voteQueue = Array.isArray(game.voteQueue) ? game.voteQueue : [];
  game.discussionSpokenCount = Number.isFinite(game.discussionSpokenCount) ? game.discussionSpokenCount : 0;
  game.nightActions = Array.isArray(game.nightActions) ? game.nightActions : [];
  game.impactEvent = game.impactEvent || null;
}

function toggleKnowledgePanel() {
  const willOpen = !elements.knowledgePanel.classList.contains("is-open");
  if (willOpen) {
    const allowed = window.confirm(
      "監査を開くと、全員の役職・非公開情報・夜行動が見えます。参加中はゲーム内容のネタバレになります。開きますか？"
    );
    if (!allowed) return;
  }
  elements.knowledgePanel.classList.toggle("is-open");
}

async function handlePrimaryAction() {
  if (busy) return;
  ensureRuntimeGameFields();

  if (game.phase === "ended") {
    render("ゲームは終了しています。新しい村は「新しい村」から開始できます。");
    return;
  }

  if (isAwaitingPlayerAction("speech")) {
    await submitPlayerSpeechFromInput({ allowEmpty: true, continueFlow: true });
    return;
  }
  if (isAwaitingPlayerAction("vote")) {
    await submitPlayerVote({ continueFlow: true });
    return;
  }
  if (isAwaitingPlayerAction("night")) {
    await submitPlayerNightAction({ continueFlow: true });
    return;
  }

  if (game.phase === "day") {
    await runDiscussionFlow();
  } else if (game.phase === "voting") {
    await runVotingFlow();
  } else if (game.phase === "night") {
    await runNightFlow();
  }
}

function joinAsPlayer() {
  if (game.playerId) {
    render("参加キャラクターはこの村では固定です。変更する場合は新しい村を作成してください。");
    return;
  }
  if (!canChoosePlayer()) {
    render("参加者を選べるのは、村を進める前だけです。新しい村で選び直してください。");
    return;
  }
  const selectedId = elements.playerSelect.value;
  const character = findCharacter(game, selectedId);
  if (!character) {
    render("参加するキャラクターを選んでください。");
    return;
  }

  game.playerId = character.id;
  addPrivateMemory(game, character.id, `${character.name} として参加を開始した。`);
  setRoleRevealImpact(character);
  setActiveView("log");
  persistAndRender(`${character.name} として参加します。`);
}

async function addPlayerSpeech() {
  await submitPlayerSpeechFromInput({ allowEmpty: false, continueFlow: true });
}

async function submitPlayerSpeechFromInput({ allowEmpty = false, continueFlow = true } = {}) {
  const player = getPlayerCharacter();
  const text = elements.playerSpeechInput.value.trim();
  if (!player || !player.alive || game.phase !== "day") {
    render("昼会議中の生存プレイヤーだけ発言できます。");
    return false;
  }
  if (!isAwaitingPlayerAction("speech")) {
    render("あなたの発言順が来たら発言できます。");
    return false;
  }
  if (!text) {
    const canPass = allowEmpty && (game.awaitingPlayer?.round || 1) >= 2;
    if (!canPass) {
      render("1巡目は短くても発言してください。2巡目以降は「次へ」で見送れます。");
      return false;
    }
    addPrivateMemory(game, player.id, `Day ${game.day}: この発言順は見送った。`);
    game.awaitingPlayer = null;
    elements.playerSpeechInput.value = "";
    persistAndRender(`${player.name} の発言順を見送りました。`);
    if (continueFlow) await runDiscussionFlow();
    return true;
  }

  addPublicLog(game, {
    kind: "speech",
    speakerId: player.id,
    speakerName: player.name,
    text: clampText(text, 180, "")
  });
  addPrivateMemory(game, player.id, `自分の発言: ${clampText(text, 120, "")}`);
  game.discussionSpokenCount = (game.discussionSpokenCount || 0) + 1;
  game.awaitingPlayer = null;
  elements.playerSpeechInput.value = "";
  persistAndRender(`${player.name} として発言しました。`);
  if (continueFlow) await runDiscussionFlow();
  return true;
}

async function submitPlayerVote(options = {}) {
  if (options instanceof Event) options = {};
  const { continueFlow = true } = options;
  const player = getPlayerCharacter();
  const targetId = elements.playerVoteSelect.value;
  const target = findCharacter(game, targetId);
  if (!player || !player.alive || game.phase !== "voting") {
    render("投票フェーズ中の生存プレイヤーだけ投票できます。");
    return false;
  }
  if (!isAwaitingPlayerAction("vote")) {
    render("あなたの投票順が来たら投票できます。");
    return false;
  }
  if (!target) {
    render("投票先を選んでください。");
    return false;
  }
  game.votes = game.votes.filter((vote) => vote.voterId !== player.id);
  recordVote(game, player.id, target.id, "プレイヤー投票");
  game.awaitingPlayer = null;
  persistAndRender("投票を受け付けました。投票内容は締切まで非公開です。");
  if (continueFlow) await runVotingFlow();
  return true;
}

async function submitPlayerNightAction(options = {}) {
  if (options instanceof Event) options = {};
  const { continueFlow = true } = options;
  const player = getPlayerCharacter();
  const actionType = playerNightActionType(player);
  const targetId = elements.playerNightSelect.value;
  const target = findCharacter(game, targetId);
  if (!player || !player.alive || game.phase !== "night" || !actionType) {
    render("あなたの夜行動はありません。");
    return false;
  }
  if (!isAwaitingPlayerAction("night")) {
    render("夜行動が必要になった時点で対象を選べます。");
    return false;
  }
  if (!target) {
    render("夜行動の対象を選んでください。");
    return false;
  }

  game.nightActions = (game.nightActions || []).filter((action) => action.actorId !== player.id);
  game.nightActions.push({
    actorId: player.id,
    actorName: player.name,
    type: actionType,
    targetId: target.id,
    targetName: target.name
  });
  addPrivateMemory(game, player.id, `夜行動を決定: ${target.name}`);
  game.awaitingPlayer = null;
  persistAndRender(`${target.name} を夜行動の対象にしました。`);
  if (continueFlow) await runNightFlow();
  return true;
}

async function runDiscussionRound() {
  if (game.phase !== "day") return;
  syncSettingsFromInputs();
  const round = game.discussionRound || 1;
  const allowPass = round >= 2;
  await runBusy(`昼会議 ${round}巡目を生成中`, async (signal) => {
    let spokenCount = 0;
    for (const character of aliveCharacters(game)) {
      throwIfAborted(signal);
      if (isPlayerCharacter(character.id)) {
        if (round === 1) {
          addPrivateMemory(game, character.id, `Day ${game.day}: 昼会議は自分で発言する。`);
        }
        continue;
      }
      setBusyText("発言を生成中");
      const prompt = buildDiscussionPrompt(game, character.id, { allowPass, finalRound: round >= MAX_DISCUSSION_ROUNDS });
      const result = await generateJsonWithFallback({
        label: `${character.name} の発言`,
        prompt,
        signal,
        maxOutputTokens: 220,
        fallback: () => buildDiscussionFallback(character, allowPass)
      });
      if (allowPass && result.wantsToSpeak === false) {
        addPrivateMemory(game, character.id, clampText(result.memoryNote, 120, `Day ${game.day} ${round}巡目は発言を見送った。`));
        addAuditMemory(game, character.id, result.auditNote, `発言見送り。比較材料を継続確認。`);
        persistAndRender(`${character.name} は発言を見送りました。`);
        continue;
      }
      const speech = clampText(result.speech, 220, `${character.name}は状況を見直したいと考えています。`);
      addPublicLog(game, {
        kind: "speech",
        speakerId: character.id,
        speakerName: character.name,
        text: speech
      });
      spokenCount += 1;
      addPrivateMemory(game, character.id, clampText(result.memoryNote, 120, `Day ${game.day}の発言を終えた。`));
      addAuditMemory(game, character.id, result.auditNote, `発言判断: 公開ログから次の評価を更新。`);
      persistAndRender(`${character.name} の発言を追加しました。`);
    }
    if (allowPass && spokenCount === 0) {
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: `${round}巡目はAI側の発言希望者がいませんでした。`
      });
    }
    if (shouldCloseDiscussion(round, spokenCount)) {
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: `昼会議は${round}巡で締めます。投票に進みます。`
      });
      advanceToVoting(game);
      return;
    }
    game.discussionRound = round + 1;
  });
}

async function runVoting() {
  if (game.phase !== "voting") return;
  syncSettingsFromInputs();
  const playerVote = game.playerId ? game.votes.find((vote) => vote.voterId === game.playerId) : null;
  game.votes = playerVote ? [playerVote] : [];
  await runBusy("AI投票を実行中", async (signal) => {
    for (const character of aliveCharacters(game)) {
      throwIfAborted(signal);
      if (isPlayerCharacter(character.id)) continue;
      const targetOptions = allowedVoteTargets(game, character.id);
      if (!targetOptions.length) continue;
      setBusyText("投票を処理中");
      const result = await generateJsonWithFallback({
        label: `${character.name} の投票`,
        prompt: buildVotePrompt(game, character.id, targetOptions),
        signal,
        temperature: 0.45,
        maxOutputTokens: 260,
        allowFallback: false,
        validate: (result) => validateChoiceResult(result, targetOptions, `${character.name} の投票`),
        fallback: () => buildVoteFallback(character, targetOptions)
      });
      const targetId = chooseTarget(result.targetId, targetOptions);
      const reason = clampText(result.reason, 120, "自陣営の勝率から最も有利な投票先と判断。");
      recordVote(game, character.id, targetId, reason);
      addPrivateMemory(game, character.id, `非公開投票理由: ${publicName(game, targetId)}へ投票。${reason}`);
      addAuditMemory(game, character.id, `実投票: ${publicName(game, targetId)}。${result.auditNote || ""}`, `投票判断: ${publicName(game, targetId)} を選択。`);
      addPublicLog(game, {
        kind: "vote",
        voterId: character.id,
        voterName: character.name,
        targetId,
        targetName: publicName(game, targetId),
        speakerId: character.id,
        speakerName: character.name,
        text: `${character.name} は ${publicName(game, targetId)} に投票しました。`
      });
      persistAndRender(`${character.name} が投票しました。`);
    }

    const eliminated = resolveVotes(game);
    if (eliminated) {
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: `${eliminated.name} が処刑されました。役職は公開されません。`
      });
      setImpactEvent("eliminated", "処刑", `${eliminated.name} が処刑されました。`, "役職は公開されません。");
    }

    const winner = checkWinner(game);
    if (winner) {
      setWinnerImpact(winner);
    } else {
      advanceToNight(game);
    }
    persistAndRender("投票結果を反映しました。");
  });
}

async function runNight() {
  if (game.phase !== "night") return;
  syncSettingsFromInputs();
  await runBusy("夜行動を解決中", async (signal) => {
    const playerCharacter = getPlayerCharacter();
    const playerNightAction = getPlayerNightAction();
    const guard = aliveCharacters(game).find((character) => character.role === "bodyguard");
    const seer = aliveCharacters(game).find((character) => character.role === "seer");
    const wolf = playerCharacter?.role === "werewolf" && playerCharacter.alive
      ? playerCharacter
      : aliveCharacters(game).find((character) => character.role === "werewolf");

    let protectedId = null;
    if (guard) {
      const targetOptions = allowedGuardTargets(game, guard.id);
      if (targetOptions.length) {
        if (isPlayerCharacter(guard.id)) {
          protectedId = playerNightAction?.type === "guard" ? playerNightAction.targetId : null;
        } else {
          setBusyText("夜行動を処理中");
          const result = await generateJsonWithFallback({
            label: "夜行動",
            prompt: buildGuardPrompt(game, guard.id, targetOptions),
            signal,
            temperature: 0.42,
            maxOutputTokens: 160,
            allowFallback: false,
            validate: (result) => validateChoiceResult(result, targetOptions, "騎士の護衛先"),
            fallback: () => buildChoiceFallback(targetOptions, "発言から守る価値が高いと判断。")
          });
          protectedId = chooseTarget(result.targetId, targetOptions);
        }
        addGuardRecord(game, guard.id, protectedId);
        addPrivateMemory(game, guard.id, `今夜は ${publicName(game, protectedId)} を護衛した。`);
      }
    }

    if (seer) {
      const targetOptions = allowedSeerTargets(game, seer.id);
      if (targetOptions.length) {
        let targetId = null;
        if (isPlayerCharacter(seer.id)) {
          targetId = playerNightAction?.type === "seer" ? playerNightAction.targetId : null;
        } else {
          setBusyText("夜行動を処理中");
          const result = await generateJsonWithFallback({
            label: "夜行動",
            prompt: buildSeerPrompt(game, seer.id, targetOptions),
            signal,
            temperature: 0.38,
            maxOutputTokens: 160,
            allowFallback: false,
            validate: (result) => validateChoiceResult(result, targetOptions, "占い師の占い先"),
            fallback: () => buildChoiceFallback(targetOptions, "発言の伸び方を確認したい。")
          });
          targetId = chooseTarget(result.targetId, targetOptions);
        }
        const target = findCharacter(game, targetId);
        addInspectionResult(game, seer.id, targetId, target?.role === "werewolf");
        addPrivateMemory(
          game,
          seer.id,
          `${target?.name || targetId} の占い結果は「${target?.role === "werewolf" ? "人狼" : "人狼ではない"}」。`
        );
      }
    }

    let attackedId = null;
    if (wolf) {
      const targetOptions = allowedWerewolfTargets(game);
      if (targetOptions.length) {
        if (isPlayerCharacter(wolf.id)) {
          attackedId = playerNightAction?.type === "werewolf" ? playerNightAction.targetId : null;
        } else {
          setBusyText("夜行動を処理中");
          const result = await generateJsonWithFallback({
            label: "夜行動",
            prompt: buildWerewolfPrompt(game, wolf.id, targetOptions),
            signal,
            temperature: 0.46,
            maxOutputTokens: 160,
            allowFallback: false,
            validate: (result) => validateChoiceResult(result, targetOptions, "人狼の襲撃先"),
            fallback: () => buildChoiceFallback(targetOptions, "議論を主導しそうな位置を落としたい。")
          });
          attackedId = chooseTarget(result.targetId, targetOptions);
        }
        addPrivateMemory(game, wolf.id, `今夜の襲撃候補は ${publicName(game, attackedId)}。`);
      }
    }

    advanceToNextDay(game);

    if (attackedId && attackedId !== protectedId) {
      killCharacter(game, attackedId);
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: `朝になりました。${publicName(game, attackedId)} が襲撃されました。`
      });
      setImpactEvent("attacked", "襲撃", `${publicName(game, attackedId)} が襲撃されました。`, `Day ${game.day} の朝になりました。`);
    } else {
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: "朝になりました。昨夜の犠牲者はいません。"
      });
      setImpactEvent("saved", "平和", "昨夜の犠牲者はいません。", `Day ${game.day} の朝になりました。`);
    }

    const winner = checkWinner(game);
    if (winner) setWinnerImpact(winner);
    persistAndRender("夜行動を反映しました。");
  });
}

async function runDiscussionFlow() {
  if (game.phase !== "day" || busy) return;
  ensureRuntimeGameFields();
  if (isAwaitingPlayerAction("speech")) {
    render("あなたの発言順です。発言欄に入力して次へ進んでください。");
    return;
  }

  syncSettingsFromInputs();
  const round = game.discussionRound || 1;
  const allowPass = round >= 2;
  if (!game.discussionQueue.length) {
    game.discussionQueue = buildTurnQueue(aliveCharacters(game));
    game.discussionSpokenCount = 0;
  }

  await runBusy(`昼会議 ${round}巡目を進行中`, async (signal) => {
    while (game.discussionQueue.length) {
      throwIfAborted(signal);
      const characterId = game.discussionQueue.shift();
      const character = findCharacter(game, characterId);
      if (!character?.alive) continue;

      if (isPlayerCharacter(character.id)) {
        if (round === 1) {
          addPrivateMemory(game, character.id, `Day ${game.day}: 自分の発言順になった。`);
        }
        game.awaitingPlayer = { type: "speech", characterId: character.id, round };
        persistAndRender(`${character.name} の発言順です。`);
        return;
      }

      setBusyText("発言を生成中");
      const prompt = buildDiscussionPrompt(game, character.id, { allowPass, finalRound: round >= MAX_DISCUSSION_ROUNDS });
      const result = await generateJsonWithFallback({
        label: `${character.name} の発言`,
        prompt,
        signal,
        maxOutputTokens: 220,
        fallback: () => buildDiscussionFallback(character, allowPass)
      });

      if (allowPass && result.wantsToSpeak === false) {
        addPrivateMemory(game, character.id, clampText(result.memoryNote, 120, `Day ${game.day} ${round}巡目は発言を見送った。`));
        addAuditMemory(game, character.id, result.auditNote, `発言見送り。比較材料を継続確認。`);
        persistAndRender(`${character.name} の思考を更新しました。`);
        continue;
      }

      const speech = clampText(result.speech, 220, `${character.name}は公開情報から判断を保留しています。`);
      addPublicLog(game, {
        kind: "speech",
        speakerId: character.id,
        speakerName: character.name,
        text: speech
      });
      game.discussionSpokenCount = (game.discussionSpokenCount || 0) + 1;
      addPrivateMemory(game, character.id, clampText(result.memoryNote, 120, `Day ${game.day}の発言を終えた。`));
      addAuditMemory(game, character.id, result.auditNote, `発言判断: 公開ログから次の評価を更新。`);
      persistAndRender(`${character.name} の発言を追加しました。`);
    }

    const spokenCount = game.discussionSpokenCount || 0;
    game.discussionQueue = [];
    game.discussionSpokenCount = 0;
    if (allowPass && spokenCount === 0) {
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: `${round}巡目の追加発言はありませんでした。`
      });
    }
    if (shouldCloseDiscussion(round, spokenCount)) {
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: `昼会議は${round}巡で締めます。投票に進みます。`
      });
      advanceToVoting(game);
      return;
    }
    game.discussionRound = round + 1;
    addPublicLog(game, {
      kind: "system",
      speakerId: "system",
      speakerName: "進行",
      text: `${round + 1}巡目の発言希望を確認します。`
    });
  });
}

async function runVotingFlow() {
  if (game.phase !== "voting" || busy) return;
  ensureRuntimeGameFields();
  if (isAwaitingPlayerAction("vote")) {
    render("あなたの投票順です。投票先を選んで次へ進んでください。");
    return;
  }

  syncSettingsFromInputs();
  if (!game.voteQueue.length) {
    game.voteQueue = buildTurnQueue(aliveCharacters(game));
  }

  await runBusy("投票を進行中", async (signal) => {
    while (game.voteQueue.length) {
      throwIfAborted(signal);
      const characterId = game.voteQueue.shift();
      const character = findCharacter(game, characterId);
      if (!character?.alive || game.votes.some((vote) => vote.voterId === character.id)) continue;

      if (isPlayerCharacter(character.id)) {
        game.awaitingPlayer = { type: "vote", characterId: character.id };
        persistAndRender(`${character.name} の投票順です。`);
        return;
      }

      const targetOptions = allowedVoteTargets(game, character.id);
      if (!targetOptions.length) continue;
      setBusyText("投票を処理中");
      const result = await generateJsonWithFallback({
        label: `${character.name} の投票`,
        prompt: buildVotePrompt(game, character.id, targetOptions),
        signal,
        temperature: 0.45,
        maxOutputTokens: 260,
        allowFallback: false,
        validate: (result) => validateChoiceResult(result, targetOptions, `${character.name} の投票`),
        fallback: () => buildVoteFallback(character, targetOptions)
      });
      const targetId = chooseTarget(result.targetId, targetOptions);
      const reason = clampText(result.reason, 120, "自陣営の勝率から最も有利な投票先と判断。");
      recordVote(game, character.id, targetId, reason);
      addPrivateMemory(game, character.id, `非公開投票理由: ${publicName(game, targetId)}へ投票。${reason}`);
      addAuditMemory(game, character.id, `実投票: ${publicName(game, targetId)}。${result.auditNote || ""}`, `投票判断: ${publicName(game, targetId)} を選択。`);
      persistAndRender("投票を受け付けました。投票内容は締切まで非公開です。");
    }

    game.voteQueue = [];
    publishVoteLogs();
    const eliminated = resolveVotes(game);
    if (eliminated) {
      addPublicLog(game, {
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: `${eliminated.name} が処刑されました。役職は公開されません。`
      });
      setImpactEvent("eliminated", "処刑", `${eliminated.name} が処刑されました。`, "役職は公開されません。");
    }

    const winner = checkWinner(game);
    if (winner) {
      setWinnerImpact(winner);
    } else {
      advanceToNight(game);
    }
    persistAndRender("投票結果を反映しました。");
  });
}

async function runNightFlow() {
  if (game.phase !== "night" || busy) return;
  ensureRuntimeGameFields();
  if (isAwaitingPlayerAction("night")) {
    render("あなたの夜行動です。対象を選んで次へ進んでください。");
    return;
  }

  const player = getPlayerCharacter();
  if (playerNeedsNightAction()) {
    game.awaitingPlayer = {
      type: "night",
      characterId: player.id,
      actionType: playerNightActionType(player)
    };
    persistAndRender(`${player.name} の夜行動です。`);
    return;
  }

  await runNight();
}

async function runBusy(label, task) {
  let finalMessage = "";
  fallbackCount = 0;
  busy = true;
  abortController = new AbortController();
  render(label);
  try {
    await task(abortController.signal);
    finalMessage = fallbackCount
      ? `処理が完了しました。${fallbackCount}件は軽量応答で補完しました。`
      : "処理が完了しました。";
  } catch (error) {
    if (error?.name === "AbortError") {
      finalMessage = "処理を停止しました。";
    } else {
      finalMessage = error?.message || "処理に失敗しました。";
    }
  } finally {
    busy = false;
    abortController = null;
    persistAndRender(finalMessage);
  }
}

function syncSettingsFromInputs() {
  const nextSettings = {
    apiKey: elements.apiKeyInput.value.trim(),
    model: elements.modelInput.value.trim() || DEFAULT_MODEL
  };

  if (nextSettings.apiKey !== settings.apiKey || nextSettings.model !== settings.model) {
    settings = nextSettings;
    saveSettings(settings);
  }
}

async function generateJsonWithFallback({
  label,
  prompt,
  signal,
  temperature = 0.72,
  maxOutputTokens = 180,
  allowFallback = true,
  validate = null,
  fallback
}) {
  if (!settings.apiKey) {
    throw new Error("Gemini APIキーが未保存です。");
  }

  let lastError = null;
  for (let attempt = 0; attempt <= AI_RETRY_COUNT; attempt += 1) {
    try {
      if (attempt > 0) {
        setBusyText(`${label}を再試行中です (${attempt}/${AI_RETRY_COUNT})。`);
      }
      await waitForAiSlot(signal);
      noteAiRequestStart();
      const result = await generateJson({
        apiKey: settings.apiKey,
        model: settings.model,
        prompt,
        signal,
        temperature,
        maxOutputTokens,
        timeoutMs: REQUEST_TIMEOUT_MS
      });
      return validate ? validate(result) : result;
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError") throw error;
      lastError = error;
      if (attempt >= AI_RETRY_COUNT || !shouldRetryAiError(error)) {
        break;
      }
      const retryMs = getRetryDelayMs(error, attempt);
      setBusyText(`${label}のAPI応答を${Math.ceil(retryMs / 1000)}秒後に再試行します。`);
      await sleepWithAbort(retryMs, signal);
    }
  }

  if (fallback && allowFallback) {
    fallbackCount += 1;
    setBusyText("API応答の再試行に失敗したため、発言だけ軽量応答で補完します。");
    const fallbackResult = fallback(lastError);
    return validate ? validate(fallbackResult) : fallbackResult;
  }

  throw new Error(`${label}のAPI応答に失敗しました。ランダム代替は行わず停止しました。少し待ってから再実行してください。${lastError?.message ? ` (${lastError.message})` : ""}`);
}

async function waitForAiSlot(signal) {
  const waitMs = Math.max(0, AI_REQUEST_INTERVAL_MS - (Date.now() - lastAiRequestAt));
  if (!waitMs) return;
  if (waitMs > 500) {
    setBusyText(`Geminiのレート制限回避で${Math.ceil(waitMs / 1000)}秒待機中です。`);
  }
  await sleepWithAbort(waitMs, signal);
}

function noteAiRequestStart() {
  lastAiRequestAt = Date.now();
  localStorage.setItem("jinro.lastAiRequestAt", String(lastAiRequestAt));
}

function shouldRetryAiError(error) {
  if (error?.retryable) return true;
  if ([408, 409, 425, 429, 500, 502, 503, 504].includes(error?.status)) return true;
  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("429") ||
    message.includes("rate") ||
    message.includes("quota") ||
    message.includes("limit") ||
    message.includes("timeout") ||
    message.includes("応答しません") ||
    message.includes("接続できません") ||
    message.includes("jsonとして解析")
  );
}

function getRetryDelayMs(error, attempt) {
  const retryAfterMs = Number(error?.retryAfterMs) || 0;
  return Math.max(retryAfterMs, AI_RETRY_BASE_MS * (attempt + 1));
}

function validateChoiceResult(result, targetOptions, label) {
  const targetId = normalizeTargetId(result?.targetId, targetOptions);
  if (!targetId) {
    const error = new Error(`${label}が候補外の対象を返しました。`);
    error.retryable = true;
    throw error;
  }
  return {
    ...result,
    targetId
  };
}

function normalizeTargetId(targetId, targetOptions) {
  const normalized = String(targetId || "").trim();
  const direct = targetOptions.find((option) => option.id === normalized);
  if (direct) return direct.id;
  const byName = targetOptions.find((option) => option.name === normalized);
  return byName?.id || null;
}

function sleepWithAbort(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("処理を停止しました。", "AbortError"));
      return;
    }
    const timeoutId = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timeoutId);
        reject(new DOMException("処理を停止しました。", "AbortError"));
      },
      { once: true }
    );
  });
}

function persistAndRender(message = "") {
  saveGame(game);
  render(message);
}

function render(message = "") {
  const player = getPlayerCharacter();
  document.body.dataset.phase = game.phase;
  document.body.dataset.joined = player ? "true" : "false";
  document.body.dataset.busy = busy ? "true" : "false";
  document.body.dataset.key = settings.apiKey ? "saved" : "missing";
  elements.keyStatus.textContent = settings.apiKey ? "保存済み" : "未保存";
  elements.keyStatus.classList.toggle("is-missing", !settings.apiKey);
  if (!settings.apiKey) elements.settingsPanel.open = true;

  elements.phasePill.textContent = PHASE_LABELS[game.phase] || game.phase;
  elements.phasePill.classList.toggle("is-night", game.phase === "night");
  elements.phasePill.classList.toggle("is-ended", game.phase === "ended");
  elements.dayValue.textContent = String(game.day);
  elements.aliveValue.textContent = String(aliveCharacters(game).length);
  elements.voteValue.textContent = String(game.votes.length);
  elements.settingsStatus.textContent = message;
  elements.busyText.textContent = busy ? message || elements.busyText.textContent : message;
  elements.nextActionText.textContent = getNextActionText();
  elements.logPhaseText.textContent = `Day ${game.day} / ${PHASE_LABELS[game.phase] || game.phase}`;
  elements.logCountText.textContent = `${aliveCharacters(game).length}人 / ${game.votes.length}票`;
  elements.logNextText.textContent = getNextActionText();

  if (game.winner) {
    elements.winBanner.hidden = false;
    elements.winBanner.textContent = game.winner === "village" ? "村人陣営の勝利です。" : "人狼陣営の勝利です。";
  } else {
    elements.winBanner.hidden = true;
  }

  renderRoster();
  renderPlayerPanel();
  renderLog();
  renderVotes();
  renderKnowledge();
  updateButtons();
  renderImpact();
}

function renderPlayerPanel() {
  const player = getPlayerCharacter();
  renderPlayerSelect(player);

  elements.joinPanel.hidden = !canChoosePlayer();
  elements.playerPanel.hidden = !player;
  elements.playerBadge.textContent = player ? player.name : "-";
  elements.playerActionPanel.hidden = !player;

  if (!player) {
    renderPlayerVoteOptions(null);
    renderPlayerNightOptions(null);
    return;
  }

  const knowledge = game.privateKnowledge[player.id];
  elements.playerRoleValue.textContent = roleLabel(player.role);
  elements.playerStatus.textContent = player.alive
    ? `${player.name} として参加中です。`
    : `${player.name} は死亡しています。公開ログを見て観戦できます。`;

  const facts = [
    ...knowledge.facts,
    ...knowledge.inspections.map((item) => `Day ${item.day}: ${item.targetName} は ${item.result}。`),
    ...knowledge.guards.map((item) => `Day ${item.day}: ${item.targetName} を護衛。`),
    ...knowledge.memories.slice(-4).map((item) => item.text)
  ];
  elements.playerPrivateList.replaceChildren(
    ...facts.map((fact) => {
      const item = document.createElement("li");
      item.textContent = fact;
      return item;
    })
  );

  renderPlayerVoteOptions(player);
  renderPlayerNightOptions(player);
}

function getNextActionText() {
  if (busy) return elements.busyText.textContent || "処理中です。";
  if (game.phase === "ended") {
    return game.winner === "village" ? "村人陣営の勝利です。新しい村を開始できます。" : "人狼陣営の勝利です。新しい村を開始できます。";
  }
  const player = getPlayerCharacter();
  if (isAwaitingPlayerAction("speech")) {
    const canPass = (game.awaitingPlayer?.round || 1) >= 2;
    return canPass
      ? "あなたの発言順です。入力して次へ進むか、空欄のまま次へで見送れます。"
      : "あなたの発言順です。短くても発言してから次へ進んでください。";
  }
  if (isAwaitingPlayerAction("vote")) {
    return "あなたの投票順です。投票先を選んで次へ進んでください。";
  }
  if (isAwaitingPlayerAction("night")) {
    return "あなたの夜行動です。対象を選んで次へ進んでください。";
  }
  if (game.phase === "day") {
    if (player?.alive) return "次へでランダム順に昼会議を進めます。あなたの番でいったん止まります。";
    return "次へで昼会議を進めます。2〜3巡で自動的に投票へ進みます。";
  }
  if (game.phase === "voting") {
    if (playerNeedsVote()) return "次へでランダム順に投票を進めます。あなたの番でいったん止まります。";
    return "次へで投票を進めます。結果後は自動で夜へ進みます。";
  }
  if (game.phase === "night") {
    if (playerNeedsNightAction()) return "夜行動が必要になった時点で対象を選びます。次へで進めてください。";
    return "次へで夜を解決します。朝になると次の日へ進みます。";
  }
  return "次の操作を選んでください。";
}

function renderPlayerSelect(player) {
  const previousValue = elements.playerSelect.value || game.playerId || "";
  const options = [
    createOption("", "観戦する"),
    ...game.characters.map((character) =>
      createOption(character.id, `${character.seat}. ${character.name}${character.alive ? "" : "（死亡）"}`)
    )
  ];
  elements.playerSelect.replaceChildren(...options);
  elements.playerSelect.value = player?.id || previousValue;
  elements.playerSelect.disabled = busy || Boolean(player);
  updateJoinButtonState();
}

function updateJoinButtonState() {
  elements.joinPlayerButton.disabled = busy || !canChoosePlayer() || !elements.playerSelect.value;
}

function canChoosePlayer() {
  return Boolean(
    !game.playerId &&
      game.day === 1 &&
      game.phase === "day" &&
      game.discussionRound === 1 &&
      game.publicLog.length === 1 &&
      game.votes.length === 0 &&
      game.characters.every((character) => character.alive) &&
      !game.awaitingPlayer &&
      !game.discussionQueue.length
  );
}

function renderPlayerVoteOptions(player) {
  const canVote = Boolean(player?.alive && game.phase === "voting" && isAwaitingPlayerAction("vote") && !hasPlayerVote());
  const options = canVote
    ? allowedVoteTargets(game, player.id).map((target) => createOption(target.id, `${target.seat}. ${target.name}`))
    : [createOption("", hasPlayerVote() ? "投票済み" : "投票順で選択")];
  elements.playerVoteSelect.replaceChildren(...options);
  elements.playerVoteSelect.closest(".field").hidden = !canVote;
  elements.playerVoteButton.hidden = !canVote;
  updatePlayerVoteSubmitState();
}

function updatePlayerVoteSubmitState() {
  const player = getPlayerCharacter();
  const canVote = Boolean(player?.alive && game.phase === "voting" && isAwaitingPlayerAction("vote") && !hasPlayerVote());
  elements.playerVoteButton.disabled = busy || !canVote || !elements.playerVoteSelect.value;
}

function renderPlayerNightOptions(player) {
  const actionType = playerNightActionType(player);
  const actionDone = hasPlayerNightAction();
  const canAct = Boolean(player?.alive && game.phase === "night" && actionType && isAwaitingPlayerAction("night") && !actionDone);
  const labelByType = {
    seer: "あなたの占い先",
    guard: "あなたの護衛先",
    werewolf: "あなたの襲撃先"
  };
  elements.playerNightLabel.textContent = labelByType[actionType] || "あなたの夜行動";

  const targets = canAct ? playerNightTargets(player, actionType) : [];
  const options = targets.length
    ? targets.map((target) => createOption(target.id, `${target.seat}. ${target.name}`))
    : [createOption("", actionDone ? "夜行動は決定済み" : "夜行動なし")];
  elements.playerNightSelect.replaceChildren(...options);
  elements.playerNightSelect.closest(".field").hidden = !canAct;
  elements.playerNightButton.hidden = !canAct;
  elements.playerNightButton.disabled = busy || !canAct || !targets.length;
}

function renderRoster() {
  elements.rosterList.replaceChildren(
    ...game.characters.map((character) => {
      const card = document.createElement("article");
      card.className = `character-card ${character.alive ? "" : "is-dead"} ${isPlayerCharacter(character.id) ? "is-player" : ""}`;
      const showRole = isPlayerCharacter(character.id);
      const visibleRole = showRole ? roleLabel(character.role) : "非公開";
      const roleClass = showRole ? character.role : "hidden";
      card.innerHTML = `
        <div class="avatar">${escapeHtml(character.shortName)}</div>
        <div class="character-main">
          <div class="character-top">
            <span class="character-name">${escapeHtml(character.name)}</span>
            <span class="role-badge role-${roleClass}">${escapeHtml(visibleRole)}</span>
          </div>
          <p class="character-profile">${escapeHtml(character.alive ? character.publicProfile : "死亡。公開ログ上は役職非公開。")}</p>
        </div>
      `;
      return card;
    })
  );
}

function renderLog() {
  const visibleLog = game.publicLog.filter((entry) => !(game.phase === "voting" && entry.phase === "voting" && entry.kind === "vote"));
  elements.logCount.textContent = `${visibleLog.length}件`;
  elements.logTabButton.textContent = `進行ログ ${visibleLog.length}`;
  elements.publicLog.replaceChildren(
    ...visibleLog
      .slice()
      .reverse()
      .map((entry) => {
        const item = document.createElement("article");
        item.className = `log-entry ${entry.speakerId === game.playerId ? "is-player" : ""}`;
        item.innerHTML = `
          <div class="log-meta">
            <span>Day ${entry.day} / ${escapeHtml(PHASE_LABELS[entry.phase] || entry.phase)}</span>
            <span>${escapeHtml(entry.speakerName)}</span>
          </div>
          <p class="log-text">${escapeHtml(publicEntryText(entry))}</p>
        `;
        return item;
      })
  );
}

function renderVotes() {
  elements.votePanel.hidden = game.phase !== "voting" && !game.votes.length;
  if (game.phase === "voting") {
    elements.votePhaseLabel.textContent = "投票中";
    const hidden = document.createElement("div");
    hidden.className = "empty-state";
    hidden.textContent = "投票内容は締切まで非公開です。";
    elements.voteList.replaceChildren(hidden);
    return;
  }

  elements.votePhaseLabel.textContent = game.votes.length ? `${game.votes.length}票` : "未実行";
  if (!game.votes.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "投票はまだありません。";
    elements.voteList.replaceChildren(empty);
    return;
  }

  elements.voteList.replaceChildren(
    ...game.votes.map((vote) => {
      const row = document.createElement("article");
      row.className = "vote-row";
      row.innerHTML = `
        <strong>${escapeHtml(vote.voterName)}</strong>
        <span class="vote-arrow">to</span>
        <strong>${escapeHtml(vote.targetName)}</strong>
      `;
      return row;
    })
  );
}

function renderKnowledge() {
  elements.knowledgeList.replaceChildren(
    ...game.characters.map((character) => {
      const knowledge = game.privateKnowledge[character.id];
      const timeline = [
        ...knowledge.inspections.map((item) => ({
          createdAt: item.createdAt || 0,
          text: `Day ${item.day}: ${item.targetName} は ${item.result}。`
        })),
        ...knowledge.guards.map((item) => ({
          createdAt: item.createdAt || 0,
          text: `Day ${item.day}: ${item.targetName} を護衛。`
        })),
        ...knowledge.memories.map((item) => ({
          createdAt: item.createdAt || 0,
          text: item.text
        }))
      ]
        .sort((left, right) => right.createdAt - left.createdAt)
        .map((item) => item.text);
      const facts = [
        ...knowledge.facts,
        ...timeline
      ];
      const card = document.createElement("article");
      card.className = "knowledge-card";
      card.innerHTML = `
        <div class="knowledge-title">
          <span>${escapeHtml(character.name)}</span>
          <span class="role-badge role-${character.role}">${escapeHtml(roleLabel(character.role))}</span>
        </div>
        <ul>${facts.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>
      `;
      return card;
    })
  );
}

function publishVoteLogs() {
  const publishedVoteIds = new Set(
    game.publicLog
      .filter((entry) => entry.kind === "vote" && entry.voteId)
      .map((entry) => entry.voteId)
  );

  for (const vote of game.votes) {
    if (publishedVoteIds.has(vote.id)) continue;
    addPublicLog(game, {
      kind: "vote",
      voteId: vote.id,
      voterId: vote.voterId,
      voterName: vote.voterName,
      targetId: vote.targetId,
      targetName: vote.targetName,
      speakerId: vote.voterId,
      speakerName: vote.voterName,
      text: `${vote.voterName} は ${vote.targetName} に投票しました。`
    });
  }
}

function publicEntryText(entry) {
  if (entry.kind !== "vote") return entry.text;
  const voterName = entry.voterName || entry.speakerName || "";
  const targetName = entry.targetName || inferVoteTargetFromText(entry.text);
  return targetName ? `${voterName} は ${targetName} に投票しました。` : `${voterName} が投票しました。`;
}

function inferVoteTargetFromText(text) {
  const match = String(text || "").match(/ は (.+?) に投票/);
  return match?.[1] || "";
}

function updateButtons() {
  const locked = busy || game.phase === "ended";
  const round = game.discussionRound || 1;
  const canSpeak = isAwaitingPlayerAction("speech");
  elements.primaryActionButton.textContent = getPrimaryActionLabel();
  elements.primaryActionButton.disabled = busy || game.phase === "ended";
  elements.discussionButton.textContent = round >= 2 ? `発言希望を回す (${round}巡目)` : "AI会議を1巡";
  elements.discussionButton.disabled = locked || game.phase !== "day";
  elements.goVotingButton.disabled = locked || game.phase !== "day";
  elements.runVoteButton.disabled = locked || game.phase !== "voting" || playerNeedsVote();
  elements.runNightButton.disabled = locked || game.phase !== "night" || playerNeedsNightAction();
  elements.stopButton.hidden = !busy;
  elements.stopButton.disabled = !busy;
  elements.newGameButton.disabled = busy;
  elements.playerSpeechInput.disabled = busy || !canSpeak;
  elements.playerSpeechInput.placeholder = canSpeak ? "ここに発言を入力" : "あなたの発言順で入力できます";
  elements.playerSpeechInput.closest(".field").hidden = !canSpeak;
  elements.playerSpeechButton.hidden = !canSpeak;
  elements.playerSpeechButton.disabled = busy || !canSpeak;
}

function setImpactEvent(type, kicker, title, detail) {
  game.impactEvent = {
    id: `impact-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    kicker,
    title,
    detail,
    createdAt: Date.now()
  };
}

function setWinnerImpact(winner) {
  const isVillage = winner === "village";
  setImpactEvent(
    isVillage ? "village-win" : "wolf-win",
    "勝敗決定",
    isVillage ? "村人陣営の勝利" : "人狼陣営の勝利",
    isVillage ? "すべての人狼が処刑されました。" : "人狼の数が村人陣営以上になりました。"
  );
}

function setRoleRevealImpact(character) {
  const allies = character.role === "werewolf"
    ? game.characters.filter((other) => other.role === "werewolf" && other.id !== character.id).map((other) => other.name)
    : [];
  setImpactEvent(
    "role-reveal",
    "あなたの役職",
    roleLabel(character.role),
    allies.length ? `人狼仲間: ${allies.join("、")}` : ""
  );
}

function renderImpact() {
  const event = game.impactEvent;
  if (!event || event.id === lastShownImpactId) return;

  lastShownImpactId = event.id;
  sessionStorage.setItem("jinro.lastImpactEventId", event.id);
  elements.impactOverlay.dataset.type = event.type;
  elements.impactKicker.textContent = event.kicker;
  elements.impactTitle.textContent = event.title;
  elements.impactDetail.textContent = event.detail || "";
  elements.impactOverlay.hidden = false;

  if (!["role-reveal", "village-win", "wolf-win"].includes(event.type)) {
    window.setTimeout(() => {
      dismissImpact();
    }, 4200);
  }
}

function dismissImpact() {
  elements.impactOverlay.hidden = true;
}

function setActiveView(view) {
  const normalized = view === "log" ? "log" : "status";
  document.body.dataset.view = normalized;
  elements.statusTabButton.classList.toggle("is-active", normalized === "status");
  elements.logTabButton.classList.toggle("is-active", normalized === "log");
}

function getPrimaryActionLabel() {
  if (busy) return "処理中";
  if (game.phase === "ended") return "ゲーム終了";
  if (isAwaitingPlayerAction("speech")) return "発言して次へ";
  if (isAwaitingPlayerAction("vote")) return "投票して次へ";
  if (isAwaitingPlayerAction("night")) return "決定して次へ";
  if (game.phase === "day") return "会議を進める";
  if (game.phase === "voting") return "投票を進める";
  if (game.phase === "night") return "夜を進める";
  return "次へ";
}

function shouldCloseDiscussion(round, spokenCount) {
  if (round < MIN_DISCUSSION_ROUNDS) return false;
  if (round >= MAX_DISCUSSION_ROUNDS) return true;
  return spokenCount <= LOW_SPEECH_THRESHOLD;
}

function setBusyText(text) {
  elements.busyText.textContent = text;
}

function addAuditMemory(gameState, characterId, auditNote, fallback) {
  const note = clampText(auditNote, 160, fallback);
  if (!note) return;
  addPrivateMemory(gameState, characterId, `監査: ${note}`);
}

function getPlayerCharacter() {
  return game.playerId ? findCharacter(game, game.playerId) : null;
}

function isAwaitingPlayerAction(type) {
  return Boolean(
    game.awaitingPlayer &&
      game.awaitingPlayer.type === type &&
      game.awaitingPlayer.characterId === game.playerId
  );
}

function isPlayerCharacter(characterId) {
  return Boolean(game.playerId && game.playerId === characterId);
}

function buildTurnQueue(characters) {
  const ids = characters.map((character) => character.id);
  for (let index = ids.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1);
    [ids[index], ids[swapIndex]] = [ids[swapIndex], ids[index]];
  }
  return ids;
}

function randomIndex(max) {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] % max;
}

function hasPlayerVote() {
  return Boolean(game.playerId && game.votes.some((vote) => vote.voterId === game.playerId));
}

function getPlayerNightAction() {
  return game.playerId ? (game.nightActions || []).find((action) => action.actorId === game.playerId) || null : null;
}

function hasPlayerNightAction() {
  return Boolean(getPlayerNightAction());
}

function playerNightActionType(player) {
  if (!player) return null;
  if (player.role === "seer") return "seer";
  if (player.role === "bodyguard") return "guard";
  if (player.role === "werewolf") return "werewolf";
  return null;
}

function playerNightTargets(player, actionType) {
  if (!player || !actionType) return [];
  if (actionType === "seer") return allowedSeerTargets(game, player.id);
  if (actionType === "guard") return allowedGuardTargets(game, player.id);
  if (actionType === "werewolf") return allowedWerewolfTargets(game);
  return [];
}

function playerNeedsVote() {
  const player = getPlayerCharacter();
  return Boolean(player?.alive && game.phase === "voting" && !hasPlayerVote());
}

function playerNeedsNightAction() {
  const player = getPlayerCharacter();
  const actionType = playerNightActionType(player);
  return Boolean(
    player?.alive &&
      game.phase === "night" &&
      actionType &&
      playerNightTargets(player, actionType).length &&
      !hasPlayerNightAction()
  );
}

function createOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function chooseTarget(targetId, targetOptions) {
  const normalized = String(targetId || "").trim();
  const direct = targetOptions.find((option) => option.id === normalized);
  if (direct) return direct.id;

  const byName = targetOptions.find((option) => option.name === normalized);
  if (byName) return byName.id;

  return chooseRandom(targetOptions)?.id || null;
}

function buildDiscussionFallback(character, allowPass = false) {
  const target = chooseRandom(aliveCharacters(game).filter((other) => other.id !== character.id));
  const targetName = target?.name || "発言が少ない位置";
  const role = game.privateKnowledge[character.id]?.role;
  const wantsToSpeak = !allowPass || shouldFallbackSpeak(character);
  const speechByRole = {
    werewolf: `${targetName}だけに視線が集まる流れは少し見ます。他の位置との差も比べたいです。`,
    seer: `${targetName}の発言は材料ですが、断定は早いです。他の人の乗り方も見たいです。`,
    bodyguard: `${targetName}に視線が集まる理由は分かりますが、便乗気味の発言にも注意します。`,
    villager: `${targetName}だけで決めず、発言の中身と周囲の乗り方を合わせて見たいです。`
  };
  return {
    wantsToSpeak,
    speech: speechByRole[role] || speechByRole.villager,
    memoryNote: wantsToSpeak
      ? `軽量応答: ${targetName}の反応を次に見る。`
      : `軽量応答: ${game.discussionRound || 1}巡目は発言を見送る。`,
    auditNote: wantsToSpeak
      ? `${targetName}と他位置を比較。集中の乗り方と発言更新を次に見る。`
      : `発言価値は低い。新情報が出るまで候補比較を保留。`
  };
}

function shouldFallbackSpeak(character) {
  const round = game.discussionRound || 1;
  const knowledge = game.privateKnowledge[character.id];
  const hasFreshInspection = character.role === "seer" && knowledge?.inspections?.length;
  const lastLogs = game.publicLog.slice(-6);
  const wasMentioned = lastLogs.some((entry) => entry.text.includes(character.name));
  const base = character.role === "werewolf" ? 0.28 : 0.22;
  const chance = Math.min(0.72, base + (hasFreshInspection ? 0.34 : 0) + (wasMentioned ? 0.22 : 0) - Math.max(0, round - 2) * 0.12);
  return randomChance(chance);
}

function randomChance(chance) {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] / 4294967295 < chance;
}

function buildVoteFallback(character, targetOptions) {
  const knowledge = game.privateKnowledge[character.id];
  const foundWolf = knowledge?.inspections
    .slice()
    .reverse()
    .find((inspection) => inspection.result === "人狼" && targetOptions.some((option) => option.id === inspection.targetId));

  if (foundWolf) {
    return {
      targetId: foundWolf.targetId,
      reason: "自分の情報と公開発言を合わせると最も疑わしいため。",
      auditNote: `${foundWolf.targetName}は占い結果と公開発言の両面で最優先。理由は公開根拠に変換。`
    };
  }

  const nonWolfTargets = targetOptions.filter((option) => findCharacter(game, option.id)?.role !== "werewolf");
  const candidates = character.role === "werewolf" && nonWolfTargets.length ? nonWolfTargets : targetOptions;
  const target = chooseRandom(candidates) || candidates[0] || targetOptions[0];
  return {
    targetId: target?.id,
    reason: "発言内容と周囲の反応を比べて最も違和感が残るため。",
    auditNote: `${target?.name || "候補"}を選択。単体発言だけでなく周囲の乗り方と比較。`
  };
}

function buildChoiceFallback(targetOptions, reason) {
  const target = chooseRandom(targetOptions) || targetOptions[0];
  return {
    targetId: target?.id,
    reason
  };
}

function throwIfAborted(signal) {
  if (!signal.aborted) return;
  throw new DOMException("処理を停止しました。", "AbortError");
}

function clampText(value, maxLength, fallback) {
  const text = String(value || "").replace(/\s+/g, " ").trim() || fallback;
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
