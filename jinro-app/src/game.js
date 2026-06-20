import { DEFAULT_ROLES, ROLE_DEFINITIONS, ROSTER } from "./characters.js";

export const PHASE_LABELS = {
  day: "昼会議",
  voting: "投票",
  night: "夜",
  ended: "終了"
};

export function createGame() {
  const roles = shuffle(DEFAULT_ROLES);
  const characters = ROSTER.map((character, index) => ({
    ...character,
    seat: index + 1,
    role: roles[index],
    alive: true
  }));

  const privateKnowledge = Object.fromEntries(
    characters.map((character) => [
      character.id,
      {
        role: character.role,
        facts: buildInitialFacts(character, characters),
        memories: [],
        inspections: [],
        guards: []
      }
    ])
  );

  return {
    version: 1,
    day: 1,
    phase: "day",
    discussionRound: 1,
    winner: null,
    playerId: null,
    awaitingPlayer: null,
    discussionQueue: [],
    voteQueue: [],
    characters,
    privateKnowledge,
    publicLog: [
      {
        id: createId(),
        day: 1,
        phase: "day",
        kind: "system",
        speakerId: "system",
        speakerName: "進行",
        text: "7人村が始まりました。公開情報だけで昼会議を進めます。",
        createdAt: Date.now()
      }
    ],
    votes: [],
    nightActions: []
  };
}

export function aliveCharacters(game) {
  return game.characters.filter((character) => character.alive);
}

export function deadCharacters(game) {
  return game.characters.filter((character) => !character.alive);
}

export function findCharacter(game, characterId) {
  return game.characters.find((character) => character.id === characterId) || null;
}

export function roleLabel(roleId) {
  return ROLE_DEFINITIONS[roleId]?.label || roleId;
}

export function addPublicLog(game, entry) {
  game.publicLog.push({
    id: createId(),
    day: game.day,
    phase: game.phase,
    createdAt: Date.now(),
    ...entry
  });
}

export function addPrivateMemory(game, characterId, text) {
  const knowledge = game.privateKnowledge[characterId];
  if (!knowledge || !text) return;
  knowledge.memories.push({
    id: createId(),
    day: game.day,
    phase: game.phase,
    text,
    createdAt: Date.now()
  });
  knowledge.memories = knowledge.memories.slice(-12);
}

export function addInspectionResult(game, seerId, targetId, isWerewolf) {
  const knowledge = game.privateKnowledge[seerId];
  const target = findCharacter(game, targetId);
  if (!knowledge || !target) return;
  knowledge.inspections.push({
    id: createId(),
    day: game.day,
    targetId,
    targetName: target.name,
    result: isWerewolf ? "人狼" : "人狼ではない",
    createdAt: Date.now()
  });
}

export function addGuardRecord(game, guardId, targetId) {
  const knowledge = game.privateKnowledge[guardId];
  const target = findCharacter(game, targetId);
  if (!knowledge || !target) return;
  knowledge.guards.push({
    id: createId(),
    day: game.day,
    targetId,
    targetName: target.name,
    createdAt: Date.now()
  });
}

export function recordVote(game, voterId, targetId, reason) {
  const voter = findCharacter(game, voterId);
  const target = findCharacter(game, targetId);
  if (!voter || !target) return;
  game.votes.push({
    id: createId(),
    day: game.day,
    voterId,
    voterName: voter.name,
    targetId,
    targetName: target.name,
    reason: reason || "理由なし"
  });
}

export function resolveVotes(game) {
  const counts = new Map();
  for (const vote of game.votes) {
    counts.set(vote.targetId, (counts.get(vote.targetId) || 0) + 1);
  }

  let max = 0;
  for (const count of counts.values()) {
    max = Math.max(max, count);
  }

  const tied = [...counts.entries()]
    .filter(([, count]) => count === max)
    .map(([targetId]) => targetId);

  if (!tied.length) return null;
  const eliminatedId = chooseRandom(tied);
  eliminateCharacter(game, eliminatedId);
  return findCharacter(game, eliminatedId);
}

export function eliminateCharacter(game, characterId) {
  const character = findCharacter(game, characterId);
  if (character) character.alive = false;
}

export function killCharacter(game, characterId) {
  eliminateCharacter(game, characterId);
}

export function checkWinner(game) {
  const alive = aliveCharacters(game);
  const wolves = alive.filter((character) => character.role === "werewolf").length;
  const villagers = alive.length - wolves;

  if (wolves === 0) {
    game.phase = "ended";
    game.winner = "village";
    return "village";
  }

  if (wolves >= villagers) {
    game.phase = "ended";
    game.winner = "werewolf";
    return "werewolf";
  }

  return null;
}

export function advanceToVoting(game) {
  if (game.phase !== "day") return;
  game.phase = "voting";
  game.discussionRound = 1;
  game.awaitingPlayer = null;
  game.discussionQueue = [];
  game.voteQueue = [];
  game.votes = [];
  addPublicLog(game, {
    kind: "system",
    speakerId: "system",
    speakerName: "進行",
    text: "投票フェーズに入りました。各自が処刑したい相手を選びます。"
  });
}

export function advanceToNight(game) {
  if (game.phase !== "ended") {
    game.phase = "night";
    game.nightActions = [];
  }
}

export function advanceToNextDay(game) {
  if (game.phase === "ended") return;
  game.day += 1;
  game.phase = "day";
  game.discussionRound = 1;
  game.awaitingPlayer = null;
  game.discussionQueue = [];
  game.voteQueue = [];
  game.votes = [];
}

export function publicName(game, characterId) {
  return findCharacter(game, characterId)?.name || characterId;
}

export function allowedVoteTargets(game, voterId) {
  return aliveCharacters(game)
    .filter((character) => character.id !== voterId)
    .map(toTargetOption);
}

export function allowedSeerTargets(game, seerId) {
  const inspected = new Set(game.privateKnowledge[seerId]?.inspections.map((item) => item.targetId) || []);
  return aliveCharacters(game)
    .filter((character) => character.id !== seerId && !inspected.has(character.id))
    .map(toTargetOption);
}

export function allowedGuardTargets(game, guardId) {
  return aliveCharacters(game)
    .filter((character) => character.id !== guardId)
    .map(toTargetOption);
}

export function allowedWerewolfTargets(game) {
  return aliveCharacters(game)
    .filter((character) => character.role !== "werewolf")
    .map(toTargetOption);
}

export function chooseRandom(items) {
  if (!items.length) return null;
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return items[values[0] % items.length];
}

export function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildInitialFacts(character, characters) {
  const role = ROLE_DEFINITIONS[character.role];
  const facts = [
    `あなたの役職は「${role.label}」です。`,
    `勝利条件: ${role.goal}`
  ];

  if (character.role === "werewolf") {
    const allies = characters
      .filter((other) => other.role === "werewolf" && other.id !== character.id)
      .map((other) => other.name);
    facts.push(allies.length ? `人狼仲間: ${allies.join("、")}。` : "人狼仲間はいません。");
  }

  return facts;
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function randomInt(max) {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] % max;
}

function toTargetOption(character) {
  return {
    id: character.id,
    name: character.name,
    seat: character.seat
  };
}
