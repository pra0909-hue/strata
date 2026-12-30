import { T, F, EV, OH } from "./protocol.js?v=292";

export const ROLE_META = Object.freeze([
  { id: 0, label: '路地歩み', color: '#94a3b8', work: '路地を巡って様子を見る', partnerPhrase: '歩幅を合わせる', sensory: '石畳の乾き具合', shortNote: '風の抜け道や人の流れを覚えてる' },
  { id: 1, label: '石工', color: '#e2a36b', work: '石を割って壁を積む', partnerPhrase: '石の運び方で通じる', sensory: '石の重さと継ぎ目', shortNote: '雨の後に積む石は噛みがいい' },
  { id: 2, label: '渡河人', color: '#60a5fa', work: '両岸の街道を往き来する', partnerPhrase: '同じ道を渡る', sensory: '川風と両岸の匂い', shortNote: '対岸の軒先や人の癖もよくわかる' },
  { id: 3, label: '廃墟守', color: '#b392ff', work: '古い瓦礫や埋没跡を見回る', partnerPhrase: '静かな窪地を分かち合う', sensory: '古い焦げ跡と苔の匂い', shortNote: '人が避ける古い壁の下が落ち着く' },
  { id: 4, label: '炉端守', color: '#fb923c', work: '中庭の焚き火と畑を守る', partnerPhrase: '炉端で肩を並べる', sensory: '薪の煙と土の温み', shortNote: '夜は火を絶やさずみんなの帰りを待つ' },
  { id: 5, label: '川漁師', color: '#38bdf8', work: '浅瀬で網を打ち魚を揚げる', partnerPhrase: '川辺で籠を並べる', sensory: '水面の濁りと川藻の匂い', shortNote: '増水前は魚の寄りがすぐに変わる' },
  { id: 6, label: '森番', color: '#4ade80', work: '外縁の林で木の実や山菜を摘む', partnerPhrase: '木立の下を連れ立つ', sensory: '葉の湿りと樹脂の香り', shortNote: '嵐の前は鳥の鳴き声が先に止む' },
  { id: 7, label: '倉番', color: '#facc15', work: '石倉の湿気と備蓄穀物を確かめる', partnerPhrase: '倉の扉を見守る', sensory: '乾いた穀物と石室の冷気', shortNote: '湿気を入れないよう軒の隙間を気にしてる' },
  { id: 8, label: '橋守', color: '#2dd4bf', work: '石橋の欄干や橋脚を点検する', partnerPhrase: '橋桁の音を聞き分ける', sensory: '橋脚を叩く水音と揺れ', shortNote: 'アーチの軋み音で増水の勢いがわかる' },
  { id: 9, label: '看病役', color: '#f472b6', work: '水や布を運んで熱のある人を看る', partnerPhrase: '弱った隣人に寄り添う', sensory: '額の熱と湯気の香り', shortNote: '冷えた夜ほど温かい湯と食べ物が効く' },
  { id: 10, label: '語り部', color: '#c084fc', work: '街に流れた噂や先人の話を伝える', partnerPhrase: '話を交わして記憶を繋ぐ', sensory: '路地裏の囁きと反響', shortNote: '古い出来事ほど形を変えて広まっていく' }
]);

export function getRoleMeta(roleTag) {
  const idx = Math.floor(roleTag || 0);
  return ROLE_META[idx] || ROLE_META[0];
}

// Simplify adult compounds into elementary kanji + hiragana for child speakers (<= 14 years)
const CHILD_WORD_MAP = [
  ['東岸・赤土切妻屋根の地区', '川のひがしの赤いかわらのおうち'],
  ['西岸・藍石板屋根の地区', '川のにしのあおい石のやね'],
  ['両岸の様式が混ざる石畳地区', '川のまんなかあたり'],
  ['川霧が立ち上るアーチ架橋の上', '川の上の石の橋'],
  ['四方を壁に支えられた高層尖塔の足元', 'とっても高い石のとうの下'],
  ['往来が速い直線回廊の石畳', 'まっすぐな大きいみち'],
  ['焚き火が揺れる囲い中庭のそば', 'たきびのあるかべの中のにわ'],
  ['壁に囲まれて風が止んだ湿った中庭', 'かべにかこまれたにわ'],
  ['高い尖塔群に挟まれた古い石組の軒先', '高いとうにはさまれたおうちの前'],
  ['人が積み上げた石組の軒下', '石のおうちののきした'],
  ['川を跨ぐ橋のたもと', '橋のそば'],
  ['囲い中庭へ抜ける狭い路地', 'にわにつづくほそいみち'],
  ['冷たい湿気が漂う川岸の踏み分け道', 'つめたい川のそばのみち'],
  ['焦げた匂いの残る古い窪地の縁', 'こげたにおいのするくぼち'],
  ['過去の瓦礫が厚く埋まった高台の獣道', 'むかしの石がいっぱいのおかの道'],
  ['踏み固められた自然街路の途中', 'みんなが歩く石のみち'],
  ['石倉の備蓄穀物', 'おくらのおこめやむぎ'],
  ['備蓄穀物', 'おこめやむぎ'],
  ['備蓄', 'ためたごはん'],
  ['穀物', 'おこめやむぎ'],
  ['流行り病', 'あついねつ'],
  ['囲い込み', 'なかよしだけ'],
  ['精巧', 'とってもきれい'],
  ['往来', '行きき'],
  ['作柄', 'はたけのでき'],
  ['身内びいき', 'なかよしだけ'],
  ['共倒れ', 'みんながたいへん'],
  ['崩落', 'おおきくくずれること'],
  ['尖塔', '高いとう'],
  ['瓦礫', 'くずれた石'],
  ['石畳', '石のみち'],
  ['軒先', 'おうちの前'],
  ['気配', 'かんじ'],
  ['澱んで', 'たまって'],
  ['澱', 'もやもや'],
  ['緊迫', 'ドキドキ'],
  ['湿潤', 'じめじめ'],
  ['遺構', 'ふるい石'],
  ['補修', 'なおすこと'],
  ['継承', 'ひきつぐこと'],
  ['境界', 'さかいめ'],
  ['警戒', 'こわがる'],
  ['物騒', 'こわい'],
  ['切妻', 'さんかくやね'],
  ['藍石板', 'あおい石のやね'],
  ['橋脚', '橋のあし'],
  ['欄干', '橋の手すり'],
  ['焦げ跡', 'こげたあと'],
  ['瘴気', 'いやなもや'],
  ['悪寒', 'さむけ'],
  ['看病', 'おかんびょう'],
  ['老衰', 'としをとること'],
  ['石倉', 'おくら'],
  ['石組', '石つみ'],
  ['細工', 'きれいなつくり'],
  ['炉端', 'たきびのそば'],
  ['雑木林', 'はやし'],
  ['増水', '水のかさが増えること'],
  ['腹の底に疲れが', 'おなかが重くて'],
  ['高熱と咳で息が荒く、立っているだけでもつらい', 'すごくあつくて、せきがでてつらい'],
  ['悪寒がして体が重く、熱が出かけている気がする', 'さむくて、ねつがでそう'],
  ['熱は引いたばかりだが病み上がりでまだ本調子ではない', 'ねつは下がったけど、まだちょっとだるい'],
  ['腹が減って力が入らず、食べ物のことばかり気になる', 'おなかがぺこぺこで、ごはんのことばっかり考えちゃう'],
  ['空腹と疲労で足元がふらつき、余裕がない', 'おなかがすいて、もうあるくのがたいへん'],
  ['胸の奥がざわつき、周囲の物音に神経が尖っている', 'むねがドキドキして、いろんな音がこわい'],
  ['やや体が重だるく、慎重に周囲を窺っている', 'ちょっと体がだるくて、まわりを見てる'],
  ['心が晴れやかで、風や石の手触りを穏やかに味わっている', 'きぶんがよくて、風がとってもきもちいい'],
  ['気持ちが落ち着いていて足取りが軽い', 'なんだかたのしくて、かるく歩ける'],
  ['良くも悪くも平常で、淡々と過ごしている', 'ふつうで、元気にしてる'],
  ['空腹で少し力が出ない', 'おなかがすいてちからが出ない'],
  ['そろそろ腹が減ってきた', 'そろそろおなかがすいてきた'],
  ['しっかり食べて腹が満たされている', 'いっぱい食べておなかいっぱい'],
  ['腹具合はちょうどよい', 'おなかはちょうどいい'],
  ['中庭の畑の収穫', 'にわのはたけのやさい'],
  ['森の木の実と山菜', 'もりの木のみ'],
  ['川辺の魚', '川のさかな'],
  ['凍結の冬', 'さむい冬'],
  ['濃霧の夏', 'きりの夏'],
  ['乾風の秋', 'かぜの秋'],
  ['増水期', '雨の多いきせつ']
];

export function simplifyTextForChild(str) {
  let out = String(str || '');
  for (const [hard, easy] of CHILD_WORD_MAP) {
    if (out.includes(hard)) out = out.split(hard).join(easy);
  }
  return out;
}

function simplifyRoleForChild(roleTag, fallback) {
  const labels = ['みちを歩く人', '石をつむ人', '川をわたる人', 'ふるい石の見回り', 'たきびの番', 'さかなつり', 'もりの見回り', 'おくらの番', '橋の見回り', 'かんびょう', 'お話する人'];
  return labels[Math.floor(roleTag || 0)] || simplifyTextForChild(fallback || 'みちを歩く人');
}

// Separate sentence-final endings from concessive bridges (`kedo`) so broken joins
// like `だぜけど` / `よけど` / `じゃけど` can never be constructed.
export function buildVoiceProfile(ageYears, sex) {
  const age = Math.floor(ageYears || 24);
  const isMale = sex === 'male';
  const group = age < 15 ? 'child' : age < 30 ? 'youth' : age < 55 ? 'adult' : 'elder';
  const key = `${group}_${isMale ? 'm' : 'f'}`;
  const table = {
    child_m: { group, isMale, p: 'ぼく', d: 'だよ', nda: 'んだ', neV: 'ね', yo: 'よ', kedo: 'なんだけど、', listen: '……うん、聞こえてるよ！', huh: 'えっ、なに？', sigh: 'ふぅ……', you: 'きみ' },
    child_f: { group, isMale, p: 'わたし', d: 'だよ', nda: 'の', neV: 'ね', yo: 'よ', kedo: 'なんだけど、', listen: '……うん、聞こえてるよ。', huh: 'えっ、だあれ？', sigh: 'はぁ……', you: 'きみ' },
    youth_m: { group, isMale, p: '俺', d: 'だぜ', nda: 'んだぜ', neV: 'な', yo: 'ぜ', kedo: 'なんだけど、', listen: '……ああ、聞こえてるぜ。', huh: 'なんだよ、', sigh: 'ちっ……', you: 'お前' },
    youth_f: { group, isMale, p: 'あたし', d: 'よ', nda: 'のよ', neV: 'よね', yo: 'よ', kedo: 'なんだけど、', listen: '……ええ、聞こえてるわよ。', huh: 'なに、急に？', sigh: 'ふぅ……', you: 'あんた' },
    adult_m: { group, isMale, p: '俺', d: 'だ', nda: 'んだ', neV: 'な', yo: 'よ', kedo: 'なんだが、', listen: '……ああ、聞こえてるよ。', huh: 'なんだ、', sigh: 'はぁ……', you: 'あんた' },
    adult_f: { group, isMale, p: '私', d: 'よ', nda: 'のよ', neV: 'わね', yo: 'わ', kedo: 'なんだけど、', listen: '……ええ、聞こえているわ。', huh: 'まあ、どなた？', sigh: 'はぁ……', you: 'あなた' },
    elder_m: { group, isMale, p: 'わし', d: 'じゃ', nda: 'のじゃ', neV: 'のう', yo: 'わい', kedo: 'じゃが、', listen: '……うむ、ちゃんと聞こえておるぞ。', huh: 'むっ、何者じゃ。', sigh: 'やれやれ……', you: 'おぬし' },
    elder_f: { group, isMale, p: 'あたし', d: 'だよ', nda: 'のさ', neV: 'ねぇ', yo: 'よ', kedo: 'なんだけどね、', listen: '……ああ、ちゃんと聞こえてるよ。', huh: 'おやまあ、', sigh: 'やれやれ……', you: 'あんた' }
  };
  return table[key];
}

export function generateOfflineResidentReply(userMessage, p) {
  const age = Math.floor(p.age_years || 24);
  const v = buildVoiceProfile(age, p.sex);
  const g = v.group;
  const isMale = v.isMale;
  const isChild = g === 'child';
  const roleMeta = getRoleMeta(p.role_tag);
  const roleLabel = isChild ? simplifyRoleForChild(p.role_tag, p.role_label) : (p.role_label || roleMeta.label);
  const place = isChild ? simplifyTextForChild(p.place_desc || 'みんなが歩く石のみち') : (p.place_desc || '石畳の路地');
  const weather = p.weather_label || '快晴';
  const season = isChild ? simplifyTextForChild(p.season_label || '今のきせつ') : (p.season_label || '巡りの季節');
  const tod = p.time_of_day_label || '真昼';
  const dialect = isChild ? simplifyTextForChild(p.dialect_label || '川のまんなかあたり') : (p.dialect_label || '両岸の様式が混ざる石畳地区');
  const goalTxt = p.goal_label ? (isChild ? simplifyTextForChild(p.goal_label) : p.goal_label) : '';
  const somatic = isChild ? simplifyTextForChild(p.somatic_state || 'ふつうで元気にしてる') : (p.somatic_state || '平常で過ごしている');
  const goalSentence = goalTxt ? (isChild ? `今は${goalTxt}と向かってるとこ${v.d}。` : `今は${goalTxt}向かっているところ${v.d}。`) : '';

  if (p.in_catastrophe) {
    const cat = isChild ? simplifyTextForChild(p.catastrophe_label || '大きいゆれ') : (p.catastrophe_label || '大崩落');
    const reply = isChild
      ? (isMale ? `……うわっ、今はむりだよ！ ${cat}がすぐそこまで来てる、石がガタガタゆれてるんだ！` : `……やだ、今は話しかけないで！ ${cat}がすぐそこまで来てるの、こわいよ！`)
      : g === 'elder'
      ? (isMale ? `……今は口を利いておる場合じゃない！ ${cat}が迫っておるぞ！` : `……今はだめだよ、${cat}がすぐそこまで来てるのさ！`)
      : (isMale ? `……今は話しかけるな！ ${cat}が迫ってるんだ、足元の石が軋んでる！` : `……今は無理よ！ ${cat}が迫ってるの、風上へ逃げないと！`);
    return {
      reply,
      inner_delusion: isChild ? 'おうちがゆれて、すごくこわかった' : '崩落の轟音の中で奇妙な声が響いていた',
      writeback: { valence: -0.4, arousal: 0.95, scent_delta: 0, fear_delta: 0.14 },
      source: 'uzu-offline-L3'
    };
  }

  if (p.just_inherited && p.ancestor_legacy) {
    const reply = isChild
      ? `……えっ、まえの人から聞いた「かぜのこえ」なの？ ${v.p}、まだ${age}歳で${roleLabel}のまねをしてる${v.yo}。今は${place}にいる${v.nda}。`
      : g === 'elder'
      ? (isMale ? `……ほぉ、先代が言い残した「風の声」がわしの代にも届くとはのう。もう${age}歳、${roleLabel}として${place}におるわい。` : `……おやまあ、先代が言ってた「風の声」が本当に届くとはねぇ。あたしも${age}歳、${place}で暮らしてるよ。`)
      : g === 'youth'
      ? `……えっ、先代から聞いた「風の声」ってこれ${isMale ? 'か' : 'かしら'}？ ${v.p}はまだ${age}歳、${place}で新しい毎日を追いかけてる${v.yo}。`
      : `……その声、先代から聞いた「風の声」${isMale ? 'か' : 'かしら'}？ ${v.p}は今年${age}歳、${roleLabel}として${place}を歩いてる${v.yo}。`;
    return {
      reply,
      inner_delusion: '先代が語り残した風の声が自分にも届いた',
      writeback: { valence: 0.15, arousal: 0.5, scent_delta: 0.06, fear_delta: 0.04 },
      source: 'uzu-offline-L3'
    };
  }

  if (p.time_gap_years >= 0.9) {
    const yrs = Math.max(1, Math.round(p.time_gap_years));
    const reply = isChild
      ? `……わっ、${yrs}年ぶり！？ ${v.p}、前よりせがのびて${age}歳になった${v.nda}！ ${place}のやねもかわった${v.neV}。${goalSentence}`
      : g === 'youth'
      ? `……おお、${yrs}年ぶり${isMale ? 'か' : 'ね'}！ ${v.p}も${age}歳になって、今は${roleLabel}で動き回ってる${v.d}。${goalSentence}`
      : g === 'elder'
      ? (isMale ? `……おお、${yrs}年ぶりかのう。わしもすっかり${age}歳じゃ。${place}の眺めも、何十年と見てきた中ではまた別物じゃよ。` : `……おや、${yrs}年ぶりかねぇ。あたしも${age}歳になったよ。${place}の屋根もずいぶん入れ替わったねぇ。`)
      : `……${yrs}年ぶり${isMale ? 'か' : 'ね'}？ ${v.p}も${age}歳、今は${roleLabel}で暮らしを支えてる${v.d}。${place}の町並みも変わった${v.yo}。`;
    return {
      reply,
      inner_delusion: `${yrs}年ぶりに同じ声が戻ってきた`,
      writeback: { valence: 0.15, arousal: 0.4, scent_delta: 0.07, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  const msg = userMessage || '';
  const askRecentSpeech = /さっき.*(話|言|つぶや|独り言|しゃべ|喋|会話)|今の話|誰と話|何.*話して|独り言/.test(msg);
  if (askRecentSpeech) {
    const rawSpeech = String(p.recent_self_speech || '').trim();
    const spoken = rawSpeech ? (isChild ? simplifyTextForChild(rawSpeech) : rawSpeech) : '';
    let reply;
    let delusion;
    if (spoken) {
      reply = isChild
        ? `えっ、聞こえちゃったの？ ${spoken}。なんでもない${v.yo}。`
        : g === 'elder'
        ? (isMale
          ? `ほぉ、聞き耳を立てておったか。${spoken}。たいした話ではないわい。`
          : `あら、聞こえてたかい？ ${spoken}。ちょっとしたつぶやきさ。`)
        : g === 'youth'
        ? `えっ、聞こえてた${isMale ? 'のか' : 'の'}？ ${spoken}。……べつに深い意味はない${v.yo}。`
        : `ああ、${spoken}。……風が運んだ${isMale ? 'のか' : 'のかな'}、気づかれて少し照れる${v.neV}。`;
      delusion = '独り言や隣とのやり取りまで風に聞かれていたようだ';
    } else {
      reply = isChild
        ? `えっ？ べつになにも言ってない${v.yo}。風の音じゃないの？`
        : g === 'elder'
        ? (isMale
          ? `む？ わしは何も口にしておらんぞ。川の風の音じゃろう。`
          : `おや、あたしは何も言ってないよ。風の音と聞き違えたんじゃないかい？`)
        : `いや、特に何も話してない${v.yo}。${place}を抜ける風の音じゃない${isMale ? 'か' : 'かしら'}？`;
      delusion = '何も話していないのに聞き返された気がする';
    }
    return {
      reply,
      inner_delusion: delusion,
      writeback: { valence: spoken ? 0.08 : 0.02, arousal: 0.28, scent_delta: spoken ? 0.04 : 0.01, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  const askAtmosphere = /空気|集まっ|主|導き|囲い|よそ者|派閥|先導|ついて行/.test(msg);
  const askIllness = /病|熱|咳|風邪|疫|流行り|感染|うつる|悪寒|看病/.test(msg);
  const askCraft = /不思議|技|工夫|精巧|傑作|失われ|直せ|直ら|仕組み|匠|変わった.*石|昔の.*石/.test(msg);
  const askFood = /食べ|飯|めし|ご飯|ごはん|食事|腹|おなか|お腹|空腹|飢|魚|木の実|畑|収穫|倉|食料/.test(msg);
  const askBond = /友達|仲間|家族|隣人|一緒|知り合い|相棒|子ども|子供|親子|親しい|両親|わが子|誰と|人間関係|縁|仲良し|仲が|仲良/.test(msg);
  const askBridge = /橋|渡河|対岸|洪水|増水|落橋|決壊|川/.test(msg);
  const askWeather = /天気|雨|雪|霧|嵐|空|晴れ|森|木|林|季節|寒|暑/.test(msg);
  const askWhere = /どこ|場所|景色|見え|周り|街|建物|塔|風景/.test(msg);
  const askAction = /何して|なに|仕事|作|積|歩|暮らし|生活|役割/.test(msg);
  const askFeel = /体調|気分|元気|調子|疲れ|大丈夫|平気/.test(msg);
  const askPast = /昔|過去|親|先代|記憶|年齢|歳|いく|誰|名前|男|女/.test(msg);

  const partnerTxt = p.bond_partner_id && p.bond_kind_label
    ? (p.bond_partner_alive
      ? `${isChild ? 'なかよし' : p.bond_kind_label}の#${p.bond_partner_id}${p.bond_partner_age >= 0 ? `（${p.bond_partner_age}歳・${p.bond_partner_sex_label}）` : ''}`
      : `まえにいた#${p.bond_partner_id}`)
    : '';
  const forestBit = p.near_forest >= 2
    ? (isChild ? `すぐよこに木がいっぱいの林がある${v.yo}。` : `すぐ脇に${p.near_forest}区画ほど雑木林が揺れてる${v.yo}。`)
    : p.near_forest === 1
    ? (isChild ? `ちかくに木がある${v.neV}。` : `近くに木立がある${v.neV}。`)
    : '';

  if (askAtmosphere) {
    const hubTier = Math.floor(p.hub_tier || 0);
    const hubStance = Math.floor(p.hub_stance || 0);
    const followId = Math.floor(p.following_id || 0);
    const followStance = Math.floor(p.follow_stance || 0);
    const openEras = Math.floor(p.open_gathering_eras || 0);
    const closedEras = Math.floor(p.closed_enclosure_eras || 0);
    let reply;
    let delusion;
    let wb;
    if (hubTier >= 1 && hubStance > 0) {
      reply = isChild
        ? `べつにひとりじめじゃない${v.yo}。みんなおなかがすいてるから、いつものともだちで先にくばってるだけ${v.d}。`
        : g === 'elder'
        ? (isMale
          ? `わしは何も囲っておらん。倉が尽きたら元も子もないから、幾度も飢えをしのいだ者から順に守っておるだけじゃ。`
          : `別にいじわるで断ってるわけじゃないよ。先が読めない年なんだから、身内から先に守るのは昔から仕方ないねぇ。`)
        : g === 'youth'
        ? `べつに追い出したいわけじゃない${v.yo}。俺たちも生きるのに必死で、まずは同じ路地の仲間を先に見てるだけ${v.d}。`
        : `別に誰かを締め出したいわけじゃない${v.yo}。足りないときに誰でも入れたら、結局みんな共倒れになる。まずは同じ路地の者から守るだけ${v.d}。`;
      delusion = '倉を守っているだけなのに、よそから冷たい目で見られている気がする';
      wb = { valence: -0.06, arousal: 0.34, scent_delta: 0.01, fear_delta: 0.06 };
    } else if (hubTier >= 1 && hubStance <= 0) {
      reply = isChild
        ? `えっ、みんな${v.p}のそばにあそびに来てるだけ${v.d}！ いっしょにいた方がなんだかほっとするみたい${v.d}。`
        : g === 'elder'
        ? (isMale
          ? `導いておるつもりなどないわい。ただ慌てず焚き火を囲んでおったら、自然と人が寄ってくるだけじゃ。`
          : `あたしはいつも通りここにいるだけだよ。みんな落ち着きたいんだろうねぇ、来たい者は来るといいよ。`)
        : `先導してるつもりなんてない${v.yo}。いつも通り${roleLabel}の仕事をしてたら、いつの間にか人が集まるようになっただけ${v.d}。`;
      delusion = '集まってきた人たちの期待に少し気が引き締まった';
      wb = { valence: 0.14, arousal: 0.28, scent_delta: 0.05, fear_delta: 0.0 };
    } else if (followId > 0 && followStance > 0) {
      reply = isChild
        ? `今は#${followId}の近くにいると安心する${v.nda}。あっちのおくらは、よその人はちょっと入りにくそう${v.d}。`
        : g === 'elder'
        ? (isMale
          ? `最近は#${followId}の軒先に寄っておるわい。少しきつく線引きしておるが、慌ただしい年じゃから無理もないのう。`
          : `ここのところは#${followId}のそばで様子を見てるよ。少し閉じた空気だけど、ひとりよりはずっと心強いねぇ。`)
        : g === 'youth'
        ? `最近は#${followId}のまわりで動くことが多い${v.yo}。ちょっと入りづらい空気だけど、今はひとりより安心${v.d}。`
        : `最近は#${followId}の近くにいるようにしてる${v.yo}。少し身内びいきが過ぎる気もする。でも物騒な時季は頼れる所がある方が安心${v.d}。`;
      delusion = '今の寄り合いから外れたら食べ物を分け合えない気がした';
      wb = { valence: -0.02, arousal: 0.30, scent_delta: 0.02, fear_delta: 0.05 };
    } else if (followId > 0) {
      reply = isChild
        ? `#${followId}のそばはしずかで、なんだかホッとする${v.nda}。ついそっちへ歩いちゃう${v.yo}。`
        : g === 'elder'
        ? (isMale
          ? `この頃は#${followId}のそばでひと息ついておる。余計なことを言わぬ者ほど、こういう時は落ち着くものじゃ。`
          : `最近は#${followId}の軒先に自然と足が向くよ。穏やかな人のそばだと、雨の音も少し優しく聞こえるねぇ。`)
        : `自然と#${followId}のそばへ足が向く${v.nda}。特別な決まりがあるわけじゃない。でもあそこにいると街の空気が落ち着いて感じる${v.yo}。`;
      delusion = '穏やかな人のそばへ集まる気配を誰かが覗いている気がする';
      wb = { valence: 0.12, arousal: 0.24, scent_delta: 0.04, fear_delta: 0.0 };
    } else if (closedEras > 0 && openEras > 0) {
      reply = isChild
        ? `みんなでなかよくあつまる日もあれば、ちょっとよそよそしい日もある${v.neV}。${place}ではふつうに遊んでる${v.yo}。`
        : `この街の空気は季節や作柄ですぐ変わる${v.yo}。穏やかな人のまわりに集まる時期もあれば、身内だけで石倉を固める時期もある${v.neV}。`;
      delusion = '街の集まりの空気の揺らぎを気にかける声が混ざった';
      wb = { valence: 0.02, arousal: 0.26, scent_delta: 0.03, fear_delta: 0.02 };
    } else if (closedEras > 0) {
      reply = isChild
        ? `ごはんがすくないと、みんな同じおうちのひとだけでかたまっちゃうみたい。今は${place}にいる${v.yo}。`
        : `食べ物や体調が怪しくなると、同じ路地の者だけで固まってしまうことがある${v.neV}。今は${place}で自分のペースで歩いてる${v.yo}。`;
      delusion = 'よそ者扱いされた時の空気を誰かが思い出させた';
      wb = { valence: -0.04, arousal: 0.28, scent_delta: 0.02, fear_delta: 0.04 };
    } else {
      reply = isChild
        ? `みんなバラバラに歩いてるよ。${place}でもそれぞれすきなことしてる${v.neV}。`
        : `今はこれといって誰かの下に固まってるわけじゃない${v.neV}。${place}でもみんな自分の${roleLabel}の歩幅や焚き火の調子で動いてる${v.yo}。`;
      delusion = '街の集まり具合を気にする不思議な声だった';
      wb = { valence: 0.06, arousal: 0.22, scent_delta: 0.03, fear_delta: 0.0 };
    }
    return {
      reply,
      inner_delusion: delusion,
      writeback: wb,
      source: 'uzu-offline-L3'
    };
  }

  if (askIllness) {
    const hs = Math.floor(p.health_state || 0);
    const inf = Math.floor(p.infected_count || 0);
    const nearSick = Math.floor(p.near_sick || 0);
    const waves = Math.floor(p.epidemic_waves_total || 0);
    if (isChild) {
      const hBit = hs === 2 ? `いま、すごくあつくてせきがでて、あるくのもつらい${v.nda}。` : hs === 1 ? `なんだかさむくて、ねつがでそう${v.d}。` : hs === 3 ? `ねつは下がったけど、まだちょっとだるい${v.yo}。` : `ぼくも…ううん、${v.p}は元気${v.d}！`;
      const cBit = inf >= 12 ? `まちでも${inf}にんくらいねつがでてるみたい。${nearSick > 0 ? `ちかくにもしんどそうな人がいるよ。` : 'あぶないから、あまりくっつかないようにしてるよ。'}` : waves > 0 ? `まえにもねつがはやったことがあるから、つめたくしないようにしてる${v.neV}。` : `いまはまわりもみんな元気そう${v.d}！`;
      return {
        reply: `${hBit}${cBit}`,
        inner_delusion: hs > 0 ? 'ねつのときにかぜのこえが聞こえた' : 'げんきかどうかきかれたよ',
        writeback: { valence: hs > 0 || inf >= 12 ? -0.14 : 0.04, arousal: inf >= 12 ? 0.40 : 0.25, scent_delta: 0.0, fear_delta: hs > 0 || inf >= 12 ? 0.09 : 0.02 },
        source: 'uzu-offline-L3'
      };
    }
    const healthSent = hs === 2
      ? `今は高熱と咳がつらくて、動くのもやっと${v.d}。`
      : hs === 1
      ? `少し悪寒がして体が重だるい${v.yo}。`
      : hs === 3
      ? `熱はやっと引いたばかりで、まだ本調子じゃない${v.yo}。`
      : roleMeta.id === 9
      ? `手元にある湯と布で、せめて冷えを逃がすようにしてる${v.yo}。`
      : `今のところ自分の体は健やか${v.d}。`;
    const cityBit = inf >= 12
      ? `街全体でも${inf}人ほど熱を出してて、${nearSick > 0 ? `すぐそばにも${nearSick}人くらい具合が悪そうな人がいる` : '湿った路地や人混みは避けてる'}${v.nda}。`
      : waves > 0
      ? `今は落ち着いてるけど、前にも流行り病が街を巡ったから油断できない${v.neV}。`
      : `今のところ周囲で熱病が流行ってる様子はない${v.neV}。`;
    const reply = g === 'elder'
      ? (isMale ? `${healthSent}湿気の多い年ほど熱が巡るものじゃ。${cityBit}` : `${healthSent}雨季の冷えと空き腹が重なると危ないねぇ。${cityBit}`)
      : `${healthSent}${cityBit}`;
    return {
      reply,
      inner_delusion: hs > 0 ? '熱で頭がぼんやりする日に限って奇妙な声が響く' : '街の病の気配を探っている声に感じた',
      writeback: { valence: hs > 0 || inf >= 12 ? -0.14 : 0.04, arousal: inf >= 12 ? 0.40 : 0.25, scent_delta: 0.0, fear_delta: hs > 0 || inf >= 12 ? 0.09 : 0.02 },
      source: 'uzu-offline-L3'
    };
  }

  if (askCraft) {
    const mind = Math.floor(p.mind_tier || 0);
    const nearOop = Math.floor(p.near_ooparts || 0);
    const nearLost = Math.floor(p.near_lost_ooparts || 0);
    const activeOop = Math.floor(p.active_ooparts || 0);
    const lostOop = Math.floor(p.ooparts_lost_total || 0);
    let reply;
    if (mind >= 2) {
      reply = isChild
        ? `石や木ってね、ちょっとななめにするとかるくつめる${v.nda}！ でもみんなに話しても「へぇ？」って顔するだけ${v.d}。`
        : g === 'elder'
        ? (isMale ? `力の逃がし方ひとつで、${roleLabel}の仕事も長持ちするもんじゃが、誰にも伝えきれぬのがもどかしいわい。${activeOop > 0 ? `まだ${activeOop}基ほど残ってはいるのう。` : ''}` : `あたしには継ぎ目がどう力を逃がしてるか見えるんだけどね、誰も同じようには組めないんだよ。`)
        : `力のかかり方を少し逃がすだけで、崩れにくく湿気も避けられる作りになる${v.nda}。でも周りに話しても伝わらない。${lostOop > 0 ? `前の${lostOop}基も誰も直せなくて傷んでしまった${v.neV}。` : `${activeOop > 0 ? `まだ${activeOop}基は残ってる。` : ''}いつまで保つか分からない${v.yo}。`}`;
    } else if (nearOop > 0 || activeOop > 0) {
      reply = isChild
        ? `あっちのふるい石のおうち、すごくピカピカしてる${v.nda}！ だれがどうやってつくったのか、みんなわからないんだって！`
        : g === 'elder'
        ? (isMale ? `昔からあるあの精巧な細工じゃな。今の連中が真似して直そうとすると、かえって隙間を傷めてしまうのじゃ。` : `街のどこかに、やけに精密な石造りがあるのさ。仕組みが分からなくて、手を入れるほど崩れちまうんだよ。`)
        : `街に${activeOop || nearOop}基ほど、誰の手で組まれたか見当もつかない精巧な細工がある${v.nda}。真似して補修しようとしても、かえってガタついてしまう${v.neV}。`;
    } else if (nearLost > 0 || lostOop > 0) {
      reply = isChild
        ? `むかしすごくきれいな石がつんであったらしいけど、なおし方がわからなくてボロボロになっちゃったんだって。`
        : `昔この街に${lostOop || nearLost}基ほど変わった工夫の細工があったらしい。でも今は誰も直し方を知らなくて失われてしまった${v.yo}。`;
    } else {
      reply = isChild
        ? `ちかくには、まだふしぎな石は見あたらない${v.neV}。`
        : `${v.p}の周りには、まだ特別な細工は見当たらない${v.neV}。${roleMeta.shortNote}${v.yo}。`;
    }
    return {
      reply,
      inner_delusion: mind >= 2 ? '自分の見えていた工夫を誰かが理解してくれたのかもしれない' : '失われた古い細工の話を誰かが掘り起こしている気がした',
      writeback: { valence: mind >= 2 ? 0.18 : 0.04, arousal: 0.34, scent_delta: 0.05, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askBridge) {
    const closed = Math.floor(p.closed_bridges || 0);
    const fell = Math.floor(p.bridges_collapsed_total || 0);
    const heardSnap = Array.isArray(p.recent_sensations) && p.recent_sensations.some(s => s.includes('石橋が川へ崩れ落ちる'));
    if (isChild) {
      const fBit = fell > 0 ? `まえに大きい雨で${fell}ほんおちちゃったから、こんどの橋はじょうぶだといいな。` : '';
      const reply = closed > 0
        ? `川にはいま${closed}ほんも石の橋がある${v.nda}！ ${p.nearby_bridges > 0 ? 'ここからすぐ渡れて、むこうぎしまで行けるよ！' : 'むこうぎしのあかりまで見えてきれいだよ！'}${fBit}`
        : `まだむこうぎしまでつながった橋はなさそう${v.neV}。${fBit}`;
      return {
        reply,
        inner_delusion: fell > 0 ? 'おちた橋の音を思いだしちゃった' : 'むこうぎしに渡ってみたくなったよ',
        writeback: { valence: fell > 0 ? -0.08 : 0.12, arousal: 0.35, scent_delta: fell > 0 ? 0.02 : 0.06, fear_delta: fell > 0 ? 0.08 : 0.0 },
        source: 'uzu-offline-L3'
      };
    }
    const roleBridge = roleMeta.id === 8 ? '欄干と橋脚の音を聞き分けて回ってる。' : roleMeta.id === 5 ? '橋の下の淀みは魚が集まるからよく見る。' : '';
    const fellBit = fell > 0
      ? (heardSnap ? `さっき石橋が川へ呑まれる轟音を聞いたばかりで足がすくむ${v.yo}。` : `前に増水で${fell}本落ちたから、みんな別の瀬へ架け直してる${v.nda}。`)
      : '';
    const reply = closed > 0
      ? (g === 'elder'
        ? (isMale ? `東西の両岸を結ぶ石橋が今は${closed}本立っておるわい。${roleBridge}${fellBit}` : `両岸を繋ぐ石の橋が今は${closed}本あるよ。${roleBridge}${fellBit || '灯りが川面に映っていい眺めさ。'}`)
        : `今は両岸を繋ぐ石のアーチ橋が${closed}本架かってる${v.yo}。${roleBridge}${fellBit}`)
      : `${v.p}が見る限り、今はまだ対岸まで繋がりきった石橋は見当たらない${v.neV}。${fellBit}`;
    return {
      reply,
      inner_delusion: fell > 0 ? '落ちた石橋の話を誰かが蒸し返している気がする' : '川の向こう岸へ渡る道を気にする声が混ざった',
      writeback: { valence: fell > 0 ? -0.08 : 0.12, arousal: 0.35, scent_delta: fell > 0 ? 0.02 : 0.06, fear_delta: fell > 0 ? 0.08 : 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askFood) {
    const rawMeal = p.last_meal_label && p.last_meal_label !== 'まだ口にしていない' ? p.last_meal_label : '';
    const meal = isChild ? simplifyTextForChild(rawMeal) : rawMeal;
    const satTxt = isChild ? simplifyTextForChild(p.satiety_label || 'おなかはちょうどいい') : (p.satiety_label || '腹具合はちょうどよい');
    const granaries = Math.floor(p.granary_count || 0);
    const hungry = Math.floor(p.hungry_citizens || 0);
    const isHungry = (p.satiety ?? 0.65) < 0.38;
    if (isChild) {
      const mBit = meal ? `さっき「${meal}」を食べた${v.yo}！` : `きょうはまだ何も食べてない${v.nda}。`;
      const sBit = granaries > 0 ? `おくらが${granaries}つもあって、みんなでおこめやむぎをわけあう${v.nda}。` : `かわやもりへ食べものをさがしに行く${v.yo}。`;
      return {
        reply: `${mBit}${satTxt}。${sBit}`,
        inner_delusion: isHungry ? 'おなかがすいてるときにごはんの話をされた' : '今日のたべものの話をきかれたよ',
        writeback: { valence: isHungry ? -0.14 : 0.16, arousal: isHungry ? 0.36 : 0.24, scent_delta: isHungry ? 0.0 : 0.06, fear_delta: isHungry ? 0.06 : 0.0 },
        source: 'uzu-offline-L3'
      };
    }
    const roleFood = roleMeta.id === 5 ? '浅瀬の流れが濁らなければ魚もまずまず揚がる。'
      : roleMeta.id === 6 ? '林の奥の木の実や山菜を毎日見回ってる。'
      : roleMeta.id === 7 ? '石倉に湿気が回らないよう気を使ってる。' : '';
    const storeBit = granaries > 0
      ? `街には石倉が${granaries}か所あって、${season === '凍結の冬' ? '冬越しの穀物を分け合ってる' : '余った収穫を蓄えてる'}${v.nda}。`
      : 'まだ大きな石倉は見当たらないから、川岸や林へ採りに行くしかない。';
    const hungryBit = hungry >= 80 ? `今年は食べ物が足りなくて、近所でも${hungry}人ほど腹を空かせてる${v.neV}。` : '';
    const mealBit = meal ? `さっきは「${meal}」を食べたところ${v.d}。` : '今日はまだ何も口にしていない。';
    const reply = g === 'elder'
      ? `${mealBit}${satTxt}${v.yo}。${roleFood}${storeBit}${hungryBit}`
      : `${mealBit}${satTxt}。${roleFood}${storeBit}${hungryBit}`;
    return {
      reply,
      inner_delusion: isHungry ? '腹が減っているときほど食べ物の話をされる気がする' : '今日の食い物や石倉の中身を誰かが覗き込んでいる気がした',
      writeback: { valence: isHungry ? -0.14 : 0.16, arousal: isHungry ? 0.36 : 0.24, scent_delta: isHungry ? 0.0 : 0.06, fear_delta: isHungry ? 0.06 : 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askBond) {
    const reply = partnerTxt
      ? (p.bond_partner_alive
        ? (isChild
          ? `${v.p}ね、${partnerTxt}とよくいっしょにいる${v.nda}！ ${place}であうと安心する${v.yo}。`
          : g === 'elder'
          ? (isMale ? `最近は${partnerTxt}とよく顔を合わせるわい。${roleMeta.partnerPhrase}仲じゃ。` : `最近は${partnerTxt}とよく顔を合わせるよ。${roleMeta.partnerPhrase}とほっとするねぇ。`)
          : `よく${partnerTxt}と顔を合わせる${v.neV}。${v.p}は「${roleLabel}」だけど、${roleMeta.partnerPhrase}相手がいると気が楽${v.d}。`)
        : (isChild ? `${partnerTxt}、もう見かけなくてちょっとさびしい${v.nda}。` : `${partnerTxt}がいたけど、もう見かけなくなった${v.neV}。`))
      : (isChild ? `${v.p}、まだきまったなかよしはいないけど、みんなとあそぶのはすき${v.d}。` : `${v.p}はまだ誰かと深く結ばれてはいない${v.nda}。${roleLabel}として自分の歩幅で歩いてる${v.yo}。`);
    return {
      reply,
      inner_delusion: partnerTxt ? `${partnerTxt}との縁を気にしているみたい` : '一人きりの足音を見透かされた気がした',
      writeback: { valence: partnerTxt ? 0.14 : 0.0, arousal: 0.3, scent_delta: 0.06, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askWeather) {
    const reply = isChild
      ? `きょうのお空は「${weather}」${v.d}！ ${season}のにおいがして、外が気持ちいい${v.yo}。${forestBit}`
      : g === 'elder'
      ? (isMale ? `今日の空模様は「${weather}」じゃ。${season}らしくなってきたのう。${roleMeta.shortNote}。${forestBit}` : `今日の空は「${weather}」だよ。${season}の空気が染みてくるねぇ。${forestBit}`)
      : `今は「${weather}」${v.d}。${tod}の${place}だと${roleMeta.sensory}がよくわかる${v.yo}。${forestBit}`;
    return {
      reply,
      inner_delusion: `${weather}の下で同じ風を感じている気がした`,
      writeback: { valence: 0.05, arousal: 0.25, scent_delta: 0.05, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askWhere) {
    const reply = isChild
      ? `${tod}の${place}（${dialect}）にいる${v.yo}！ ${goalSentence}ちかくに${Math.floor(p.nearby_people || 0)}にんくらいいる${v.neV}。${forestBit}`
      : `${tod}の${place}（${dialect}）にいる${v.yo}。${goalSentence}周りには${Math.floor(p.nearby_people || 0)}人ほど往来がある${v.neV}。${forestBit}`;
    return {
      reply,
      inner_delusion: `${place}の様子を知りたがる声だった`,
      writeback: { valence: 0.05, arousal: 0.22, scent_delta: 0.04, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askAction) {
    if (isChild) {
      const actEasy = simplifyTextForChild(p.action_state || 'あるいてる');
      return {
        reply: `${place}で${actEasy}ところ${v.d}！ ${goalSentence}${roleLabel}のまねごとで、まいにちあちこち行ってる${v.yo}。`,
        inner_delusion: `なにをしてるのか聞かれたよ`,
        writeback: { valence: 0.08, arousal: 0.24, scent_delta: 0.04, fear_delta: 0.0 },
        source: 'uzu-offline-L3'
      };
    }
    const buildBit = (roleMeta.id === 1 || p.structures_built > 0)
      ? `これまで${Math.floor(p.structures_built || 0)}回ほど石も積んだ${v.yo}。`
      : '';
    const reply = `${roleLabel}として、普段は${roleMeta.work}暮らし${v.d}。今は${place}で${p.action_state || '周囲の様子をうかがっている'}ところ${v.d}。${goalSentence}${buildBit}`;
    return {
      reply,
      inner_delusion: `自分の${roleLabel}としての動きを見られている気がした`,
      writeback: { valence: 0.08, arousal: 0.24, scent_delta: 0.04, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askFeel) {
    const isBad = p.gut_tone < -0.22 || p.energy < 0.35;
    const isGood = p.gut_tone > 0.22 && p.energy > 0.55;
    const reply = isBad
      ? `${v.huh}${isChild ? 'ちょっとしんどい' : '正直あまり良くない'}${v.neV}……${somatic}。${season}の空気も重く感じる${v.nda}。`
      : isGood
      ? `${somatic}。${isChild ? `おひさまのにおいがいい${v.neV}！` : `${tod}の風も心地よくて、${roleMeta.sensory}も悪くない${v.neV}。`}`
      : `${somatic}。${weather}の中、${roleLabel}のペースでやってる${v.yo}。`;
    return {
      reply,
      inner_delusion: isBad ? (isChild ? 'だるいときにかぜのこえが聞こえた' : '調子が崩れている日に限って変な声が響く') : '今の自分の体調を誰かに確かめられた気がした',
      writeback: { valence: isBad ? -0.15 : isGood ? 0.2 : 0.05, arousal: 0.25, scent_delta: isBad ? 0.0 : 0.05, fear_delta: isBad ? 0.05 : 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askPast) {
    const reply = isChild
      ? `${v.p}は今年${age}歳${v.d}！ まだ小さいからむかしのことはあんまりしらないけど、これからいっぱいあるく${v.nda}。`
      : g === 'elder'
      ? `${v.p}はこの家系の第${p.generation}世代、もう${age}歳になる${roleLabel}${v.d}。いくつもの崩落と立て直しを見てきたが、最後に残るのは歩いた道だけじゃ。`
      : `${v.p}はこの家系の第${p.generation}世代、今年${age}歳の${roleLabel}${v.d}。名前なんて立派なものはここじゃ誰も呼ばない。どの道を通って、どう暮らしたかだけが残る${v.nda}。`;
    return {
      reply,
      inner_delusion: isChild ? '何さいか聞かれたよ' : '自分の生い立ちを聞き出された気がした',
      writeback: { valence: 0.08, arousal: 0.35, scent_delta: 0.05, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  // Default / greeting response — clean sentence boundaries (ZERO `だぜけど` / `よけど` / `じゃけど`!)
  const recentRaw = Array.isArray(p.recent_sensations) && p.recent_sensations.length ? p.recent_sensations[0] : '';
  const recentEasy = isChild ? simplifyTextForChild(recentRaw) : recentRaw;
  const recentText = recentEasy ? `さっき${recentEasy}ばかり${v.d}。` : '';
  const nightBit = p.is_night ? (isChild ? 'たきびのそばで、' : '焚き火のそばで暖まりながら、') : '';
  const weatherBit = weather !== '快晴' ? `「${weather}」の中、` : '';
  const rumorHint = isChild ? simplifyTextForChild(p.rumor_echo_hint || 'かぜのこえ') : (p.rumor_echo_hint || '風の声');
  const rumorBit = p.nearby_rumor_carriers >= 2
    ? `近所では「${rumorHint}」のうわさが広がってる${v.yo}。`
    : '';
  const partnerBit = partnerTxt && p.bond_partner_alive
    ? `さっき${partnerTxt}ともすれ違った${v.yo}。`
    : '';
  const irritable = p.gut_tone < -0.20;
  const reply = irritable
    ? `${v.huh}風のすきまから変な声がする${v.neV}。${recentText}${weatherBit}${nightBit}${place}にいる${v.kedo}${somatic}。${goalSentence}${rumorBit}`
    : `${v.listen}${recentText}${weatherBit}${nightBit}${tod}の${dialect}・${place}で、${roleLabel}として過ごしてる${v.yo}。${goalSentence}近くに${Math.floor(p.nearby_people || 0)}人ほどいる${v.neV}。${rumorBit || partnerBit}`;
  return {
    reply,
    inner_delusion: irritable ? (isChild ? 'ねむたいのにへんなこえがした' : '体の調子が悪い日に限って奇妙な声が聞こえる') : `${place}の風に混ざる声に耳が反応した`,
    writeback: { valence: irritable ? -0.1 : 0.1, arousal: 0.3, scent_delta: 0.04, fear_delta: irritable ? 0.05 : 0.0 },
    source: 'uzu-offline-L3'
  };
}

const TOPIC_LABELS = Object.freeze([
  '',
  '不思議な細工の噂',
  '体調・看病',
  '天気・雨宿り',
  '石橋・水音',
  '食料・採集',
  '縁の挨拶',
  '路地の噂',
  '夜の炉端',
  '日々の暮らし',
  '集いの気配',
  '囲い込みの空気',
  '旅とすれ違い'
]);

const TOPIC_EXCHANGES = Object.freeze({
  1: [
    ['あの石組み、継ぎ目が妙に綺麗だな', '誰が組んだんだか、真似できないよ'],
    ['古い倉の細工、雨でも乾いてるぞ', '直し方を誰も知らないらしいな'],
    ['あそこの軒、重みが逃がしてある', '昔の職人は何が見えてたんだか'],
    ['妙に丈夫な壁があるって聞いたぞ', '触るなよ、かえって傷めちまう'],
    ['石の表面が妙になめらかなんだ', 'どうやって削ったんだろうな'],
    ['崩れた跡から不思議な金具が出た', '誰も使い道がわからなくてな'],
    ['あの一角だけ風が静かなんだよ', '組み方がまるで別物らしいぜ']
  ],
  2: [
    ['また熱が出た人がいるらしい', '冷えないうちに暖かくしないとな'],
    ['湯を沸かした、少し飲むか', '助かる、腹の底から温まるよ'],
    ['朝方から少し咳が長引いててな', '無理せず軒下で休んでおけよ'],
    ['湿気が多い年は流行りやすいな', '温かい飯をちゃんと食っとこう'],
    ['布を濡らして額に当ててきた', 'おつかれ、あとで代わってやるよ'],
    ['顔色、今日はずいぶん良いな', 'おかげで熱が引いて軽くなったよ']
  ],
  3: [
    ['今日は川霧が濃いし雨も強い', '軒先で少しやり過ごそう'],
    ['石畳が濡れてよく光るな', '上がったらまた動けばいいさ'],
    ['風向きが変わってきたみたいだ', 'ひと雨来る前に戻っておこう'],
    ['空が低く垂れ込めてきたな', '洗濯物じゃないけど湿気は嫌だ'],
    ['晴れ間が見えてホッとしたよ', '今のうちに石を乾かせるな'],
    ['木々の匂いが雨上がりで強いぞ', 'いい匂いだ、深呼吸したくなる']
  ],
  4: [
    ['今日の水音、ちょっと早いな', '橋脚の石をあとで見ておくよ'],
    ['対岸の灯り、よく見えるな', '橋があるだけで行き来が楽だ'],
    ['欄干の苔、少し増えてきた', '滑らないうちに削っておくか'],
    ['橋の真ん中、風が涼しいな', '立ち止まらず渡る人も増えた'],
    ['川底の石が澄んでよく見えるぞ', '増水前だから落ち着いてるんだ'],
    ['むこう岸の屋根、色が違うな', '石の取り方がちょっと違うんだ']
  ],
  5: [
    ['石倉の湿気、今日はどうだ', '風通しいいぞ、無事そうだ'],
    ['今年の蓄えはなんとか保つか', '無駄にしなければ大丈夫さ'],
    ['中庭の畑、少し芽が伸びたな', '雨がいい具合に当たったよ'],
    ['今日は川が澄んで魚が多いぞ', 'いいな、炉端で分け合おう'],
    ['林の奥で木の実がよく採れた', '助かる、乾かしておこう'],
    ['冬越しの分、少し多めに残そう', 'ああ、備えておけば安心だな'],
    ['いい匂いの草を摘んできたぞ', '今夜の汁に入れると美味そうだ']
  ],
  6: [
    ['おう、また顔が合ったな', '同じ路地だと落ち着くよな'],
    ['今日はそっちの方を回るのか', 'ああ、また後で炉端でな'],
    ['変わりはないか、元気そうだな', 'お前の方も足取りが軽いぞ'],
    ['いつもこの辺ですれ違うな', '道が繋がってると会えるもんだ'],
    ['何かあったらすぐ声かけてくれ', 'ありがとな、そっちも無理するな'],
    ['今朝はもう食べてきたのか？', 'ああ、おかげでしっかり動けるよ']
  ],
  7: [
    ['さっき変な風の噂を聞いたぞ', 'へえ、また誰かの思い込みか'],
    ['東岸の方で話が広まってるらしい', '風の反響みたいにすぐ広がるな'],
    ['西の軒先で妙な声を聞いたってさ', '耳鳴りかと思ったけど本当かな'],
    ['古い言い伝えがまた蒸し返されてる', '困った年ほど話に尾ひれがつく'],
    ['あの話、昨日と少し違うぞ', '人の口を巡ると形が変わるからな'],
    ['先代も似たような噂を語ってたな', 'ずっと残っていくものなんだね']
  ],
  8: [
    ['焚き火があるとやっぱり違うな', '夜は石が冷えるから助かるよ'],
    ['もうこんな時間か、静かだな', '明日の朝も早そうだ、休もう'],
    ['薪がぱちぱち鳴って落ち着くな', 'この音を聞くと一日が終わるよ'],
    ['星がよく見える夜になったな', '明日は乾いたいい天気になりそうだ'],
    ['スープの残り、まだ温かいぞ', '一杯もらおうかな、冷えたんだ'],
    ['みんなもう軒下へ戻ったみたいだ', '火の番、少しだけ見ておこう']
  ],
  9: [
    ['今日もいい風が抜けてるな', '歩きやすい日で助かるよ'],
    ['この辺の石畳、だいぶ馴染んだ', '何年も踏まれて丸くなったな'],
    ['新しい軒がまた一つ増えてるぞ', '気づかないうちに街が変わるね'],
    ['向こうの空き地、木が増えてきた', '前とは景色が全然違うな'],
    ['ちょっと一息ついてから行くか', 'いいな、日陰で休んでいこう'],
    ['今日はやけに鳥の声が響くな', '静かな朝は気持ちがいいよ'],
    ['あの塔の影、ここまで伸びるか', '夕暮れ時はずいぶん長くなるな']
  ],
  10: [
    ['あっちの軒先、落ち着いてるな', '困った時はみんな寄るらしい'],
    ['誰が決めたわけでもないのにな', '慌てない人のそばは安心する'],
    ['石倉も気持ちよく開けてるぞ', 'ありがてえ、冬を越せそうだ'],
    ['自然と人が集まる場所があるな', 'ああ、笑い声が絶えないもんな'],
    ['あの人と話すと焦りが消えるよ', '不思議と空気がやわらぐんだよ'],
    ['今日もみんな分け合ってたな', 'こうやって乗り切っていきたいね']
  ],
  11: [
    ['向こうの倉、また渋られたぞ', 'いつもの顔ぶれだけらしいな'],
    ['同じ路地の者で固めすぎだろ', '足りない年なんだ、仕方ないさ'],
    ['よそ者扱いされるのは嫌だな', '落ち着けばまた開くはずだ'],
    ['前は誰でも通れた道なのにな', '少しピリピリした時期だよな'],
    ['別の路地から回り道するか', 'ああ、今は揉めたくないからな'],
    ['春になれば空気も緩むさ', 'そうだといいんだけどな']
  ],
  12: [
    ['おっ、今日は遠くまで行くのか', '対岸の倉まで足を伸ばすんだ'],
    ['けっこう歩いてきたみたいだな', '風が気持ちよくてつい遠くまで'],
    ['こっちの道は初めて通るよ', '橋を抜けるとすぐ開けるぞ'],
    ['森の向こうまで見てこようかと', '暗くなる前には戻っておいで'],
    ['長いおつかい、ご苦労さんだな', 'おかげでいい景色を見られたよ'],
    ['さっき東の端まで行ってきたぞ', 'あっちの屋根、こっちと違うだろ'],
    ['川沿いをずっと歩いてきたんだ', '水音がずっと続いて飽きないよ'],
    ['そろそろ元の区画へ戻る途中さ', '気をつけて帰れよ、またな']
  ]
});

// Crisp 10–22 char overheard exchanges with natural age/sex & 11-role texture.
// Strictly zero numeric cognition / exceptional-talent labels.
export function generateOverheardExchange(oh, variantSeed = 0, avoidKeys = null) {
  const topic = Math.max(1, Math.min(12, Math.floor(oh[OH.TOPIC] || 9)));
  const urgent = oh[OH.URGENT] > 0.5;
  const aId = Math.floor(oh[OH.A_ID] || 0);
  const bId = Math.floor(oh[OH.B_ID] || 0);
  const aRole = Math.floor(oh[OH.A_ROLE] || 0);
  const bRole = Math.floor(oh[OH.B_ROLE] || 0);
  const aMeta = getRoleMeta(aRole);
  const bMeta = getRoleMeta(bRole);
  const va = buildVoiceProfile(oh[OH.A_AGE], oh[OH.A_SEX] >= 0.5 ? 'male' : 'female');
  const vb = buildVoiceProfile(oh[OH.B_AGE], oh[OH.B_SEX] >= 0.5 ? 'male' : 'female');
  const weather = Math.floor(oh[OH.WEATHER] || 0);

  let pool = (TOPIC_EXCHANGES[topic] || TOPIC_EXCHANGES[9]).slice();
  if (topic === 2) {
    const aSick = oh[OH.A_HEALTH] >= 1 && oh[OH.A_HEALTH] <= 2;
    const bSick = oh[OH.B_HEALTH] >= 1 && oh[OH.B_HEALTH] <= 2;
    if (aSick) pool.unshift(['……少し悪寒がして重いな', '水でも飲んで軒下で休めよ']);
    if (bSick) pool.unshift(['無理するな、顔が赤いぞ', '……ありがとう、少し寒いんだ']);
  } else if (topic === 3 && weather === 4) {
    pool = [
      ['雪が積もると足音が消えるな', '屋根の雪、あとで落とそうぜ'],
      ['息が白いな、炉端に戻ろう', 'ああ、今夜は冷え込みそうだ'],
      ['雪景色だと道が違って見えるな', '滑らないように気をつけろよ'],
      ['手先がかじかんできたぞ', '焚き火で少し温まっていこう']
    ];
  } else if (topic === 3 && weather === 3) {
    pool = [
      ['すごい風だ、軒下へ寄れ', '石も濡れて滑る、気をつけろよ'],
      ['川の水音が高くなってきた', '橋の方、大丈夫だといいが'],
      ['屋根の石が鳴ってるぞ', '嵐が抜けるまで中で待とう'],
      ['横殴りの雨で見通しが悪いな', '足元の段差に気をつけてくれ']
    ];
  } else if (topic === 5) {
    if (oh[OH.A_SATIETY] < 0.38 || oh[OH.B_SATIETY] < 0.38) {
      pool.unshift(['そろそろ腹が減ってきたな', '石倉の穀物、少し残ってるか'], ['今日は食料が細いな……', '川岸か林へ様子を見に行こう']);
    } else if (aRole === 5 || bRole === 5) {
      pool.unshift(['浅瀬の匂いが変わってきた', '増水前かもしれないな']);
    } else if (aRole === 6 || bRole === 6) {
      pool.unshift(['森の湿気がいい感じだな', '嵐の前に少し摘んで帰るよ']);
    }
  } else if (topic === 6 && Math.floor(oh[OH.BOND_KIND] || 0) === 1) {
    pool.unshift(['今日はどこまで行くんだ？', '川の方だよ、暗くなる前に戻る'], ['腹は減ってないか？', '平気さ、そっちも無理するなよ']);
  } else if (topic === 9) {
    pool.unshift(
      [`${aMeta.sensory}が今日はいい`, `${bMeta.shortNote}${vb.neV}`],
      [`これから${aMeta.work}ところ`, `こっちも${bMeta.work}よ`]
    );
    if (va.group === 'child' && vb.group !== 'child') {
      pool.unshift(['ねえ、それどうやるの？', 'ゆっくり見て覚えるんだぞ']);
    } else if (va.group === 'elder' && vb.group === 'youth') {
      pool.unshift(['若いのに精が出るのう', 'まだまだ負けないぜ']);
    }
  }

  const startIdx = Math.abs(Math.floor(variantSeed + aId * 3 + bId * 7)) % pool.length;
  let chosenIdx = startIdx;
  if (avoidKeys && pool.length > 1) {
    for (let k = 0; k < pool.length; k++) {
      const idx = (startIdx + k) % pool.length;
      const key = `${topic}:${pool[idx][0]}`;
      if (!avoidKeys.has(key)) {
        chosenIdx = idx;
        break;
      }
    }
  }
  let [aLine, bLine] = pool[chosenIdx];
  const lineKey = `${topic}:${aLine}`;
  if (va.group === 'child') aLine = simplifyTextForChild(aLine);
  if (vb.group === 'child') bLine = simplifyTextForChild(bLine);

  return {
    mode: 'overhear',
    topic,
    lineKey,
    aId,
    bId,
    aRole,
    bRole,
    aLabel: `#${aId} ${aMeta.label}`,
    bLabel: `#${bId} ${bMeta.label}`,
    topicLabel: TOPIC_LABELS[topic] || '路地の会話',
    aLine: spontClip(aLine, 26),
    bLine: spontClip(bLine, 26),
    urgent
  };
}

export const SPONTANEOUS_TRIGGER_META = Object.freeze([
  // Body & Food (7)
  { id: 'fever_onset', cat: 'body', label: '発熱の悪寒', urgent: true },
  { id: 'recovered_fever', cat: 'body', label: '解熱の安堵', urgent: false },
  { id: 'saw_sick', cat: 'body', label: '隣人の不調', urgent: false },
  { id: 'hungry_now', cat: 'body', label: '空腹の訴え', urgent: false },
  { id: 'ate_meal', cat: 'body', label: '食事の余韻', urgent: false },
  { id: 'tired_stamina', cat: 'body', label: '疲労のため息', urgent: false },
  { id: 'somatic_lift', cat: 'body', label: '気分の冴え', urgent: false },
  // Work & Craft (6)
  { id: 'built_stone', cat: 'work', label: '石積みの一区切り', urgent: false },
  { id: 'masterwork_craft', cat: 'work', label: '匠の閃き', urgent: false },
  { id: 'failed_repair', cat: 'work', label: '補修のとまどい', urgent: false },
  { id: 'hearth_rest', cat: 'work', label: '炉端の休息', urgent: false },
  { id: 'role_observation', cat: 'work', label: '暮らしの眼差し', urgent: false },
  { id: 'scar_hesitate', cat: 'work', label: '傷跡へのためらい', urgent: false },
  // Journey & Terrain (7)
  { id: 'bridge_crossing', cat: 'journey', label: '橋渡りの風', urgent: false },
  { id: 'bank_shift', cat: 'journey', label: '対岸への到達', urgent: false },
  { id: 'journey_start', cat: 'journey', label: '旅立ち', urgent: false },
  { id: 'journey_arrive', cat: 'journey', label: '目的地到着', urgent: false },
  { id: 'entered_courtyard', cat: 'journey', label: '囲い中庭', urgent: false },
  { id: 'under_spire', cat: 'journey', label: '高層塔の足元', urgent: false },
  { id: 'river_or_forest', cat: 'journey', label: '水辺と森', urgent: false },
  // Time, Season & Weather (7)
  { id: 'dawn_morning', cat: 'time', label: '朝の気配', urgent: false },
  { id: 'dusk_evening', cat: 'time', label: '夕暮れの影', urgent: false },
  { id: 'deep_night', cat: 'time', label: '夜の静けさ', urgent: false },
  { id: 'rain_storm_shelter', cat: 'time', label: '雨宿り', urgent: false },
  { id: 'weather_cleared', cat: 'time', label: '雨上がり', urgent: false },
  { id: 'snow_or_fog', cat: 'time', label: '雪と川霧', urgent: false },
  { id: 'season_turn', cat: 'time', label: '季節の移ろい', urgent: false },
  // Society & Crisis (6)
  { id: 'catastrophe_flee', cat: 'society', label: '災害の切迫', urgent: true },
  { id: 'bridge_collapse_shock', cat: 'society', label: '落橋の衝撃', urgent: true },
  { id: 'heard_rumor', cat: 'society', label: '噂の反響', urgent: false },
  { id: 'bond_warmth', cat: 'society', label: '縁の温もり', urgent: false },
  { id: 'gathering_warmth', cat: 'society', label: '集いの安心', urgent: false },
  { id: 'enclosure_friction', cat: 'society', label: '閉じた空気', urgent: false },
  // City & Lineage (3)
  { id: 'city_shift_pop', cat: 'city', label: '人の増減', urgent: false },
  { id: 'city_shift_skyline', cat: 'city', label: '街並みの変化', urgent: false },
  { id: 'lineage_memory', cat: 'city', label: '先代の記憶', urgent: false }
]);

const SPONT_TRIGGER_MAP = Object.freeze(
  Object.fromEntries(SPONTANEOUS_TRIGGER_META.map(m => [m.id, m]))
);

function spontClip(str, maxLen = 30) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  const sliced = s.slice(0, maxLen);
  const punct = Math.max(sliced.lastIndexOf('、'), sliced.lastIndexOf('。'), sliced.lastIndexOf('…'));
  if (punct >= Math.floor(maxLen * 0.55)) return sliced.slice(0, punct).replace(/[、]+$/, '');
  return sliced.slice(0, maxLen - 1) + '…';
}

function spontTimeBucket(daySeconds) {
  const hr = (Number(daySeconds || 0) / 3600) % 24;
  if (hr >= 4 && hr < 8) return 0; // dawn
  if (hr >= 8 && hr < 16) return 1; // day
  if (hr >= 16 && hr < 20) return 2; // dusk
  return 3; // night
}

function spontMealWord(kind, isChild) {
  const k = Math.floor(kind || 0);
  if (isChild) return ['', 'さかな', '木のみ', 'やさい', 'おこめやむぎ'][k] || 'ごはん';
  return ['', '川魚', '木の実', '中庭の菜', '石倉の穀物'][k] || '飯';
}

function spontSeasonWord(season, isChild) {
  const s = Math.floor(season || 1);
  if (isChild) return ['', 'あめの多いきせつ', 'あつい夏', 'すずしい秋', 'さむい冬'][s] || 'きせつ';
  return ['', '増水期', '濃霧の夏', '乾風の秋', '凍結の冬'][s] || '季節';
}

function spontRoleLines(roleTag, isChild) {
  const r = Math.floor(roleTag || 0);
  if (isChild) {
    const cTable = [
      ['このみち、かぜがとおるね', '石のみち、あしがかるい', 'きょうはどの道あるこう'],
      ['石をひとつ、ちゃんとつも', 'おもい石もなれてきたよ', '雨のあとはよくくっつく'],
      ['川のむこうはどんなかな', '向こうぎしのやねがちがう', '橋があるとはやいね'],
      ['ふるい石、だれがおいたの', 'ここはしずかでいいかんじ', 'こけがいっぱい生えてる'],
      ['たきび、ぽかぽかあったかい', 'ほのおがパチパチいってる', 'はたけのめ、のびたかな'],
      ['さかな、きょうはおおいかな', '水の中がよくみえるよ', 'かわのおと、たのしいな'],
      ['木のみ、おちてないかな', 'はっぱのにおいがすき', 'もりのなかはすずしいね'],
      ['おくらの中、かわいてるかな', 'おこめ、みんなでおわけしよ', 'ネズミさんが来ないように'],
      ['橋の手すり、しっかりしてる', '川のおと、きょうははやい', 'みんな気をつけてわたって'],
      ['あついねつ、はやくさめてね', 'おゆをわかすとおちつくよ', 'みんなげんきがいちばん'],
      ['ふるいお話、わすれないよ', 'だれかにきかせたいな', 'むかしのひともいたんだね']
    ];
    return cTable[r] || cTable[0];
  }
  const aTable = [
    ['石畳の乾きで天気が読める', '風の抜け道を歩いておこう', '今日も人の流れが穏やかだ'],
    ['この石、継ぎ目の噛みがいい', '雨の後に積む石は馴染む', '壁の重み、少し逃がすか'],
    ['対岸の屋根色がまた変わった', '橋一つで往来が変わるな', '川風が頬に気持ちいい'],
    ['古い壁の下、不思議と静かだ', '苔の匂いが懐かしくなる', '昔の名残がまだ眠ってる'],
    ['薪の煙、いい具合に上がった', '夜の火種、絶やさずに置くか', '中庭の畑が潤ってくれた'],
    ['水面の濁りで増水が読める', '今日は浅瀬に魚が寄りそうだ', '川藻の匂いが強くなってきた'],
    ['森の湿気、木の実が育つ匂い', '嵐前は鳥の声が先に止む', '木立の下は風がやわらかい'],
    ['石倉の湿気、まずまず大丈夫', '穀物の乾き具合を確かめよう', '冬越し分をもう少し残すか'],
    ['橋脚を叩く水音が今日は低い', '欄干の苔を削っておくか', '橋の軋み、まだ落ち着いてる'],
    ['額の熱が早く引くといいが', '温かい湯が一番身体に効く', '冷えた夜ほど様子を見よう'],
    ['古い噂ほど形を変えて残るな', '誰の記憶が先に残るんだろう', '路地の囁きが遠くまで響く']
  ];
  return aTable[r] || aTable[0];
}

function spontInflectLine(base, v, mood) {
  let s = String(base || '').trim();
  if (!s) return s;
  if (v.group === 'child') {
    s = simplifyTextForChild(s);
    if (mood === 'down' && !s.includes('…')) s = `……${s}`;
    return spontClip(s, 30);
  }
  if (v.group === 'elder') {
    if (v.isMale) {
      s = s.replace(/だな$/, 'じゃのう').replace(/だ$/, 'じゃ').replace(/かもな$/, 'かもしれぬな').replace(/いいな$/, 'よいのう');
    } else {
      s = s.replace(/だな$/, 'だねぇ').replace(/だ$/, 'だよ').replace(/いいな$/, 'いいねぇ');
    }
  } else if (!v.isMale) {
    s = s.replace(/だな$/, 'ね').replace(/だぞ$/, 'よ').replace(/置くか$/, 'おこうかな').replace(/するか$/, 'しようかな').replace(/行くか$/, '行こうかな');
    if (v.group === 'youth') {
      s = s.replace(/だ$/, 'ね').replace(/じゃ$/, 'ね');
    } else {
      s = s.replace(/だ$/, 'わ').replace(/よな$/, 'わね');
    }
  } else if (v.group === 'youth') {
    s = s.replace(/だな$/, 'だな').replace(/だ$/, 'ぜ').replace(/よ$/, 'ぜ');
  }
  if (mood === 'down' && !s.startsWith('……')) s = `……${s}`;
  return spontClip(s, 30);
}

function spontPickVariant(list, seedVal, avoidKeys, keyPrefix) {
  if (!list || !list.length) return { text: '風が吹いているな', key: `${keyPrefix}:0` };
  const start = Math.abs(Math.floor(seedVal || 0)) % list.length;
  for (let k = 0; k < list.length; k++) {
    const idx = (start + k) % list.length;
    const text = list[idx];
    const key = `${keyPrefix}:${text}`;
    if (!avoidKeys || !avoidKeys.has(key)) return { text, key };
  }
  const text = list[start];
  return { text, key: `${keyPrefix}:${text}` };
}

export function generateSpontaneousMonologue(triggerId, fView, tView, variantSeed = 0, avoidKeys = null) {
  const meta = SPONT_TRIGGER_MAP[triggerId] || SPONT_TRIGGER_MAP.role_observation;
  const tid = meta.id;
  const aId = Math.floor((fView && fView[F.ID]) || 0);
  const ageYears = Number((fView && fView[F.AGE_YEARS]) || 24);
  const sex = ((fView && fView[F.SEX]) || 0) >= 0.5 ? 'male' : 'female';
  const v = buildVoiceProfile(ageYears, sex);
  const isChild = v.group === 'child';
  const roleTag = Math.floor((fView && fView[F.ROLE_TAG]) || 0);
  const roleMeta = getRoleMeta(roleTag);
  const roleLabel = isChild ? simplifyRoleForChild(roleTag, roleMeta.label) : roleMeta.label;
  const gut = Number((fView && fView[F.GUT_TONE]) || 0);
  const energy = Number((fView && fView[F.ENERGY]) || 0.7);
  const satiety = Number((fView && fView[F.SATIETY]) || 0.65);
  const health = Math.floor((fView && fView[F.HEALTH_STATE]) || 0);
  const season = Math.floor((tView && tView[T.SEASON]) || 1);
  const weather = Math.floor((tView && tView[T.WEATHER_KIND]) || 0);
  const lastMeal = Math.floor((fView && fView[F.LAST_MEAL_KIND]) || 0);
  const genHops = Math.floor((fView && fView[F.GEN_HOPS]) || 0);
  const nearForest = Math.floor((fView && fView[F.NEAR_FOREST]) || 0);
  const nearWater = Math.floor((fView && fView[F.NEAR_WATER]) || 0);
  const bondKind = Math.floor((fView && fView[F.BOND_KIND]) || 0);
  const bondPartnerId = Math.floor((fView && fView[F.BOND_PARTNER_ID]) || 0);
  const builds = Math.floor((fView && fView[F.BUILDS]) || 0);
  const pop = Math.floor((tView && tView[T.POP]) || 0);
  const mood = (gut < -0.22 || energy < 0.38 || satiety < 0.30 || health === 2)
    ? 'down'
    : (gut > 0.22 && energy > 0.68 && health === 0)
    ? 'up'
    : 'mid';

  const mealW = spontMealWord(lastMeal, isChild);
  const seasonW = spontSeasonWord(season, isChild);
  let pool;

  switch (tid) {
    case 'fever_onset':
      pool = isChild
        ? ['うう、からだがすごくあつい', 'さむくてガタガタするよ', 'ねつがでたみたい、つらいな']
        : ['……悪寒が走る、熱が出たな', '息が重い、少し横になるか', '額が熱い……無理は禁物だ'];
      break;
    case 'recovered_fever':
      pool = isChild
        ? ['ねつが下がってラクになった', 'ふぅ、やっと歩けるよ', 'ごはんたべたら元気でたよ']
        : ['ようやく熱が引いて軽くなった', '病み上がりだが風が気持ちいい', '助かった、また動き出せる'];
      break;
    case 'saw_sick':
      pool = isChild
        ? ['あの人、ねつあるのかな', 'さむそうだね、おゆいるかな', 'はやくげんきになるといいな']
        : ['顔色の悪い人が増えたな', '冷えないよう気を配らないと', '温かい湯を運んでやりたい'];
      break;
    case 'hungry_now':
      pool = isChild
        ? ['おなかがぐうって鳴っちゃった', 'はやくごはん食べたいなあ', 'ぺこぺこでちから出ないよ']
        : ['……腹が減って力が出ないな', 'どこかに食い物はないか', '石倉に少し残っているといいが'];
      break;
    case 'ate_meal':
      pool = isChild
        ? [`${mealW}、おいしかったよ`, 'おなかいっぱいでうれしいな', 'また元気に走れるよ']
        : [`${mealW}で少し生き返ったな`, '温かい一口はありがてえな', '腹が満ちると足取りが軽い'];
      break;
    case 'tired_stamina':
      pool = isChild
        ? ['ふぅ、ちょっとあしがつかれた', 'ひとやすみしてから行こう', 'ねむくなってきちゃったよ']
        : ['……少しばかり歩き過ぎたな', '肩が重い、一息入れよう', '今日はこの辺で休むか'];
      break;
    case 'somatic_lift':
      pool = isChild
        ? ['きょうはなんだかたのしいな', '風がとってもきもちいいね', 'からだかるくてかけっこしたい']
        : ['今日はやけに気分が澄むな', '足取りが軽い、いい一日だ', '風が頬にすっと馴染むな'];
      break;
    case 'built_stone':
      pool = isChild
        ? ['よし、石がひとつできたよ', 'じょうぶに積めたかな', `もう${Math.max(1, builds)}こめだよ`]
        : [`よし、もう一区切り積めた`, 'まずまず噛み合った石だな', '雨にも耐えてくれるといいが'];
      break;
    case 'masterwork_craft':
      pool = isChild
        ? ['わあ、すっごくきれいにできた', 'ぴたってはまってうれしいな', 'だれかにみせたいなあ']
        : ['……これなら長く持つはずだ', '手の感覚が冴えているな', 'この組み方、伝わるといいが'];
      break;
    case 'failed_repair':
      pool = isChild
        ? ['うーん、うまくはまらないよ', 'もとにもどらない、むずかしい', 'そっとさわっておこうかな']
        : ['……難しいな、仕組みが読めん', '無理にいじると傷めそうだな', '昔の職人はどう組んだんだ'];
      break;
    case 'hearth_rest':
      pool = isChild
        ? ['たきび、ぽかぽかしてすき', 'あったかいからほっとするよ', 'ひがゆれててきれいだなあ']
        : ['火のそばだと肩の力が抜ける', '薪の音が妙に落ち着くな', '今夜は少しだけゆっくり休むか'];
      break;
    case 'scar_hesitate':
      pool = isChild
        ? ['……ここ、こげたにおいがする', 'なんかこわくて止まっちゃった', 'はやくとおりすぎちゃおう']
        : ['……まだ古い傷跡が残ってる', 'この焦げ臭さ、足が止まるな', '長居はせず抜けておこう'];
      break;
    case 'bridge_crossing':
      pool = isChild
        ? ['橋のうえ、風がビュービューだ', 'したをみると川がキラキラ', 'ゆっくりわたろうっと']
        : ['橋の上は川風が涼しいな', '水音と石の響きがいい具合だ', '欄干がしっかりしてて助かる'];
      break;
    case 'bank_shift':
      pool = isChild
        ? ['むこうぎしについたよ！', 'おうちのやね、色がちがうね', 'とおくまで来たなあ']
        : ['向こう岸まで渡り切ったな', 'こっちは石の色がまた違う', '両岸がつながると広いな'];
      break;
    case 'journey_start':
      pool = isChild
        ? ['よし、しゅっぱつするよ！', 'とおくのおみち、いってみよ', 'きをつけてあるこうっと']
        : ['よし、少し足を伸ばしてみるか', '向こうの様子を見てこよう', '日が傾く前には戻るさ'];
      break;
    case 'journey_arrive':
      pool = isChild
        ? ['やった、ついたよ！', 'ちょっとだけつかれちゃった', 'ここまでの道、ながかったね']
        : ['ふう、ようやく着いたな', '歩いたかいのある眺めだ', 'ひと息入れてから用を済ますか'];
      break;
    case 'entered_courtyard':
      pool = isChild
        ? ['かべの中のにわ、しずかだね', 'ここでちょっとあそぼうかな', '風がおやすみしてるみたい']
        : ['壁の内側は風が穏やかだな', 'ほっと息をつける中庭だ', 'みんなの顔が緩む場所だな'];
      break;
    case 'under_spire':
      pool = isChild
        ? ['わあ、とっても高い石のとう', 'くびがいたくなるほど高いね', 'かげがすごくおおきいなあ']
        : ['見上げるとずいぶん高いな', 'よくここまで積み上げたものだ', '塔の影が冷たく伸びている'];
      break;
    case 'river_or_forest':
      pool = nearForest > nearWater
        ? (isChild
          ? ['もりのにおい、すーっとしてすき', 'はっぱがカサカサいってるね', 'ことり、どこにいるかな']
          : ['木立の匂いで気が安らぐな', '葉の陰は涼しくて歩きやすい', '森の奥まで静まり返ってる'])
        : (isChild
          ? ['川の水、つめたくてきれい', 'おさかな、いるかなあ', 'ちゃぷちゃぷ音がきもちいい']
          : ['川面が光を弾いて綺麗だな', '水音を聞くと落ち着くよ', '今日は川の流れが穏やかだ']);
      break;
    case 'dawn_morning':
      pool = isChild
        ? ['おはよう！あさのそらだ', 'ねむいけどお外きもちいい', 'きょうもいっぱいあそぼ']
        : ['朝霧が少しずつ晴れてきたな', '冷たい空気で目が覚めるよ', '今日も無理せず始めるか'];
      break;
    case 'dusk_evening':
      pool = isChild
        ? ['もうすぐおうちにかえる時間', 'おそらがオレンジいろだよ', 'おなかすいてきちゃったな']
        : ['影がずいぶん長くなったな', '夕風が冷えてきた、戻ろうか', 'そろそろ炉端に火が入る頃だ'];
      break;
    case 'deep_night':
      pool = isChild
        ? ['おほしさま、いっぱいあるね', 'しずかでちょっとねむたいな', 'みんなもうねてるのかな']
        : ['すっかり更けて静かだな', '星明かりが石によく映るな', '明日に備えて休んでおこう'];
      break;
    case 'rain_storm_shelter':
      pool = weather === 3
        ? (isChild
          ? ['うわあ、かぜがつよくてこわい', 'あめがすごい、おうちに入ろ', 'かみなり来ないでね']
          : ['すごい風雨だ、軒下へ寄ろう', '石が滑る、足元を見ないとな', '橋のあたり大丈夫だといいが'])
        : (isChild
          ? ['あめだあ、ぬれちゃうから入ろ', 'ぽつぽつ、やねのおとたのしい', 'やむまでここでまってよう']
          : ['雨足が強くなってきたな', '濡れないうちに軒下へ入るか', 'この雨、畑には恵みだな']);
      break;
    case 'weather_cleared':
      pool = isChild
        ? ['あめ、あがったよ！', 'おそらが明るくなったね', 'あめあがりのにおいがすき']
        : ['ようやく雨も上がったな', '濡れた石が光を返してる', '空気が澄んで気持ちがいい'];
      break;
    case 'snow_or_fog':
      pool = weather === 4
        ? (isChild
          ? ['ゆきだ！あしあとがのこるよ', 'てさきがつめたいなあ', 'まっしろでべつのまちみたい']
          : ['雪で足音が吸い込まれるな', '息が白い、冷え込む一日だ', '滑らぬよう気をつけて歩こう'])
        : (isChild
          ? ['きりがもくもくでみえないよ', 'しろくてふしぎな世界だね', 'はぐれないようにあるこう']
          : ['白い霧で遠くが見えないな', '湿った空気が肌にまとわる', '足元の段差に気をつけないと']);
      break;
    case 'season_turn':
      pool = isChild
        ? [`もう${seasonW}になったね`, 'かぜのにおいがかわったよ', 'おそらもべつのかんじだね']
        : [`${seasonW}の気配が濃くなった`, '風の匂いが季節を知らせるな', '暮らしの支度も切り替えるか'];
      break;
    case 'catastrophe_flee':
      pool = isChild
        ? ['こわい！はやくにげないと！', 'おうちがゆれてるよ！', 'だれか、こっちだよ！']
        : ['……まずい、離れないとな！', '足元が軋む、急いで逃げろ', '風上へ出るぞ、立ち止まるな'];
      break;
    case 'bridge_collapse_shock':
      pool = isChild
        ? ['えっ、橋がおちちゃったの？', 'すごいおと、びっくりしたよ', '川、わたれないのかな……']
        : ['……まさか、橋が落ちたのか', '轟音が胸の奥に残ってる', '向こう岸への道が絶たれたな'];
      break;
    case 'heard_rumor':
      pool = isChild
        ? ['なんだかふしぎなお話聞いたよ', 'みんなひそひそ話してるね', 'ほんとなのかなあ、きになる']
        : ['妙な噂があちこちで回るな', '人の口を巡ると話が変わるよ', '気にしすぎても仕方ないがな'];
      break;
    case 'bond_warmth':
      pool = bondPartnerId > 0
        ? (isChild
          ? [`#${bondPartnerId}、げんきかなあ`, 'またいっしょにあそびたいな', 'なかよしがいるとあんしん']
          : [bondKind === 1 ? `#${bondPartnerId}の顔を見ると安心する` : `#${bondPartnerId}とまた話したいな`, '知っている顔があるっていい', '無理していないといいんだがな'])
        : (isChild
          ? ['だれかとお話したいなあ', 'なかよしの声きくとほっとする']
          : ['知っている顔を見ると和むな', '声を掛け合えるだけで救われる']);
      break;
    case 'gathering_warmth':
      pool = isChild
        ? ['ここはみんなやさしくてほっと', 'ひとりじゃないってうれしいな', 'あったかいきもちになるよ']
        : ['自然と人の集まる空気がある', '慌てない者のそばは安心する', 'こうして分け合えて助かるな'];
      break;
    case 'enclosure_friction':
      pool = isChild
        ? ['ここはちょっと入りにくいね', 'みんなちょっとこわいかおだよ', 'はやくあったかい春こないかな']
        : ['……少し空気が硬くなってきた', '足りない年は線引きがきつい', '早く穏やかな時季に戻るといいが'];
      break;
    case 'city_shift_pop':
      pool = isChild
        ? ['まちに人がふえたみたい！', 'にぎやかでたのしいね', 'すれちがう顔がかわったよ']
        : [`最近は${pop}人ほど暮らしてるか`, '見かける顔ぶれが入れ替わった', '人の波にも季節があるものだ'];
      break;
    case 'city_shift_skyline':
      pool = isChild
        ? ['あたらしいおうちができてる！', 'まちがどんどんかわるねえ', 'まえとちがうかたちになった']
        : ['気づけば軒並みが変わったな', '古い石も新しい壁に馴染む', '街も生き物みたいに伸び縮みだ'];
      break;
    case 'lineage_memory':
      pool = genHops > 0
        ? (isChild
          ? ['まえの人のこと、ときどき思う', 'つづいてるってふしぎだね', 'おじいちゃんたちも歩いた道']
          : ['先代の背をふと思い出すな', '同じ路地を幾代も歩いたか', '残った石に記憶が宿ってる'])
        : (isChild
          ? ['大きくなったら何しようかな', 'このみち、ずっとあるといいな']
          : ['いつまでこの石は残るだろう', '自分の仕事も誰かが継ぐのか']);
      break;
    case 'role_observation':
    default:
      pool = spontRoleLines(roleTag, isChild);
      break;
  }

  if (mood === 'down' && tid !== 'fever_onset' && tid !== 'hungry_now' && tid !== 'catastrophe_flee' && tid !== 'tired_stamina') {
    pool = pool.concat(isChild ? ['ちょっと元気でないなあ……'] : ['少し気が重いが、まあいい']);
  }
  const picked = spontPickVariant(pool, variantSeed + aId * 5, avoidKeys, `solo:${tid}`);
  const line = spontInflectLine(picked.text, v, mood);
  const topicLabel = meta.label;
  return {
    mode: 'solo',
    triggerId: tid,
    topic: 0,
    topicLabel,
    lineKey: picked.key,
    focusSide: 'A',
    aId,
    aRole: roleTag,
    aLabel: `💭 #${aId} ${roleLabel}`,
    aLine: line,
    bId: 0,
    bRole: 0,
    bLabel: '',
    bLine: '',
    urgent: Boolean(meta.urgent),
    neighborId: 0,
    neighborRoleLabel: '',
    chatSummary: `さっき「${line}」と独り言をつぶやいた（${topicLabel}）`
  };
}

const DIRECT_RELATION_LABELS = Object.freeze(['隣人', '家族', '相棒', '知人']);

export function generateDirectNeighborExchange(ohView, fView, tView, variantSeed = 0, avoidKeys = null) {
  const focusId = Math.floor((fView && fView[F.ID]) || (ohView && ohView[OH.A_ID]) || 0);
  const rawAId = Math.floor((ohView && ohView[OH.A_ID]) || 0);
  const rawBId = Math.floor((ohView && ohView[OH.B_ID]) || 0);
  const swapped = rawBId === focusId && rawAId !== focusId;

  const fId = swapped ? rawBId : rawAId;
  const nId = swapped ? rawAId : rawBId;
  const fAge = swapped ? ohView[OH.B_AGE] : ohView[OH.A_AGE];
  const nAge = swapped ? ohView[OH.A_AGE] : ohView[OH.B_AGE];
  const fSex = (swapped ? ohView[OH.B_SEX] : ohView[OH.A_SEX]) >= 0.5 ? 'male' : 'female';
  const nSex = (swapped ? ohView[OH.A_SEX] : ohView[OH.B_SEX]) >= 0.5 ? 'male' : 'female';
  const fRole = Math.floor((swapped ? ohView[OH.B_ROLE] : ohView[OH.A_ROLE]) || 0);
  const nRole = Math.floor((swapped ? ohView[OH.A_ROLE] : ohView[OH.B_ROLE]) || 0);
  const fHealth = Math.floor((swapped ? ohView[OH.B_HEALTH] : ohView[OH.A_HEALTH]) || 0);
  const nHealth = Math.floor((swapped ? ohView[OH.A_HEALTH] : ohView[OH.B_HEALTH]) || 0);
  const fSat = Number((swapped ? ohView[OH.B_SATIETY] : ohView[OH.A_SATIETY]) || 0.65);
  const nSat = Number((swapped ? ohView[OH.A_SATIETY] : ohView[OH.B_SATIETY]) || 0.65);

  const topic = Math.max(1, Math.min(12, Math.floor((ohView && ohView[OH.TOPIC]) || 9)));
  const urgent = Boolean(ohView && ohView[OH.URGENT] > 0.5);
  const bondKind = Math.max(0, Math.min(3, Math.floor((ohView && ohView[OH.BOND_KIND]) || 0)));
  const weather = Math.floor((ohView && ohView[OH.WEATHER]) || (tView && tView[T.WEATHER_KIND]) || 0);
  const relationLabel = DIRECT_RELATION_LABELS[bondKind] || '隣人';

  const vf = buildVoiceProfile(fAge, fSex);
  const vn = buildVoiceProfile(nAge, nSex);
  const fMeta = getRoleMeta(fRole);
  const nMeta = getRoleMeta(nRole);
  const fRoleTxt = vf.group === 'child' ? simplifyRoleForChild(fRole, fMeta.label) : fMeta.label;
  const nRoleTxt = vn.group === 'child' ? simplifyRoleForChild(nRole, nMeta.label) : nMeta.label;

  const basePools = {
    1: [
      ['あの古い細工、よく保ってるな', '誰が組んだか気になるよな'],
      ['この辺りの石、目が詰まってる', '下手に触らない方が良さそうだ']
    ],
    2: [
      ['顔色どうだ、熱は大丈夫か？', '少し休めば落ち着くはずだ'],
      ['冷えないうちに湯を飲めよ', 'ありがとう、助かったよ']
    ],
    3: weather === 4
      ? [
          ['雪が冷えるな、風は平気か？', '手先が冷たい、炉端に寄るよ'],
          ['道が滑るから気をつけろよ', 'そっちも無理するなよ']
        ]
      : weather === 3
      ? [
          ['風雨が強い、軒下へ寄れ', '助かる、少し雨宿りしよう'],
          ['川の水音が高くなったな', '橋のあたり気をつけないと']
        ]
      : [
          ['雨が強くなりそうだな', '濡れる前に軒下へ戻るか'],
          ['霧が濃くなってきたな', '足元に気をつけて歩こう']
        ],
    4: [
      ['こっちの橋、今日は揺れないな', '欄干も大丈夫、渡れそうだ'],
      ['向こう岸まで行ってきたのか', '風が涼しくて歩きやすかった']
    ],
    5: [
      ['今日の飯はもう済ませたか？', fSat < 0.35 || nSat < 0.35 ? 'いや、まだで腹が減ってる' : 'ああ、おかげで動けるよ'],
      ['石倉の様子、変わりはないか', '湿気は大丈夫、まだ保ちそうだ']
    ],
    6: bondKind === 1
      ? [
          ['元気か、ちゃんと食べてるか', '平気さ、そっちこそ無理するな'],
          ['今日はどこの辺りを歩くんだ', '暗くなる前には戻るよ']
        ]
      : [
          ['また顔を合わせたな、調子は？', 'ぼちぼちだ、そっちも元気か'],
          ['いつも助かってるぞ、ありがと', 'お互いさまだ、また声かけて']
        ],
    7: [
      ['妙な噂、そっちにも届いたか', '聞いたぞ、話に尾ひれがつくな'],
      ['さっき東の方で騒いでたな', 'まあ落ち着いて見ておこう']
    ],
    8: [
      ['焚き火のそば、やっぱり温いな', 'ゆっくり温まってから休もう'],
      ['今夜は星がよく見えるな', '明日は乾いたいい日になりそう']
    ],
    9: [
      ['これから仕事に向かうのか？', `ああ、${nMeta.work}よ`],
      ['今日もいい風が抜けてるな', '歩きやすい日で助かるよ']
    ],
    10: [
      ['あっちの軒先、落ち着くな', '困った時は自然と人が寄るよ'],
      ['今日もみんなで分け合えたな', 'こうやって乗り切りたいね']
    ],
    11: [
      ['倉の周り、少し堅苦しいな', '足りない年だ、仕方ないさ'],
      ['別の路地から回っていこう', 'そうだな、今は揉めたくない']
    ],
    12: [
      ['おっ、今日は遠くまで行くのか', 'ちょっと対岸まで足を伸ばすよ'],
      ['ずいぶん歩いてきたみたいだな', '風がいいんでつい遠くまで']
    ]
  };

  const pool = (basePools[topic] || basePools[9]).slice();
  if (fHealth === 2) pool.unshift(['……少し悪寒がするんだ', '無理せず軒下で休んでおけ']);
  if (nHealth === 2) pool.unshift(['顔が赤いぞ、大丈夫か？', '……少し熱っぽいんだ、助かる']);
  if (vf.group === 'child' && vn.group !== 'child') {
    pool.unshift(['ねえ、それどうやるの？', 'ゆっくり見て覚えるといいよ']);
  } else if (vf.group === 'elder' && vn.group === 'youth') {
    pool.unshift(['おぬしも精が出るのう', 'まだまだ負けないよ！']);
  } else if (bondKind >= 2) {
    pool.unshift(['相棒、今日も調子はどうだ', 'まずまずだな、そっちは？']);
  }

  const startIdx = Math.abs(Math.floor(variantSeed + fId * 3 + nId * 5)) % pool.length;
  let chosen = pool[startIdx];
  if (avoidKeys && pool.length > 1) {
    for (let k = 0; k < pool.length; k++) {
      const cand = pool[(startIdx + k) % pool.length];
      const key = `direct:${topic}:${cand[0]}`;
      if (!avoidKeys.has(key)) {
        chosen = cand;
        break;
      }
    }
  }
  const lineKey = `direct:${topic}:${chosen[0]}`;
  const neighborOpens = (Math.abs(Math.floor(variantSeed)) % 3) === 1;
  const fLine = spontInflectLine(neighborOpens ? chosen[1] : chosen[0], vf, fHealth === 2 ? 'down' : 'mid');
  const nLine = spontInflectLine(neighborOpens ? chosen[0] : chosen[1], vn, nHealth === 2 ? 'down' : 'mid');
  const focusSide = neighborOpens ? 'B' : 'A';
  const topicLabel = TOPIC_LABELS[topic] || '隣人との会話';
  const fTag = `#${fId} ${fRoleTxt}`;
  const nTag = `#${nId} ${nRoleTxt}`;

  return {
    mode: 'direct',
    topic,
    topicLabel,
    relationLabel,
    lineKey,
    focusSide,
    aId: neighborOpens ? nId : fId,
    bId: neighborOpens ? fId : nId,
    aRole: neighborOpens ? nRole : fRole,
    bRole: neighborOpens ? fRole : nRole,
    aLabel: neighborOpens ? nTag : fTag,
    bLabel: neighborOpens ? fTag : nTag,
    aLine: neighborOpens ? nLine : fLine,
    bLine: neighborOpens ? fLine : nLine,
    urgent,
    neighborId: nId,
    neighborRoleLabel: nRoleTxt,
    chatSummary: `さっき${relationLabel}の#${nId}（${nRoleTxt}）と「${fLine}／${nLine}」と話した`
  };
}

export class OverhearScheduler {
  constructor() {
    this.A_DURATION_MS = 6800;
    this.SOLO_DURATION_MS = 5600;
    this.DIRECT_DURATION_MS = 7200;
    this.B_DELAY_MS = 1500;
    this.CALM_MIN_MS = 18000;
    this.CALM_MAX_MS = 28000;
    this.EVENT_MIN_MS = 12000;
    this.EVENT_MAX_MS = 18000;
    this.URGENT_MIN_MS = 8000;
    this.URGENT_MAX_MS = 12000;
    this.SPEAKER_COOLDOWN_MS = 75000;
    this.MAX_RECENT_KEYS = 16;

    this.active = null;
    this.nextEligibleAtMs = 0;
    this.lastEmitEndMs = 0;
    this.recentSpeakers = new Map();
    this.recentKeys = [];
    this.lastTopic = 0;
    this.lastTriggerId = '';
    this.lastMode = '';
    this.variantSeq = 0;
    this.prevSnap = null;
    this.pendingTriggers = [];
  }

  _randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  reset(nowMs) {
    this.active = null;
    this.recentSpeakers.clear();
    this.recentKeys = [];
    this.lastTopic = 0;
    this.lastTriggerId = '';
    this.lastMode = '';
    this.prevSnap = null;
    this.pendingTriggers = [];
    this.lastEmitEndMs = nowMs;
    // Brief calm lead-in after focusing so the user perceives life naturally
    this.nextEligibleAtMs = nowMs + this._randRange(3500, 6200);
  }

  _pruneSpeakers(nowMs) {
    for (const [id, exp] of this.recentSpeakers.entries()) {
      if (exp <= nowMs) this.recentSpeakers.delete(id);
    }
  }

  _readPos(wasm, worldPtr, agentId, fallback) {
    if (!wasm || !wasm.world_agent_pos_by_id || !agentId) return fallback;
    const ptr = wasm.world_agent_pos_by_id(worldPtr, agentId);
    if (!ptr) return fallback;
    const v = new Float32Array(wasm.memory.buffer, ptr, 4);
    if (v[0] > 0.5) return { fx: v[1], fy: v[2], wy: v[3] };
    return fallback;
  }

  _enqueueTrigger(nowMs, id, urgent = false) {
    if (!SPONT_TRIGGER_MAP[id]) return;
    if (this.pendingTriggers.some(item => item.id === id && nowMs - item.atMs < 15000)) return;
    this.pendingTriggers.push({ id, urgent: Boolean(urgent || SPONT_TRIGGER_MAP[id].urgent), atMs: nowMs });
    if (this.pendingTriggers.length > 12) this.pendingTriggers.shift();
  }

  _observeFocusDeltas(nowMs, fView, tView) {
    if (!fView || fView[F.ACTIVE] < 0.5) return;
    const snap = {
      id: Math.floor(fView[F.ID] || 0),
      evMask: Math.floor(fView[F.RECENT_EVENTS] || 0),
      fx: Number(fView[F.FX] || 0),
      fy: Number(fView[F.FY] || 0),
      gut: Number(fView[F.GUT_TONE] || 0),
      energy: Number(fView[F.ENERGY] || 0.7),
      satiety: Number(fView[F.SATIETY] || 0.65),
      health: Math.floor(fView[F.HEALTH_STATE] || 0),
      goalKind: Math.floor(fView[F.GOAL_KIND] || 0),
      hereTopo: Math.floor(fView[F.HERE_TOPO] || 0),
      nearBridge: Math.floor(fView[F.NEAR_BRIDGE] || 0),
      nearForest: Math.floor(fView[F.NEAR_FOREST] || 0),
      nearWater: Math.floor(fView[F.NEAR_WATER] || 0),
      nearMega: Math.floor(fView[F.NEAR_MEGA] || 0),
      timeBucket: spontTimeBucket(fView[F.DAY_SECONDS] || 0),
      season: Math.floor((tView && tView[T.SEASON]) || 1),
      weather: Math.floor((tView && tView[T.WEATHER_KIND]) || 0),
      inCat: Boolean(tView && tView[T.CAT_ACTIVE] > 0.5),
      pop: Math.floor((tView && tView[T.POP]) || 0),
      structs: Math.floor((tView && tView[T.STRUCTS]) || 0),
      genHops: Math.floor(fView[F.GEN_HOPS] || 0),
      gridSide: (fView[F.FX] || 0) >= 64 ? 1 : 0
    };

    const prev = this.prevSnap;
    this.prevSnap = snap;
    this.pendingTriggers = this.pendingTriggers.filter(item => nowMs - item.atMs <= 25000);

    if (!prev || prev.id !== snap.id) {
      if (snap.inCat) this._enqueueTrigger(nowMs, 'catastrophe_flee', true);
      else if (snap.health === 2) this._enqueueTrigger(nowMs, 'fever_onset', true);
      else if (snap.satiety < 0.30) this._enqueueTrigger(nowMs, 'hungry_now', false);
      else if (snap.weather === 2 || snap.weather === 3) this._enqueueTrigger(nowMs, 'rain_storm_shelter', false);
      else if (snap.weather === 4 || snap.weather === 1) this._enqueueTrigger(nowMs, 'snow_or_fog', false);
      else if (snap.genHops > 0) this._enqueueTrigger(nowMs, 'lineage_memory', false);
      else this._enqueueTrigger(nowMs, 'role_observation', false);
      return;
    }

    const rising = snap.evMask & (~prev.evMask);
    if (rising & EV.COLLAPSE_ESCAPE) this._enqueueTrigger(nowMs, 'catastrophe_flee', true);
    if (rising & EV.BRIDGE_COLLAPSE) this._enqueueTrigger(nowMs, 'bridge_collapse_shock', true);
    if (rising & EV.FEVER_ONSET) this._enqueueTrigger(nowMs, 'fever_onset', true);
    if (rising & EV.RECOVERED_FEVER) this._enqueueTrigger(nowMs, 'recovered_fever', false);
    if (rising & EV.SAW_SICK) this._enqueueTrigger(nowMs, 'saw_sick', false);
    if (rising & EV.FELT_HUNGRY) this._enqueueTrigger(nowMs, 'hungry_now', false);
    if (rising & EV.ATE_MEAL) this._enqueueTrigger(nowMs, 'ate_meal', false);
    if (rising & EV.BUILT) this._enqueueTrigger(nowMs, 'built_stone', false);
    if (rising & EV.CRAFTED_MASTERWORK) this._enqueueTrigger(nowMs, 'masterwork_craft', false);
    if (rising & EV.FAILED_REPAIR) this._enqueueTrigger(nowMs, 'failed_repair', false);
    if (rising & EV.HEARTH_REST) this._enqueueTrigger(nowMs, 'hearth_rest', false);
    if (rising & EV.SCAR_HESITATE) this._enqueueTrigger(nowMs, 'scar_hesitate', false);
    if (rising & EV.CROSSED_BRIDGE) this._enqueueTrigger(nowMs, 'bridge_crossing', false);
    if (rising & EV.ENTERED_COURTYARD) this._enqueueTrigger(nowMs, 'entered_courtyard', false);
    if (rising & EV.UNDER_MEGA) this._enqueueTrigger(nowMs, 'under_spire', false);
    if (rising & EV.RAIN_SHELTER) this._enqueueTrigger(nowMs, 'rain_storm_shelter', false);
    if (rising & EV.HEARD_RUMOR) this._enqueueTrigger(nowMs, 'heard_rumor', false);
    if (rising & EV.MET_BOND) this._enqueueTrigger(nowMs, 'bond_warmth', false);
    if (rising & EV.GUIDED_GATHERING) this._enqueueTrigger(nowMs, 'gathering_warmth', false);
    if (rising & EV.ENCLOSURE_FRICTION) this._enqueueTrigger(nowMs, 'enclosure_friction', false);

    if (snap.inCat && !prev.inCat) this._enqueueTrigger(nowMs, 'catastrophe_flee', true);
    if (snap.energy < 0.36 && prev.energy >= 0.36) this._enqueueTrigger(nowMs, 'tired_stamina', false);
    if (snap.gut > 0.30 && prev.gut <= 0.30) this._enqueueTrigger(nowMs, 'somatic_lift', false);
    if (snap.gridSide !== prev.gridSide) this._enqueueTrigger(nowMs, 'bank_shift', false);
    if (snap.goalKind !== 0 && snap.goalKind !== 4 && prev.goalKind === 0) this._enqueueTrigger(nowMs, 'journey_start', false);
    if (snap.goalKind === 0 && prev.goalKind !== 0 && prev.goalKind !== 4) this._enqueueTrigger(nowMs, 'journey_arrive', false);
    if (snap.hereTopo === 1 && prev.hereTopo !== 1) this._enqueueTrigger(nowMs, 'entered_courtyard', false);
    if (snap.nearMega > 0 && prev.nearMega === 0) this._enqueueTrigger(nowMs, 'under_spire', false);
    if ((snap.nearForest >= 2 && prev.nearForest < 2) || (snap.nearWater >= 2 && prev.nearWater < 2)) {
      this._enqueueTrigger(nowMs, 'river_or_forest', false);
    }
    if (snap.timeBucket !== prev.timeBucket) {
      if (snap.timeBucket === 0) this._enqueueTrigger(nowMs, 'dawn_morning', false);
      else if (snap.timeBucket === 2) this._enqueueTrigger(nowMs, 'dusk_evening', false);
      else if (snap.timeBucket === 3) this._enqueueTrigger(nowMs, 'deep_night', false);
    }
    if (snap.weather !== prev.weather) {
      if (snap.weather === 0 && (prev.weather === 2 || prev.weather === 3 || prev.weather === 4)) {
        this._enqueueTrigger(nowMs, 'weather_cleared', false);
      } else if (snap.weather === 2 || snap.weather === 3) {
        this._enqueueTrigger(nowMs, 'rain_storm_shelter', false);
      } else if (snap.weather === 1 || snap.weather === 4) {
        this._enqueueTrigger(nowMs, 'snow_or_fog', false);
      }
    }
    if (snap.season !== prev.season) this._enqueueTrigger(nowMs, 'season_turn', false);
    if (prev.pop > 0 && Math.abs(snap.pop - prev.pop) >= 24) this._enqueueTrigger(nowMs, 'city_shift_pop', false);
    if (prev.structs > 0 && Math.abs(snap.structs - prev.structs) >= 28) this._enqueueTrigger(nowMs, 'city_shift_skyline', false);
  }

  _pickAmbientTrigger(fView, tView) {
    const tb = spontTimeBucket((fView && fView[F.DAY_SECONDS]) || 0);
    const cands = ['role_observation'];
    if ((fView && fView[F.GUT_TONE] || 0) > 0.22) cands.push('somatic_lift');
    if ((fView && fView[F.GEN_HOPS] || 0) > 0) cands.push('lineage_memory');
    if ((fView && fView[F.NEAR_FOREST] || 0) >= 1 || (fView && fView[F.NEAR_WATER] || 0) >= 1) cands.push('river_or_forest');
    if ((fView && fView[F.NEAR_BRIDGE] || 0) >= 1) cands.push('bridge_crossing');
    if ((fView && fView[F.BOND_PARTNER_ID] || 0) > 0) cands.push('bond_warmth');
    if (tb === 0) cands.push('dawn_morning');
    else if (tb === 2) cands.push('dusk_evening');
    else if (tb === 3) cands.push('deep_night');
    if ((tView && tView[T.POP] || 0) > 0) cands.push('city_shift_pop');
    if ((tView && tView[T.STRUCTS] || 0) > 0) cands.push('city_shift_skyline');
    const filtered = cands.filter(id => id !== this.lastTriggerId);
    const pickFrom = filtered.length ? filtered : cands;
    return pickFrom[this.variantSeq % pickFrom.length];
  }

  _rememberKey(lineKey) {
    if (!lineKey) return;
    this.recentKeys.push(lineKey);
    if (this.recentKeys.length > this.MAX_RECENT_KEYS) this.recentKeys.shift();
  }

  updateUnified(nowMs, opts = {}) {
    const {
      ohView = null,
      fView = null,
      tView = null,
      autoSpeechEnabled = true,
      overhearEnabled = true,
      allowTrigger = false,
      suppressUntilMs = 0,
      wasm = null,
      worldPtr = 0,
      onEmit = null
    } = opts;

    if ((!autoSpeechEnabled && !overhearEnabled) || !allowTrigger) {
      this.active = null;
      return null;
    }

    if (fView && fView[F.ACTIVE] > 0.5) {
      this._observeFocusDeltas(nowMs, fView, tView);
    }

    if (this.active) {
      const elapsedMs = nowMs - this.active.startMs;
      const dur = this.active.mode === 'solo'
        ? this.SOLO_DURATION_MS
        : this.active.mode === 'direct'
        ? this.DIRECT_DURATION_MS
        : this.A_DURATION_MS;
      if (elapsedMs < dur) {
        this.active.aPos = this._readPos(wasm, worldPtr, this.active.aId, this.active.aPos);
        if (this.active.mode !== 'solo') {
          this.active.bPos = this._readPos(wasm, worldPtr, this.active.bId, this.active.bPos);
        }
        const fadeOut = elapsedMs > dur - 900 ? Math.max(0, (dur - elapsedMs) / 900) : 1;
        const alphaA = Math.min(1, elapsedMs / 320) * fadeOut;
        const showB = this.active.mode !== 'solo' && elapsedMs >= this.B_DELAY_MS;
        const alphaB = showB ? Math.min(1, (elapsedMs - this.B_DELAY_MS) / 320) * fadeOut : 0;
        return { ...this.active, elapsedMs, alphaA, alphaB, showB };
      }
      const hadUrgent = Boolean(this.active.urgent);
      const hasFresh = this.pendingTriggers.length > 0;
      const minCd = hadUrgent ? this.URGENT_MIN_MS : hasFresh ? this.EVENT_MIN_MS : this.CALM_MIN_MS;
      const maxCd = hadUrgent ? this.URGENT_MAX_MS : hasFresh ? this.EVENT_MAX_MS : this.CALM_MAX_MS;
      this.lastEmitEndMs = nowMs;
      this.nextEligibleAtMs = nowMs + this._randRange(minCd, maxCd);
      this.active = null;
      return null;
    }

    if (nowMs < suppressUntilMs) return null;

    const urgentIdx = autoSpeechEnabled ? this.pendingTriggers.findIndex(item => item.urgent) : -1;
    const canBreakCooldown = urgentIdx >= 0 && (nowMs - this.lastEmitEndMs >= this.URGENT_MIN_MS);
    if (nowMs < this.nextEligibleAtMs && !canBreakCooldown) {
      return null;
    }

    this._pruneSpeakers(nowMs);
    const focusId = fView && fView[F.ACTIVE] > 0.5 ? Math.floor(fView[F.ID] || 0) : 0;
    const ohValid = Boolean(ohView && ohView[OH.VALID] > 0.5);
    const ohA = ohValid ? Math.floor(ohView[OH.A_ID] || 0) : 0;
    const ohB = ohValid ? Math.floor(ohView[OH.B_ID] || 0) : 0;
    const isFocusPair = ohValid && focusId > 0 && ohA !== ohB && (ohA === focusId || ohB === focusId);
    const neighborId = isFocusPair ? (ohA === focusId ? ohB : ohA) : 0;
    const neighborCooling = neighborId > 0 && this.recentSpeakers.has(neighborId);

    let chosenMode = '';
    if (autoSpeechEnabled && focusId > 0) {
      if (urgentIdx >= 0) {
        chosenMode = 'solo';
      } else if (isFocusPair && !neighborCooling && (this.lastMode === 'solo' || (this.lastMode !== 'direct' && Math.random() < 0.55))) {
        chosenMode = 'direct';
      } else if (this.pendingTriggers.length > 0) {
        chosenMode = 'solo';
      } else if (overhearEnabled && ohValid && !isFocusPair && ohA !== ohB && this.lastMode === 'solo') {
        chosenMode = 'overhear';
      } else {
        chosenMode = 'solo';
      }
    } else if (overhearEnabled && ohValid && !isFocusPair && ohA !== ohB) {
      chosenMode = 'overhear';
    } else {
      return null;
    }

    const avoidSet = new Set(this.recentKeys);
    this.variantSeq += 1;

    if (chosenMode === 'solo') {
      let tid = '';
      if (urgentIdx >= 0) {
        tid = this.pendingTriggers.splice(urgentIdx, 1)[0].id;
      } else if (this.pendingTriggers.length > 0) {
        let pickI = this.pendingTriggers.findIndex(item => item.id !== this.lastTriggerId);
        if (pickI < 0) pickI = 0;
        tid = this.pendingTriggers.splice(pickI, 1)[0].id;
      } else {
        tid = this._pickAmbientTrigger(fView, tView);
      }
      const solo = generateSpontaneousMonologue(tid, fView, tView, this.variantSeq, avoidSet);
      this._rememberKey(solo.lineKey);
      this.lastTriggerId = tid;
      this.lastMode = 'solo';
      this.active = {
        ...solo,
        startMs: nowMs,
        aPos: { fx: fView[F.FX], fy: fView[F.FY], wy: fView[F.WORLD_Y] },
        bPos: null
      };
      if (typeof onEmit === 'function') onEmit(this.active);
      return { ...this.active, elapsedMs: 0, alphaA: 0.05, alphaB: 0, showB: false };
    }

    if (chosenMode === 'direct') {
      const ex = generateDirectNeighborExchange(ohView, fView, tView, this.variantSeq, avoidSet);
      this._rememberKey(ex.lineKey);
      this.lastTopic = ex.topic;
      this.lastMode = 'direct';
      if (ex.neighborId) this.recentSpeakers.set(ex.neighborId, nowMs + this.SPEAKER_COOLDOWN_MS);
      const aPos = ex.aId === ohA
        ? { fx: ohView[OH.A_FX], fy: ohView[OH.A_FY], wy: ohView[OH.A_WY] }
        : { fx: ohView[OH.B_FX], fy: ohView[OH.B_FY], wy: ohView[OH.B_WY] };
      const bPos = ex.bId === ohB
        ? { fx: ohView[OH.B_FX], fy: ohView[OH.B_FY], wy: ohView[OH.B_WY] }
        : { fx: ohView[OH.A_FX], fy: ohView[OH.A_FY], wy: ohView[OH.A_WY] };
      this.active = { ...ex, startMs: nowMs, aPos, bPos };
      if (typeof onEmit === 'function') onEmit(this.active);
      return { ...this.active, elapsedMs: 0, alphaA: 0.05, alphaB: 0, showB: false };
    }

    // Bystander overhear fallback
    const topicNow = Math.max(1, Math.min(12, Math.floor(ohView[OH.TOPIC] || 9)));
    const isUrgent = ohView[OH.URGENT] > 0.5;
    if ((this.recentSpeakers.has(ohA) || this.recentSpeakers.has(ohB)) && !(isUrgent && nowMs - this.nextEligibleAtMs > 15000)) {
      return null;
    }
    if (topicNow === this.lastTopic && !isUrgent && (nowMs - this.nextEligibleAtMs < 10000)) {
      return null;
    }
    const ex = generateOverheardExchange(ohView, this.variantSeq, avoidSet);
    this._rememberKey(ex.lineKey);
    this.lastTopic = ex.topic;
    this.lastMode = 'overhear';
    this.recentSpeakers.set(ohA, nowMs + this.SPEAKER_COOLDOWN_MS);
    this.recentSpeakers.set(ohB, nowMs + this.SPEAKER_COOLDOWN_MS);
    this.active = {
      ...ex,
      startMs: nowMs,
      aPos: { fx: ohView[OH.A_FX], fy: ohView[OH.A_FY], wy: ohView[OH.A_WY] },
      bPos: { fx: ohView[OH.B_FX], fy: ohView[OH.B_FY], wy: ohView[OH.B_WY] }
    };
    return { ...this.active, elapsedMs: 0, alphaA: 0.05, alphaB: 0, showB: false };
  }

  update(nowMs, ohView, enabled, allowTrigger, wasm, worldPtr) {
    if (!enabled || !allowTrigger) {
      this.active = null;
      return null;
    }

    if (this.active) {
      const elapsedMs = nowMs - this.active.startMs;
      if (elapsedMs < this.A_DURATION_MS) {
        this.active.aPos = this._readPos(wasm, worldPtr, this.active.aId, this.active.aPos);
        this.active.bPos = this._readPos(wasm, worldPtr, this.active.bId, this.active.bPos);
        const fadeOut = elapsedMs > this.A_DURATION_MS - 900
          ? Math.max(0, (this.A_DURATION_MS - elapsedMs) / 900)
          : 1;
        const alphaA = Math.min(1, elapsedMs / 320) * fadeOut;
        const showB = elapsedMs >= this.B_DELAY_MS;
        const alphaB = showB ? Math.min(1, (elapsedMs - this.B_DELAY_MS) / 320) * fadeOut : 0;
        return {
          ...this.active,
          elapsedMs,
          alphaA,
          alphaB,
          showB
        };
      }
      const minCd = this.active.urgent ? this.URGENT_MIN_MS : this.CALM_MIN_MS;
      const maxCd = this.active.urgent ? this.URGENT_MAX_MS : this.CALM_MAX_MS;
      this.nextEligibleAtMs = nowMs + this._randRange(minCd, maxCd);
      this.active = null;
      return null;
    }

    if (nowMs < this.nextEligibleAtMs || !ohView || ohView[OH.VALID] < 0.5) {
      return null;
    }

    this._pruneSpeakers(nowMs);
    const aId = Math.floor(ohView[OH.A_ID] || 0);
    const bId = Math.floor(ohView[OH.B_ID] || 0);
    if (!aId || !bId || aId === bId) return null;

    const isUrgent = ohView[OH.URGENT] > 0.5;
    const topicNow = Math.max(1, Math.min(12, Math.floor(ohView[OH.TOPIC] || 9)));
    const waitedPastOverride = nowMs - this.nextEligibleAtMs > 15000;
    const cooling = this.recentSpeakers.has(aId) || this.recentSpeakers.has(bId);
    if (cooling && !(isUrgent && waitedPastOverride)) {
      return null;
    }
    if (topicNow === this.lastTopic && !isUrgent && (nowMs - this.nextEligibleAtMs < 10000)) {
      return null;
    }

    this.variantSeq += 1;
    const ex = generateOverheardExchange(ohView, this.variantSeq, new Set(this.recentKeys));
    this._rememberKey(ex.lineKey);
    this.lastTopic = ex.topic;
    this.lastMode = 'overhear';
    this.recentSpeakers.set(aId, nowMs + this.SPEAKER_COOLDOWN_MS);
    this.recentSpeakers.set(bId, nowMs + this.SPEAKER_COOLDOWN_MS);
    this.active = {
      ...ex,
      startMs: nowMs,
      aPos: { fx: ohView[OH.A_FX], fy: ohView[OH.A_FY], wy: ohView[OH.A_WY] },
      bPos: { fx: ohView[OH.B_FX], fy: ohView[OH.B_FY], wy: ohView[OH.B_WY] }
    };
    return {
      ...this.active,
      elapsedMs: 0,
      alphaA: 0.05,
      alphaB: 0,
      showB: false
    };
  }
}
