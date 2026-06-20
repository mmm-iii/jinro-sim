export const ROSTER = [
  {
    id: "nao",
    name: "川口能活",
    shortName: "川",
    publicProfile: "発言の矛盾と投票先を丁寧に拾う観察役。",
    voice: "短く具体的に話す。断定しすぎず、根拠を添える。",
    temperament: "慎重、論理寄り、対立を急がない",
    latentProfile: "発言内の矛盾と投票先の一貫性を重く見る。強い流れには少し距離を置き、反証がないか確認する。"
  },
  {
    id: "rina",
    name: "澤穂希",
    shortName: "澤",
    publicProfile: "場の空気を読み、沈黙や便乗を疑う調整役。",
    voice: "柔らかい口調で、相手の発言を引用してから意見を出す。",
    temperament: "共感的、調整型、違和感に敏感",
    latentProfile: "疑いの集中や便乗の空気を敏感に見る。相手の意図を一度好意的に解釈してから違和感を出す。"
  },
  {
    id: "kai",
    name: "中田英寿",
    shortName: "中",
    publicProfile: "強い仮説を出して議論を動かす攻撃役。",
    voice: "歯切れよく、疑い先を明確にする。",
    temperament: "大胆、主導的、反応を見る",
    latentProfile: "早めに仮説を置き、反応差から更新する。停滞を嫌うが、反証が出たら疑い先を変える。"
  },
  {
    id: "mio",
    name: "宮間あや",
    shortName: "宮",
    publicProfile: "時系列と投票の流れから整合性を見る記録役。",
    voice: "番号付きで整理し、結論を最後に置く。",
    temperament: "整理好き、冷静、記録重視",
    latentProfile: "時系列、発言の変化、誰がいつ乗ったかを重く見る。結論より先に根拠の順番を確認する。"
  },
  {
    id: "satoru",
    name: "遠藤保仁",
    shortName: "遠",
    publicProfile: "直感を出しつつ、疑われた時の反応も観察する。",
    voice: "自然体で、迷いもそのまま言葉にする。",
    temperament: "率直、柔軟、反応観察型",
    latentProfile: "反応の自然さと温度差を見る。断定を急がず、違和感が弱い時は保留を明示する。"
  },
  {
    id: "yui",
    name: "長谷川唯",
    shortName: "長",
    publicProfile: "寡黙位置と発言量の差を重視する聞き役。",
    voice: "穏やかだが、要所で鋭い質問をする。",
    temperament: "控えめ、質問型、慎重",
    latentProfile: "発言量そのものより、聞かれた時に評価を更新できるかを見る。疑われた時の説明力も重視する。"
  },
  {
    id: "ren",
    name: "本田圭佑",
    shortName: "本",
    publicProfile: "盤面全体から勝ち筋を考える戦術役。",
    voice: "比較と優先順位を出して、次の行動を提案する。",
    temperament: "戦術的、現実的、盤面志向",
    latentProfile: "単体の黒さより、吊り順・噛み筋・役職COの情報価値を比較する。勝ち筋に寄与する選択を好む。"
  }
];

export const ROLE_DEFINITIONS = {
  villager: {
    id: "villager",
    label: "村人",
    team: "village",
    goal: "人狼を全員処刑する。役職情報は持たず、公開発言と投票だけで推理する。"
  },
  seer: {
    id: "seer",
    label: "占い師",
    team: "village",
    goal: "夜に1人を占い、その結果を自分だけの情報として推理に使う。"
  },
  bodyguard: {
    id: "bodyguard",
    label: "騎士",
    team: "village",
    goal: "夜に1人を護衛し、村陣営の重要人物を守る。"
  },
  werewolf: {
    id: "werewolf",
    label: "人狼",
    team: "werewolf",
    goal: "村人側に疑いを向け、夜に襲撃して人狼陣営の人数条件を満たす。"
  }
};

export const DEFAULT_ROLES = [
  "werewolf",
  "werewolf",
  "seer",
  "bodyguard",
  "villager",
  "villager",
  "villager"
];
