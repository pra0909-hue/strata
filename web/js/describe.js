import { F, EV } from "./protocol.js?v=290";
export function escHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

export function formatDayClock(daySec) {
  const s = ((Math.floor(daySec) % 86400) + 86400) % 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function describeTimeOfDay(daySec) {
  const h = (((daySec || 0) % 86400) + 86400) % 86400 / 3600;
  if (h < 5.5) return '深夜';
  if (h < 8.5) return '早朝';
  if (h < 11.5) return '午前';
  if (h < 15.5) return '真昼';
  if (h < 18.8) return '夕暮れ';
  return '夜更け';
}

export function describeWeather(kind) {
  return ['快晴', '濃霧', '雨', '嵐', '雪'][Math.floor(kind || 0)] || '快晴';
}

export function weatherEmoji(kind) {
  return ['☀', '🌫', '🌧', '⛈', '❄'][Math.floor(kind || 0)] || '☀';
}

export function describeRole(roleTag) {
  return ['路地歩み', '石工', '渡河人', '廃墟守', '炉端守', '川漁師', '森番', '倉番', '橋守', '看病役', '語り部'][Math.floor(roleTag || 0)] || '路地歩み';
}

export function describeBondKind(bondKind) {
  return ['', '血縁', '石積み仲間', '炉端の隣人'][Math.floor(bondKind || 0)] || '';
}

export function describeDialect(d) {
  if (d > 0.16) return '東岸・赤土切妻屋根の地区';
  if (d < -0.16) return '西岸・藍石板屋根の地区';
  return '両岸の様式が混ざる石畳地区';
}

export function describeRumorTone(tone) {
  if (tone >= 0.18) return '安らぎの言い伝え';
  if (tone <= -0.18) return '不吉な風の予兆';
  return '奇妙な風の噂';
}

export function getFocusSex(f) {
  if (f && f.length > F.SEX) return f[F.SEX] >= 0.5 ? 'male' : 'female';
  const id = Math.floor((f && f[F.ID]) || 1);
  const h = (Math.imul(id, 2654435761) >>> 0);
  return (((h >>> 16) ^ (h >>> 8)) & 1) === 1 ? 'male' : 'female';
}

export function describeSex(sex) {
  return sex === 'male' ? '男性' : '女性';
}

export function describeAgeCohort(age, sex) {
  const a = Math.floor(age || 0);
  const m = sex === 'male';
  if (a < 15) return m ? '子ども・男の子' : '子ども・女の子';
  if (a < 30) return m ? '若者・男性' : '若者・女性';
  if (a < 55) return m ? '壮年・男性' : '壮年・女性';
  return m ? '高齢・男性' : '高齢・女性';
}

export function describeGoalKind(kind, dist = 0) {
  const k = Math.floor(kind || 0);
  const d = Math.floor(dist || 0);
  const labels = ['', '石倉や食べ物のもとへ', '石橋を渡って対岸へ', '川辺や森の奥へ', '中庭や焚き火のそばへ', '遠い地区へおつかい・散歩に'];
  const base = labels[k] || '';
  if (!base) return '';
  return d > 2 ? `${base}（あと約${d}区画）` : `${base}（もうすぐ到着）`;
}

export function describeMemorialPlace(code) {
  return ['自然街路の途中', '石橋のたもと', '高層尖塔のふもと', '囲い中庭のそば', '直線回廊の石畳', '石組の軒下', '雑木林の縁', '冷たい川岸'][Math.floor(code || 0)] || '自然街路の途中';
}

export function describeHeirRelation(code) {
  return ['', '実の子', '同じ家系の縁者', '近くの若い隣人'][Math.floor(code || 0)] || '縁者';
}

export function describePlace(f) {
  const hereTopo = Math.round(f[F.HERE_TOPO]);
  const nearWater = Math.round(f[F.NEAR_WATER]);
  const nearBridge = Math.round(f[F.NEAR_BRIDGE]);
  const nearCourt = Math.round(f[F.NEAR_COURTYARD]);
  const nearMega = Math.round(f[F.NEAR_MEGA]);
  const scar = f[F.LOCAL_SCAR];
  const strata = f[F.LOCAL_STRATA];

  if (hereTopo === 4) return '川霧が立ち上るアーチ架橋の上';
  if (hereTopo === 3) return '四方を壁に支えられた高層尖塔の足元';
  if (hereTopo === 2) return '往来が速い直線回廊の石畳';
  if (hereTopo === 1) return (f[F.NIGHT_FACTOR] || 0) > 0.45 ? '焚き火が揺れる囲い中庭のそば' : '壁に囲まれて風が止んだ湿った中庭';
  if (hereTopo === 5) return nearMega >= 2 ? '高い尖塔群に挟まれた古い石組の軒先' : '人が積み上げた石組の軒下';
  if (nearBridge > 0) return '川を跨ぐ橋のたもと';
  if (nearCourt > 0) return '囲い中庭へ抜ける狭い路地';
  if (nearWater >= 3) return '冷たい湿気が漂う川岸の踏み分け道';
  if (scar > 0.35) return '焦げた匂いの残る古い窪地の縁';
  if (strata > 0.60) return '過去の瓦礫が厚く埋まった高台の獣道';
  return '踏み固められた自然街路の途中';
}

export function describeHealth(healthState) {
  return ['健やか', '悪寒がして少しだるい', '高熱と咳でつらい', '病み上がりでまだ本調子ではない'][Math.floor(healthState || 0)] || '健やか';
}

export function describeSomatic(gutTone, energy, healthState = 0, stressCause = 0, satiety = 0.7) {
  const hs = Math.floor(healthState || 0);
  if (hs === 2) return '高熱と咳で息が荒く、立っているだけでもつらい';
  if (hs === 1) return '悪寒がして体が重く、熱が出かけている気がする';
  if (hs === 3) return '熱は引いたばかりだが病み上がりでまだ本調子ではない';
  if ((satiety ?? 0.7) < 0.30 || Math.floor(stressCause || 0) === 2) return '腹が減って力が入らず、食べ物のことばかり気になる';
  if (energy < 0.30) return '空腹と疲労で足元がふらつき、余裕がない';
  if (gutTone < -0.60) return '胸の奥がざわつき、周囲の物音に神経が尖っている';
  if (gutTone < -0.35) return '腹の底に疲れが澱んで、少し気むずかしい気分';
  if (gutTone < -0.15) return 'やや体が重だるく、慎重に周囲を窺っている';
  if (gutTone > 0.38 && energy > 0.58) return '心が晴れやかで、風や石の手触りを穏やかに味わっている';
  if (gutTone > 0.16) return '気持ちが落ち着いていて足取りが軽い';
  return '良くも悪くも平常で、淡々と過ごしている';
}

export function describeMoodTag(gutTone, energy, healthState = 0, satiety = 0.7) {
  const hs = Math.floor(healthState || 0);
  if (hs === 2) return { label: '発熱', cls: 'bad' };
  if (hs === 1) return { label: '悪寒', cls: 'warn' };
  if (hs === 3) return { label: '病み上がり', cls: 'warn' };
  if ((satiety ?? 0.7) < 0.30) return { label: '空腹', cls: 'warn' };
  if (energy < 0.30) return { label: '疲労', cls: 'warn' };
  if (gutTone < -0.58) return { label: '緊迫', cls: 'bad' };
  if (gutTone < -0.25) return { label: '不機嫌', cls: 'warn' };
  if (gutTone > 0.35 && energy > 0.55) return { label: '快調', cls: 'ok' };
  if (gutTone > 0.14) return { label: '穏やか', cls: 'ok' };
  return { label: '平常', cls: 'neutral' };
}

export function describeTemperament(gScar, crowdPref, niche) {
  const scarPart = gScar > 0.30 ? '焦げ跡や異変に敏感で慎重な気質' : gScar < -0.10 ? '人が避ける古い瓦礫や廃墟の静けさを好む気質' : '境界や新しい路地をためらわず越境する気質';
  const crowdPart = crowdPref < -0.18 ? '人混みが苦手で一人の距離を好む' : crowdPref > 0.18 ? '人の気配が近い賑やかな場所を好む' : '群れとも孤独ともつかず離れず';
  const nichePart = niche[1] > niche[0] && niche[1] > niche[2] ? '古い埋没石に惹かれやすい' : niche[2] > niche[0] ? '踏み固められた街道を歩き回るのが癖' : '水辺の湿った土を好む';
  return `${scarPart}・${crowdPart}・${nichePart}`;
}

export function describeMealKind(kind) {
  return ['まだ口にしていない', '川辺の魚', '森の木の実と山菜', '中庭の畑の収穫', '石倉の備蓄穀物'][Math.floor(kind || 0)] || 'まだ口にしていない';
}

export function describeSatiety(sat) {
  const s = Number(sat ?? 0.65);
  if (s < 0.28) return '空腹で少し力が出ない';
  if (s < 0.50) return 'そろそろ腹が減ってきた';
  if (s > 0.78) return 'しっかり食べて腹が満たされている';
  return '腹具合はちょうどよい';
}

export function decodeRecentSensations(mask) {
  const m = Math.floor(mask || 0);
  const out = [];
  if (m & (EV.COLLAPSE_ESCAPE)) out.push('激しい崩壊の揺れと煙から逃れた');
  if (m & (EV.BRIDGE_COLLAPSE)) out.push('増水や揺れで石橋が川へ崩れ落ちる轟音を聞いた');
  if (m & (EV.FEVER_ONSET)) out.push('急な高熱と咳に襲われて寝込みかけた');
  if (m & (EV.RECOVERED_FEVER)) out.push('長引いた熱がようやく引き始めた');
  if (m & (EV.SAW_SICK)) out.push('近所で熱にうなされる住民を見かけた');
  if (m & (EV.CRAFTED_MASTERWORK)) out.push('誰も思いつかない精巧な石組みの工夫を形にした');
  if (m & (EV.FAILED_REPAIR)) out.push('昔の不思議な石組みを直そうとしたが仕組みが分からず傷めてしまった');
  if (m & (EV.FELT_HUNGRY)) out.push('食べ物が乏しく空腹をこらえていた');
  if (m & (EV.ATE_MEAL)) out.push('採れたての食事で腹を満たした');
  if (m & (EV.VORTEX_EVAP)) out.push('さっきまで気にしていた気配がふっと頭から抜けて立ち止まった');
  if (m & (EV.HEARD_RUMOR)) out.push('すれ違った誰かから不思議な風の噂を耳にした');
  if (m & (EV.HEARTH_REST)) out.push('夜の軒先や中庭の焚き火で少し体を休めていた');
  if (m & (EV.MET_BOND)) out.push('縁のある相手と顔を合わせた');
  if (m & (EV.RAIN_SHELTER)) out.push('雨を軒下でやり過ごした');
  if (m & (EV.BUILT)) out.push('自分の手で石材を一段積み足した');
  if (m & (EV.CROSSED_BRIDGE)) out.push('川の上のアーチ架橋を渡った');
  if (m & (EV.ENTERED_COURTYARD)) out.push('壁に囲まれた中庭の空洞へ入った');
  if (m & (EV.UNDER_MEGA)) out.push('見上げるような高い尖塔の影をくぐった');
  if (m & (EV.SCAR_HESITATE)) out.push('焦げた匂いに足がすくんでためらった');
  if (m & (EV.ENCLOSURE_FRICTION)) out.push('倉や路地の囲いでよそ者扱いされ、分け前を渋られた');
  if (m & (EV.GUIDED_GATHERING)) out.push('人の集まる軒先で落ち着いて分け前を受け取れた');
  return out;
}
