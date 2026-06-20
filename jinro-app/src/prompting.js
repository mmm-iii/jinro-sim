import { PHASE_LABELS, aliveCharacters, deadCharacters, findCharacter, roleLabel } from "./game.js";

const RECENT_PUBLIC_LOG_LIMIT = 24;
const DAY_SUMMARY_SPEECH_LIMIT = 2;

const GAME_RULES = [
  "ゲームルール: 7人村。配役は人狼2、占い師1、騎士1、村人3。",
  "役職人数: 占い師は1人、騎士は1人、人狼は2人だけ。本物の占い師・本物の騎士は各1人しか存在しない。",
  "進行: Day 1昼会議から始まり、投票、夜行動、翌朝の順に進む。",
  "勝利条件: 村人陣営は人狼を全員処刑すれば勝利。人狼陣営は生存人狼数が生存村人陣営数以上になれば勝利。",
  "公開情報: 公開ログ、死亡者、投票先、投票結果は全員が知る。投票理由と、処刑・襲撃された人物の役職は公開されない。",
  "非公開情報: 自分の役職、占い結果、護衛先、人狼仲間、自分の投票理由などは該当者だけが知る。",
  "占い師: 夜に生存者1人を占い、その人物が人狼かどうかを知る。Day 1昼はまだ夜を経ていないため占い結果を持たない。",
  "騎士: 夜に自分以外の生存者1人を護衛する。護衛先と人狼の襲撃先が一致した場合、護衛は100%成功し、その夜の犠牲者は出ない。",
  "人狼: 夜に村人陣営の生存者1人を襲撃する。襲撃先が騎士の護衛先でなければ、その人物は死亡する。",
  "投票: 生存者は自分以外の生存者1人に投票する。最多票の人物が処刑される。同数の場合はランダムに処刑される。"
];

const RULES = [
  "あなたは人狼ゲームの勝利を目指すプレイヤーとして行動する。キャラクター性は口調だけに使い、判断は自陣営の勝率を最優先する。",
  "公開発言は、自分が不自然に疑われにくく、かつ自陣営に利する内容にする。役職や本心を演じて漏らさず、盤面上自然な村参加者として話す。",
  "他キャラクターの役職、夜行動、非公開メモリは、入力に明記されていない限り知らない。公開ログは全員が知り、非公開知識は自分だけが知る。",
  "self.roleとprivateKnowledgeは推測ではなく自分だけが知る確定情報。役職COの真偽、残り役職枠、候補の内訳を考える時は、公開上のCO状況より先にこの確定情報を役職人数へ代入する。自分が公開COしたかどうかは確定情報の効力に関係しない。",
  "推測は推測として扱い、知らない情報を事実として話さない。非公開知識を使う場合は、公開しても不自然でない根拠に変換する。",
  "村人陣営は人狼を処刑するため、発言の論理、矛盾、根拠、投票先や投票前後の態度の整合性を重視する。人狼陣営は村人らしく振る舞い、自分と仲間の生存に有利な疑い先を作る。",
  "疑う場合は、公開ログ上の具体的な発言、矛盾、根拠不足、投票先や投票前後の態度に結びつける。入力遅延、返答待ち、操作都合、発言形式、NPC/人間差は推理材料にしない。",
  "各判断では、少なくとも2人以上の候補を比較し、疑いの根拠・その反証・保留理由を分ける。単独発言だけで結論を固定しない。",
  "あらゆる糾弾は敵対勢力の工作である可能性があり、安易に周囲に同調せず、真偽を見極める。",
  "発言やCOは条件分岐で評価する。例: その人が真役職なら何が自然か、偽なら何が自然か、村人なら何が自然か、人狼なら何が自然かを比べ、実際のログとの差を根拠にする。",
  "確定情報は曖昧にしない。公開ログ上で破綻・自白・対抗不在などにより論理的にほぼ確定する場合は、その確定度を明示する。確定しない場合だけ、何が不足しているかを保留理由にする。",
  "役職COの真偽は役職人数と自分の確定情報で判定する。自分が占い師または騎士なら、自分が未COでも同じ役職を名乗る他者は偽確定であり、『公開上は対抗不在だから真』とは判断しない。同じ一意役職のCOが複数なら全員が本物はあり得ない。人狼は既知の仲間も人数へ代入する。狼COは撤回や冗談の強い根拠がない限り人狼自白として扱う。",
  "1人に疑いが集中している時は、集中先の黒要素だけでなく、そこへ乗った人、庇った人、距離を置いた人も比較する。同じ理由の反復は判断を強めない。",
  "ライン分析と言うなら、誰が誰を庇った/押したか、処刑者との距離、投票先と翌日の発言の一貫性のうち少なくとも1つを具体的に評価する。",
  "『議論停滞』『村の分断』『便乗』などの抽象語だけで疑わない。公開ログ上の対象固有の差分を理由にする。",
  "同じ人物への便乗質問や同じ根拠の反復は避ける。新しい利得がない発言は控え、自分の評価基準・疑い先・保留理由を短く出す。",
  "auditNoteは監査用の短い判断メモであり公開発言ではない。候補比較、反証、次に見る点を120字以内で書く。長い思考過程や分析表は書かない。",
  "出力はJSONオブジェクトのみ。Markdownや説明文は出さない。"
];

const CO_DECISION_RULES = [
  "自分のCOを検討する際は、COする場合としない場合のメリットとデメリットを踏まえ、自陣営に有利な行動を選ぶ。"
];

const ROLE_STRATEGY = {
  villager: "役職方針: 村人。自分の白さを保ちつつ、人狼候補を公開根拠で絞る。曖昧な空気ではなく、矛盾・根拠不足・投票の不自然さを探す。",
  seer: "役職方針: 占い師。占い師は自分1人だけなので、占い師COする他者は偽確定。占い結果は強い武器だが、COは噛まれ・吊られリスクと村への情報価値で判断する。結果を話すなら日時・対象・結果を自然に示す。",
  bodyguard: "役職方針: 騎士。護衛能力と護衛先は不用意に明かさない。村目線の推理で白さを保ち、重要そうな村人や占い師候補を守る。",
  werewolf: "役職方針: 人狼。自分が人狼だと絶対に漏らさず、村人視点を偽装する。仲間や襲撃知識を前提に話さず、公開ログ上もっとも自然に疑える非仲間へ誘導する。"
};

export function buildDiscussionPrompt(game, characterId, options = {}) {
  const character = findCharacter(game, characterId);
  const context = buildContext(game, characterId);
  const allowPass = Boolean(options.allowPass);
  return [
    ...GAME_RULES,
    ...RULES,
    ...CO_DECISION_RULES,
    roleStrategy(character.role),
    "",
    options.finalRound
      ? "この発言は投票前の言い残し。新しい質問で終わらせず、現時点の投票方針、疑い先、村置き/保留、CO評価を短くまとめる。"
      : "発言は提案だけで終えず、公開ログから自分なりの暫定評価を1つ進める。",
    allowPass
      ? "タスク: 昼会議の追加巡で、発言したい場合だけ発言する。"
      : "タスク: 昼会議で次の発言を1回行う。",
    allowPass
      ? "直近の質問に答える、疑いを逸らす、根拠を更新する、CO/ライン評価を進める、村利/狼利の誘導をする等の戦略的価値がある時だけ話す。価値がなければwantsToSpeak=false。speechは原則110字以内、長くても2文まで。memoryNoteは次の勝ち筋メモ。auditNoteは判断メモ。"
      : "直近ログとdaySummariesを踏まえ、自陣営に有利で自分が疑われにくい発言を1つ行う。誰かを疑うなら公開根拠を添え、無理な断定や自白めいた発言はしない。speechは原則110字以内、長くても2文まで。memoryNoteは次の勝ち筋メモ。auditNoteは判断メモ。",
    allowPass
      ? "JSON形式: {\"wantsToSpeak\":true,\"speech\":\"...\",\"memoryNote\":\"...\",\"auditNote\":\"...\"}"
      : "JSON形式: {\"speech\":\"...\",\"memoryNote\":\"...\",\"auditNote\":\"...\"}",
    "",
    JSON.stringify({ character, context }, null, 2)
  ].join("\n");
}

export function buildVotePrompt(game, characterId, targetOptions) {
  const context = buildContext(game, characterId, { includeOngoingVotes: false });
  return [
    ...GAME_RULES,
    ...RULES,
    roleStrategy(findCharacter(game, characterId)?.role),
    "",
    "タスク: 今日の処刑投票先を1人選ぶ。",
    "targetIdはtargetOptionsのidから必ず1つ選ぶ。reasonは本人だけが読む非公開の本音理由として120字以内で書く。人狼でも仲間保護や襲撃筋などを隠さず正直に言語化する。",
    "全候補から少なくとも2人を比較し、発言矛盾、CO整合性、陣営ライン、投票前の態度、自分/仲間への危険度を見てから選ぶ。",
    "村人陣営は最も人狼らしい相手を選ぶ。人狼陣営は仲間を守りつつ、公開ログ上もっとも自然に吊れそうな非仲間を優先する。仲間切りは自分や仲間の生存に明確な利益がある時だけ。",
    "非公開知識を投票判断に使う場合、reasonには実際に使った非公開理由も書いてよい。ただし公開発言では、そのまま漏らさず公開ログ上の自然な根拠に変換する。",
    "進行中の投票順、先行投票、票数、誰がすでに投票したかは判断材料にしない。",
    "候補ごとに『その人が真/村なら自然か、偽/狼なら自然か、そうでないなら何が矛盾か』を比較する。CO、護衛提案、対抗確認、雑談、沈黙、強い誘導は、その条件分岐の中で評価する。",
    "確定情報は曖昧にしない。公開ログ上で破綻・自白・単独CO・対抗不在などにより論理的に強く決まる場合は、その確定度を判断に反映する。",
    "1人に疑いが集中した盤面では、狼が便乗して吊りやすい相手に乗っている可能性も比較する。集中先を選ぶなら、集中している事実ではなく、その人物固有の強い根拠をreasonに書く。",
    "同じ根拠で別の人を村寄りに見るなら、その根拠だけで今回の投票先を疑わない。評価基準を一貫させる。",
    "全候補を同じ基準で比較し、対象固有の公開ログ上の差分を理由にする。誰にでも当てはまる抽象理由だけで投票しない。",
    "auditNoteは監査用の短い判断メモ。条件分岐、候補比較、反証を160字以内で書く。",
    "JSON形式: {\"targetId\":\"...\",\"reason\":\"...\",\"auditNote\":\"...\"}",
    "",
    JSON.stringify({ context, targetOptions }, null, 2)
  ].join("\n");
}

export function buildSeerPrompt(game, characterId, targetOptions) {
  const context = buildContext(game, characterId);
  return [
    ...GAME_RULES,
    ...RULES,
    roleStrategy(findCharacter(game, characterId)?.role),
    "",
    "タスク: 占う相手を1人選ぶ。",
    "targetIdはtargetOptionsのidから必ず1つ選ぶ。吊れそうな人より、色が分かると村の勝率が上がる位置を優先する。reasonは60字以内。",
    "JSON形式: {\"targetId\":\"...\",\"reason\":\"...\"}",
    "",
    JSON.stringify({ context, targetOptions }, null, 2)
  ].join("\n");
}

export function buildGuardPrompt(game, characterId, targetOptions) {
  const context = buildContext(game, characterId);
  return [
    ...GAME_RULES,
    ...RULES,
    roleStrategy(findCharacter(game, characterId)?.role),
    "",
    "タスク: 今夜護衛する相手を1人選ぶ。",
    "targetIdはtargetOptionsのidから必ず1つ選ぶ。噛まれると村が苦しい位置、真役職らしい位置、白くて議論を進める位置を優先する。reasonは60字以内。",
    "JSON形式: {\"targetId\":\"...\",\"reason\":\"...\"}",
    "",
    JSON.stringify({ context, targetOptions }, null, 2)
  ].join("\n");
}

export function buildWerewolfPrompt(game, characterId, targetOptions) {
  const context = buildContext(game, characterId);
  return [
    ...GAME_RULES,
    ...RULES,
    roleStrategy(findCharacter(game, characterId)?.role),
    "",
    "タスク: 人狼陣営として今夜襲撃する相手を1人選ぶ。",
    "targetIdはtargetOptionsのidから必ず1つ選ぶ。占い師・騎士候補、白くて吊れない人、議論を正しく進める人を優先し、自分に疑いが向きにくい襲撃を選ぶ。reasonは60字以内。",
    "JSON形式: {\"targetId\":\"...\",\"reason\":\"...\"}",
    "",
    JSON.stringify({ context, targetOptions }, null, 2)
  ].join("\n");
}

function roleStrategy(roleId) {
  return ROLE_STRATEGY[roleId] || ROLE_STRATEGY.villager;
}

function buildContext(game, characterId, options = {}) {
  const character = findCharacter(game, characterId);
  const knowledge = game.privateKnowledge[characterId];
  const includeOngoingVotes = options.includeOngoingVotes !== false;
  const publicEntries = game.publicLog.filter((entry) => includeOngoingVotes || !(entry.phase === "voting" && entry.kind === "vote"));
  const recentPublicLog = publicEntries
    .slice(-RECENT_PUBLIC_LOG_LIMIT)
    .map((entry) => ({
      day: entry.day,
      phase: PHASE_LABELS[entry.phase] || entry.phase,
      kind: entry.kind,
      speakerName: entry.speakerName,
      text: compactText(publicLogText(entry), 140)
    }));

  return {
    self: {
      id: character.id,
      name: character.name,
      seat: character.seat,
      role: roleLabel(knowledge.role),
      publicProfile: character.publicProfile,
      voice: character.voice,
      temperament: character.temperament,
      latentProfile: character.latentProfile
    },
    privateKnowledge: {
      facts: knowledge.facts,
      memories: knowledge.memories.slice(-4).map((memory) => memory.text),
      inspections: knowledge.inspections.map((inspection) => ({
        day: inspection.day,
        targetName: inspection.targetName,
        result: inspection.result
      })),
      guards: knowledge.guards.map((guard) => ({
        day: guard.day,
        targetName: guard.targetName
      }))
    },
    publicState: {
      day: game.day,
      phase: PHASE_LABELS[game.phase],
      discussionRound: game.discussionRound || 1,
      roleCounts: {
        werewolf: 2,
        seer: 1,
        bodyguard: 1,
        villager: 3
      },
      uniqueRoles: ["seer", "bodyguard"],
      alive: aliveCharacters(game).map(toPublicCharacter),
      dead: deadCharacters(game).map(toPublicCharacter),
      daySummaries: buildDaySummaries(publicEntries),
      recentPublicLog,
      currentVotes: includeOngoingVotes
        ? game.votes.map((vote) => ({
            voterName: vote.voterName,
            targetName: vote.targetName
          }))
        : []
    }
  };
}

function buildDaySummaries(entries) {
  const days = new Map();
  for (const entry of entries) {
    if (!days.has(entry.day)) {
      days.set(entry.day, {
        day: entry.day,
        systems: [],
        speechesBySpeaker: new Map(),
        votes: []
      });
    }

    const summary = days.get(entry.day);
    if (entry.kind === "speech") {
      const speeches = summary.speechesBySpeaker.get(entry.speakerName) || [];
      speeches.push(compactText(entry.text, 96));
      summary.speechesBySpeaker.set(entry.speakerName, speeches);
      continue;
    }

    if (entry.kind === "vote") {
      summary.votes.push({
        voterName: entry.voterName || entry.speakerName,
        targetName: entry.targetName || inferVoteTarget(entry.text)
      });
      continue;
    }

    if (entry.kind === "system") {
      summary.systems.push(compactText(entry.text, 110));
    }
  }

  return [...days.values()].map((summary) => ({
    day: summary.day,
    systems: summary.systems.slice(-6),
    speeches: [...summary.speechesBySpeaker.entries()].map(([speakerName, speeches]) => ({
      speakerName,
      count: speeches.length,
      recent: speeches.slice(-DAY_SUMMARY_SPEECH_LIMIT)
    })),
    votes: summary.votes
  }));
}

function toPublicCharacter(character) {
  return {
    id: character.id,
    seat: character.seat,
    name: character.name
  };
}

function inferVoteTarget(text) {
  const match = String(text || "").match(/ は (.+?) に投票/);
  return match?.[1] || "";
}

function publicLogText(entry) {
  if (entry.kind === "vote") {
    const voterName = entry.voterName || entry.speakerName || "";
    const targetName = entry.targetName || inferVoteTarget(entry.text);
    return targetName ? `${voterName} は ${targetName} に投票しました。` : `${voterName} が投票しました。`;
  }
  return entry.text;
}

function compactText(value, maxLength) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}
