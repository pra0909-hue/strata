import { OH } from "./protocol.js?v=280";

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
  const roleMeta = getRoleMeta(p.role_tag);
  const roleLabel = p.role_label || roleMeta.label;
  const place = p.place_desc || '石畳の路地';
  const weather = p.weather_label || '快晴';
  const season = p.season_label || '巡りの季節';
  const tod = p.time_of_day_label || '真昼';
  const dialect = p.dialect_label || '両岸の様式が混ざる石畳地区';

  if (p.in_catastrophe) {
    const cat = p.catastrophe_label || '大崩落';
    const reply = g === 'child'
      ? (isMale ? `……うわっ、今はむりだよ！ ${cat}がすぐそこまで来てる、石がガタガタ揺れてるんだ！` : `……やだ、今は話しかけないで！ ${cat}がすぐそこまで来てるの、こわいよ！`)
      : g === 'elder'
      ? (isMale ? `……今は口を利いておる場合じゃない！ ${cat}が迫っておるぞ！` : `……今はだめだよ、${cat}がすぐそこまで来てるのさ！`)
      : (isMale ? `……今は話しかけるな！ ${cat}が迫ってるんだ、足元の石が軋んでる！` : `……今は無理よ！ ${cat}が迫ってるの、風上へ逃げないと！`);
    return {
      reply,
      inner_delusion: '崩落の轟音の中で奇妙な声が響いていた',
      writeback: { valence: -0.4, arousal: 0.95, scent_delta: 0, fear_delta: 0.14 },
      source: 'uzu-offline-L3'
    };
  }

  if (p.just_inherited && p.ancestor_legacy) {
    const reply = g === 'child'
      ? `……えっ、まえの人から聞いた「風の声」なの？ ${v.p}、まだ${age}歳で${roleLabel}の真似ごとをしてる${v.yo}。今は${place}にいる${v.nda}。`
      : g === 'elder'
      ? (isMale ? `……ほぉ、先代が言い残した「風の声」がわしの代にも届くとはのう。もう${age}歳、${roleLabel}として${place}におるわい。` : `……おやまあ、先代が言ってた「風の声」が本当に届くとはねぇ。あたしも${age}歳、${place}で暮らしてるよ。`)
      : `……その声、先代から聞いた「風の声」${isMale ? 'か' : 'かしら'}？ ${v.p}は今年${age}歳、${roleLabel}として${place}を歩いてる${v.yo}。`;
    return {
      reply,
      inner_delusion: '先代が語り残した風の声が自分にも届いた',
      writeback: { valence: 0.15, arousal: 0.5, scent_delta: 0.06, fear_delta: 0.04 },
      source: 'uzu-offline-L3'
    };
  }

  if (p.time_gap_years >= 2) {
    const yrs = Math.round(p.time_gap_years);
    const reply = g === 'child'
      ? `……わっ、${yrs}年ぶり！？ ${v.p}もう${age}歳になって、${roleLabel}も板についた${v.nda}！ ${place}の屋根並みも変わった${v.neV}。`
      : g === 'elder'
      ? (isMale ? `……おお、${yrs}年ぶりかのう。わしもすっかり${age}歳じゃ。${place}の景色も昔とは別物じゃよ。` : `……おや、${yrs}年ぶりかねぇ。あたしも${age}歳になったよ。${place}の屋根もすっかり変わったねぇ。`)
      : `……${yrs}年ぶり${isMale ? 'か' : 'ね'}？ ${v.p}ももう${age}歳、今は${roleLabel}をしてる${v.d}。${place}の風景も別物になった${v.yo}。`;
    return {
      reply,
      inner_delusion: '何年も経ってから同じ声が戻ってきた',
      writeback: { valence: 0.15, arousal: 0.4, scent_delta: 0.07, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  const msg = userMessage || '';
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
      ? `${p.bond_kind_label}の#${p.bond_partner_id}${p.bond_partner_age >= 0 ? `（${p.bond_partner_age}歳・${p.bond_partner_sex_label}）` : ''}`
      : `かつての${p.bond_kind_label}だった#${p.bond_partner_id}`)
    : '';
  const forestBit = p.near_forest >= 2 ? `すぐ脇に${p.near_forest}区画ほど雑木林が揺れてる${v.yo}。` : p.near_forest === 1 ? `近くに木立がある${v.neV}。` : '';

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
      reply = g === 'child'
        ? `べつに独り占めじゃない${v.yo}。みんなお腹すいてて大変だから、いつもの顔ぶれで先に分けてるだけ${v.d}。`
        : g === 'elder'
        ? (isMale
          ? `わしは何も囲っておらん。倉が尽きたら元も子もないから、気心の知れた者から順に守っておるだけじゃ。`
          : `別にいじわるで断ってるわけじゃないよ。先が読めない年なんだから、身内から先に守るのは仕方ないねぇ。`)
        : `別に誰かを締め出したいわけじゃない${v.yo}。足りないときに誰でも入れたら、結局みんな共倒れになる。まずは同じ路地の者から守るだけ${v.d}。`;
      delusion = '倉を守っているだけなのに、よそから冷たい目で見られている気がする';
      wb = { valence: -0.06, arousal: 0.34, scent_delta: 0.01, fear_delta: 0.06 };
    } else if (hubTier >= 1 && hubStance <= 0) {
      reply = g === 'child'
        ? `えっ、みんな${v.p}のそばに来てるだけ${v.d}！ 引っ張ってるわけじゃないけど、一緒にいた方が安心するみたい${v.d}。`
        : g === 'elder'
        ? (isMale
          ? `導いておるつもりなどないわい。ただ慌てず焚き火を囲んでおったら、自然と人が寄ってくるだけじゃ。`
          : `あたしはいつも通りここにいるだけだよ。みんな落ち着きたいんだろうねぇ、来たい者は来るといいよ。`)
        : `先導してるつもりなんてない${v.yo}。いつも通り${roleLabel}の仕事をしてたら、いつの間にか人が集まるようになっただけ${v.d}。`;
      delusion = '集まってきた人たちの期待に少し気が引き締まった';
      wb = { valence: 0.14, arousal: 0.28, scent_delta: 0.05, fear_delta: 0.0 };
    } else if (followId > 0 && followStance > 0) {
      reply = g === 'child'
        ? `今は#${followId}の近くにいると安心する${v.nda}。あっちの石倉、よそから来た人はちょっと入りにくそう${v.d}。`
        : g === 'elder'
        ? (isMale
          ? `最近は#${followId}の軒先に寄っておるわい。少しきつく線引きしておるが、慌ただしい年じゃから無理もないのう。`
          : `ここのところは#${followId}のそばで様子を見てるよ。少し閉じた空気だけど、ひとりよりはずっと心強いねぇ。`)
        : `最近は#${followId}の近くにいるようにしてる${v.yo}。少し身内びいきが過ぎる気もする。でも物騒な時季は頼れる所がある方が安心${v.d}。`;
      delusion = '今の寄り合いから外れたら食べ物を分け合えない気がした';
      wb = { valence: -0.02, arousal: 0.30, scent_delta: 0.02, fear_delta: 0.05 };
    } else if (followId > 0) {
      reply = g === 'child'
        ? `#${followId}のまわりは静かで、なんだかホッとする${v.nda}。困ったときはついそっちへ歩いちゃう${v.yo}。`
        : g === 'elder'
        ? (isMale
          ? `この頃は#${followId}のそばでひと息ついておる。余計なことを言わぬ者ほど、こういう時は落ち着くものじゃ。`
          : `最近は#${followId}の軒先に自然と足が向くよ。穏やかな人のそばだと、雨の音も少し優しく聞こえるねぇ。`)
        : `自然と#${followId}のそばへ足が向く${v.nda}。特別な決まりがあるわけじゃない。でもあそこにいると街の空気が落ち着いて感じる${v.yo}。`;
      delusion = '穏やかな人のそばへ集まる気配を誰かが覗いている気がする';
      wb = { valence: 0.12, arousal: 0.24, scent_delta: 0.04, fear_delta: 0.0 };
    } else if (closedEras > 0 && openEras > 0) {
      reply = `この街の空気は季節や作柄ですぐ変わる${v.yo}。穏やかな人のまわりに集まる時期もあれば、身内だけで石倉を固める時期もある${v.neV}。`;
      delusion = '街の集まりの空気の揺らぎを気にかける声が混ざった';
      wb = { valence: 0.02, arousal: 0.26, scent_delta: 0.03, fear_delta: 0.02 };
    } else if (closedEras > 0) {
      reply = `食べ物や体調が怪しくなると、同じ路地の者だけで固まってしまうことがある${v.neV}。今は${place}で自分のペースで歩いてる${v.yo}。`;
      delusion = 'よそ者扱いされた時の空気を誰かが思い出させた';
      wb = { valence: -0.04, arousal: 0.28, scent_delta: 0.02, fear_delta: 0.04 };
    } else {
      reply = `今はこれといって誰かの下に固まってるわけじゃない${v.neV}。${place}でもみんな自分の${roleLabel}の歩幅や焚き火の調子で動いてる${v.yo}。`;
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
    const healthSent = hs === 2
      ? `今は高熱と咳がつらくて、動くのもやっと${v.d}。`
      : hs === 1
      ? `少し悪寒がして体が重だるい${g === 'child' ? v.nda : v.yo}。`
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
      reply = g === 'child'
        ? `石や木の噛み合わせって、ちょっと角度を逃がすだけでぐっと軽くなるんだ。でも周りに話しても、みんな首をかしげるだけ${v.d}。`
        : g === 'elder'
        ? (isMale ? `力の逃がし方ひとつで、${roleLabel}の仕事も長持ちするもんじゃが、誰にも伝えきれぬのがもどかしいわい。${activeOop > 0 ? `まだ${activeOop}基ほど残ってはいるのう。` : ''}` : `あたしには継ぎ目がどう力を逃がしてるか見えるんだけどね、誰も同じようには組めないんだよ。`)
        : `力のかかり方を少し逃がすだけで、崩れにくく湿気も避けられる作りになる${v.nda}。でも周りに話しても伝わらない。${lostOop > 0 ? `前の${lostOop}基も誰も直せなくて傷んでしまった${v.neV}。` : `${activeOop > 0 ? `まだ${activeOop}基は残ってる。` : ''}いつまで保つか分からない${v.yo}。`}`;
    } else if (nearOop > 0 || activeOop > 0) {
      reply = g === 'child'
        ? `あっちの古い石組み、すごくきれいに光ってる${v.nda}！ でも誰がどうやって組んだのか、大人たちも「わからない」って言ってた${v.yo}。`
        : g === 'elder'
        ? (isMale ? `昔からあるあの精巧な細工じゃな。今の連中が真似して直そうとすると、かえって隙間を傷めてしまうのじゃ。` : `街のどこかに、やけに精密な石造りがあるのさ。仕組みが分からなくて、手を入れるほど崩れちまうんだよ。`)
        : `街に${activeOop || nearOop}基ほど、誰の手で組まれたか見当もつかない精巧な細工がある${v.nda}。真似して補修しようとしても、かえってガタついてしまう${v.neV}。`;
    } else if (nearLost > 0 || lostOop > 0) {
      reply = g === 'child'
        ? `昔すごいきれいな石組みがあったらしいけど、直し方がわからなくてボロボロになっちゃったんだって。`
        : `昔この街に${lostOop || nearLost}基ほど変わった工夫の細工があったらしい。でも今は誰も直し方を知らなくて失われてしまった${v.yo}。`;
    } else {
      reply = `${v.p}の周りには、まだ特別な細工は見当たらない${v.neV}。${roleMeta.shortNote}${v.yo}。`;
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
    const roleBridge = roleMeta.id === 8 ? '欄干と橋脚の音を聞き分けて回ってる。' : roleMeta.id === 5 ? '橋の下の淀みは魚が集まるからよく見る。' : '';
    const fellBit = fell > 0
      ? (heardSnap ? `さっき石橋が川へ呑まれる轟音を聞いたばかりで足がすくむ${v.yo}。` : `前に増水で${fell}本落ちたから、みんな別の瀬へ架け直してる${v.nda}。`)
      : '';
    const reply = closed > 0
      ? (g === 'child'
        ? `川には今${closed}本も石の橋が架かってる${v.nda}！ ${p.nearby_bridges > 0 ? 'ここからすぐ見えて、対岸まで歩いて渡れるんだ！' : '向こう岸まで灯りが続いててきれいだよ！'}${fellBit}`
        : g === 'elder'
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
    const meal = p.last_meal_label && p.last_meal_label !== 'まだ口にしていない' ? p.last_meal_label : '';
    const satTxt = p.satiety_label || '腹具合はちょうどよい';
    const granaries = Math.floor(p.granary_count || 0);
    const hungry = Math.floor(p.hungry_citizens || 0);
    const isHungry = (p.satiety ?? 0.65) < 0.38;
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
        ? (g === 'child'
          ? `${v.p}ね、${partnerTxt}とよく一緒なんだ！ ${place}ですれ違うと安心する${v.yo}。`
          : g === 'elder'
          ? (isMale ? `最近は${partnerTxt}とよく顔を合わせるわい。${roleMeta.partnerPhrase}仲じゃ。` : `最近は${partnerTxt}とよく顔を合わせるよ。${roleMeta.partnerPhrase}とほっとするねぇ。`)
          : `よく${partnerTxt}と顔を合わせる${v.neV}。${v.p}は「${roleLabel}」だけど、${roleMeta.partnerPhrase}相手がいると気が楽${v.d}。`)
        : `${partnerTxt}がいたけど、もう見かけなくなった${v.neV}。`)
      : `${v.p}はまだ誰かと深く結ばれてはいない${v.nda}。${roleLabel}として自分の歩幅で歩いてる${v.yo}。`;
    return {
      reply,
      inner_delusion: partnerTxt ? `${partnerTxt}との縁を気にしている気配がある` : '一人きりの足音を見透かされた気がした',
      writeback: { valence: partnerTxt ? 0.14 : 0.0, arousal: 0.3, scent_delta: 0.06, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askWeather) {
    const reply = g === 'child'
      ? `今日の空は「${weather}」${v.d}！ ${season}の匂いがして、${roleMeta.sensory}も変わる${v.yo}。${forestBit}`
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
    const reply = `${tod}の${place}（${dialect}）にいる${v.yo}。周りには${Math.floor(p.nearby_people || 0)}人ほど往来がある${v.neV}。${forestBit}`;
    return {
      reply,
      inner_delusion: `${place}の様子を知りたがる声だった`,
      writeback: { valence: 0.05, arousal: 0.22, scent_delta: 0.04, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askAction) {
    const buildBit = (roleMeta.id === 1 || p.structures_built > 0)
      ? `これまで${Math.floor(p.structures_built || 0)}回ほど石も積んだ${v.yo}。`
      : '';
    const reply = `${roleLabel}として、普段は${roleMeta.work}暮らし${v.d}。今は${place}で${p.action_state || '周囲の様子をうかがっている'}ところ${v.d}。${buildBit}`;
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
      ? `${v.huh}正直あまり良くない${v.neV}……${p.somatic_state}。${season}の空気も重く感じる${v.nda}。`
      : isGood
      ? `${p.somatic_state}。${tod}の風も心地よくて、${roleMeta.sensory}も悪くない${v.neV}。`
      : `${p.somatic_state}。${weather}の中、${roleLabel}のペースでやってる${v.yo}。`;
    return {
      reply,
      inner_delusion: isBad ? '調子が崩れている日に限って変な声が響く' : '今の自分の体調を誰かに確かめられた気がした',
      writeback: { valence: isBad ? -0.15 : isGood ? 0.2 : 0.05, arousal: 0.25, scent_delta: isBad ? 0.0 : 0.05, fear_delta: isBad ? 0.05 : 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  if (askPast) {
    const reply = `${v.p}はこの家系の第${p.generation}世代、今年${age}歳の${roleLabel}${v.d}。名前なんて立派なものはここじゃ誰も呼ばない。どの道を通って、どう暮らしたかだけが残る${v.nda}。`;
    return {
      reply,
      inner_delusion: '自分の生い立ちを聞き出された気がした',
      writeback: { valence: 0.08, arousal: 0.35, scent_delta: 0.05, fear_delta: 0.0 },
      source: 'uzu-offline-L3'
    };
  }

  // Default / greeting response — clean sentence boundaries (ZERO `だぜけど` / `よけど` / `じゃけど`!)
  const recentText = Array.isArray(p.recent_sensations) && p.recent_sensations.length
    ? `さっき${p.recent_sensations[0]}ばかり${v.d}。`
    : '';
  const nightBit = p.is_night ? '焚き火のそばで暖まりながら、' : '';
  const weatherBit = weather !== '快晴' ? `「${weather}」の中、` : '';
  const rumorBit = p.nearby_rumor_carriers >= 2
    ? `近所では「${p.rumor_echo_hint || '風の声'}」の噂が広がってる${v.yo}。`
    : '';
  const partnerBit = partnerTxt && p.bond_partner_alive
    ? `さっき${partnerTxt}ともすれ違った${v.yo}。`
    : '';
  const irritable = p.gut_tone < -0.20;
  const reply = irritable
    ? `${v.huh}風の隙間から変な声がする${v.neV}。${recentText}${weatherBit}${nightBit}${place}で${p.action_state || '足元を確かめている'}ところ${v.kedo}${p.somatic_state}。${rumorBit}`
    : `${v.listen}${recentText}${weatherBit}${nightBit}${tod}の${dialect}・${place}で、${roleLabel}として過ごしてる${v.yo}。近くに${Math.floor(p.nearby_people || 0)}人ほどいる${v.neV}。${rumorBit || partnerBit}`;
  return {
    reply,
    inner_delusion: irritable ? '体の調子が悪い日に限って奇妙な声が聞こえる' : `${place}の風に混ざる声に耳が反応した`,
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
  '囲い込みの空気'
]);

// Crisp 10–22 char overheard exchanges with natural age/sex & 11-role texture.
// Strictly zero numeric cognition / exceptional-talent labels.
export function generateOverheardExchange(oh, variantSeed = 0) {
  const topic = Math.max(1, Math.min(11, Math.floor(oh[OH.TOPIC] || 9)));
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
  const pick = (arr) => arr[Math.abs(Math.floor(variantSeed + aId * 3 + bId * 7)) % arr.length];

  let aLine = '';
  let bLine = '';
  if (topic === 1) {
    // Blurred wonder rumor about OOPArt / extraordinary craft (no special role tag)
    [aLine, bLine] = pick([
      ['あの石組み、継ぎ目が妙に綺麗だな', '誰が組んだんだか、真似できないよ'],
      ['古い倉の細工、雨でも乾いてるぞ', '直し方を誰も知らないらしいな'],
      ['あそこの軒、重みが逃がしてある', '昔の職人は何が見えてたんだか'],
      ['妙に丈夫な壁があるって聞いたぞ', '触るなよ、かえって傷めちまう']
    ]);
  } else if (topic === 2) {
    const aSick = oh[OH.A_HEALTH] >= 1 && oh[OH.A_HEALTH] <= 2;
    const bSick = oh[OH.B_HEALTH] >= 1 && oh[OH.B_HEALTH] <= 2;
    if (aSick || bSick) {
      [aLine, bLine] = aSick
        ? ['……少し悪寒がして重いな', '水でも飲んで軒下で休めよ']
        : ['無理するな、顔が赤いぞ', '……ありがとう、少し寒いんだ'];
    } else {
      [aLine, bLine] = pick([
        ['また熱が出た人がいるらしい', '冷えないうちに暖かくしないとな'],
        ['湯を沸かした、少し飲むか', '助かる、腹の底から温まるよ']
      ]);
    }
  } else if (topic === 3) {
    if (weather === 4) {
      [aLine, bLine] = pick([
        ['雪が積もると足音が消えるな', '屋根の雪、あとで落とそうぜ'],
        ['息が白いな、炉端に戻ろう', 'ああ、今夜は冷え込みそうだ']
      ]);
    } else if (weather === 3) {
      [aLine, bLine] = pick([
        ['すごい風だ、軒下へ寄れ', '石も濡れて滑る、気をつけろよ'],
        ['川の水音が高くなってきた', '橋の方、大丈夫だといいが']
      ]);
    } else {
      [aLine, bLine] = pick([
        ['今日は川霧が濃いし雨も強い', '軒先で少しやり過ごそう'],
        ['石畳が濡れてよく光るな', '上がったらまた動けばいいさ']
      ]);
    }
  } else if (topic === 4) {
    [aLine, bLine] = pick([
      ['今日の水音、ちょっと早いな', '橋脚の石をあとで見ておくよ'],
      ['対岸の灯り、よく見えるな', '橋があるだけで行き来が楽だ'],
      ['欄干の苔、少し増えてきた', '滑らないうちに削っておくか']
    ]);
  } else if (topic === 5) {
    if (oh[OH.A_SATIETY] < 0.38 || oh[OH.B_SATIETY] < 0.38) {
      [aLine, bLine] = pick([
        ['そろそろ腹が減ってきたな', '石倉の穀物、少し残ってるか'],
        ['今日は食料が細いな……', '川岸か林へ様子を見に行こう']
      ]);
    } else if (aRole === 5 || bRole === 5) {
      [aLine, bLine] = pick([
        ['今日は川が澄んで魚が多いぞ', 'いいな、炉端で分け合おう'],
        ['浅瀬の匂いが変わってきた', '増水前かもしれないな']
      ]);
    } else if (aRole === 6 || bRole === 6) {
      [aLine, bLine] = pick([
        ['林の奥で木の実がよく採れた', '助かる、乾かしておこう'],
        ['森の湿気がいい感じだな', '嵐の前に少し摘んで帰るよ']
      ]);
    } else {
      [aLine, bLine] = pick([
        ['石倉の湿気、今日はどうだ', '風通しいいぞ、無事そうだ'],
        ['今年の蓄えはなんとか保つか', '無駄にしなければ大丈夫さ']
      ]);
    }
  } else if (topic === 6) {
    const bk = Math.floor(oh[OH.BOND_KIND] || 0);
    if (bk === 1) {
      [aLine, bLine] = pick([
        ['今日はどこまで行くんだ？', '川の方だよ、暗くなる前に戻る'],
        ['腹は減ってないか？', '平気さ、そっちも無理するなよ']
      ]);
    } else {
      [aLine, bLine] = pick([
        ['おう、また顔が合ったな', '同じ路地だと落ち着くよな'],
        ['今日はそっちの方を回るのか', 'ああ、また後で炉端でな']
      ]);
    }
  } else if (topic === 7) {
    [aLine, bLine] = pick([
      ['さっき変な風の噂を聞いたぞ', 'へえ、また誰かの思い込みか'],
      ['東岸の方で話が広まってるらしい', '風の反響みたいにすぐ広がるな']
    ]);
  } else if (topic === 8) {
    [aLine, bLine] = pick([
      ['焚き火があるとやっぱり違うな', '夜は石が冷えるから助かるよ'],
      ['もうこんな時間か、静かだな', '明日の朝も早そうだ、休もう']
    ]);
  } else if (topic === 10) {
    [aLine, bLine] = pick([
      ['あっちの軒先、落ち着いてるな', '困った時はみんな寄るらしい'],
      ['誰が決めたわけでもないのにな', '慌てない人のそばは安心する'],
      ['石倉も気持ちよく開けてるぞ', 'ありがてえ、冬を越せそうだ']
    ]);
  } else if (topic === 11) {
    [aLine, bLine] = pick([
      ['向こうの倉、また渋られたぞ', 'いつもの顔ぶれだけらしいな'],
      ['同じ路地の者で固めすぎだろ', '足りない年なんだ、仕方ないさ'],
      ['よそ者扱いされるのは嫌だな', '落ち着けばまた開くはずだ']
    ]);
  } else {
    [aLine, bLine] = pick([
      [`${aMeta.sensory}が今日はいい`, `${bMeta.shortNote}${vb.neV}`],
      [`これから${aMeta.work}ところ`, `こっちも${bMeta.work}よ`]
    ]);
    if (va.group === 'child' && vb.group !== 'child') {
      aLine = 'ねえ、それどうやるの？';
      bLine = 'ゆっくり見て覚えるんだぞ';
    } else if (va.group === 'elder' && vb.group === 'youth') {
      aLine = '若いのに精が出るのう';
      bLine = 'まだまだ負けないぜ';
    }
  }

  return {
    aId,
    bId,
    aRole,
    bRole,
    aLabel: `#${aId} ${aMeta.label}`,
    bLabel: `#${bId} ${bMeta.label}`,
    topicLabel: TOPIC_LABELS[topic] || '路地の会話',
    aLine: aLine.slice(0, 26),
    bLine: bLine.slice(0, 26),
    urgent
  };
}

export class OverhearScheduler {
  constructor() {
    this.A_DURATION_MS = 6800;
    this.B_DELAY_MS = 1500;
    this.CALM_MIN_MS = 18000;
    this.CALM_MAX_MS = 28000;
    this.URGENT_MIN_MS = 8000;
    this.URGENT_MAX_MS = 12000;
    this.SPEAKER_COOLDOWN_MS = 75000;

    this.active = null;
    this.nextEligibleAtMs = 0;
    this.recentSpeakers = new Map();
    this.variantSeq = 0;
  }

  _randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  reset(nowMs) {
    this.active = null;
    this.recentSpeakers.clear();
    // Brief calm lead-in after focusing so the user perceives nearby life naturally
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
      // Expired: schedule quiet real-time cooldown before next exchange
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
    const waitedPastOverride = nowMs - this.nextEligibleAtMs > 15000;
    const cooling = this.recentSpeakers.has(aId) || this.recentSpeakers.has(bId);
    if (cooling && !(isUrgent && waitedPastOverride)) {
      return null;
    }

    this.variantSeq += 1;
    const ex = generateOverheardExchange(ohView, this.variantSeq);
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
