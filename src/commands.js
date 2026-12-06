// Voice command matcher (BUILD_SPEC §8). English, Chinese and Malay patterns are always all active.
// Order matters: "stop navigation" must match before plain "stop".
const RULES = [
  // Directions however they are asked ("I want to go to X", "can you take me to X", "how do I get to X").
  // Anchored at the start, so "is this the way to go to X?" stays a camera question.
  [/^(?:(?:please|can you|could you|i want to|i wanna|i'd like to|i would like to|i need to|help me)\s+)*(?:(?:take|bring|guide|lead|walk|navigate|get) me|go|navigate|head|walk) to\s+(?:the\s+)?(.+?)(?:,?\s+please)?$/i, 'route'],
  [/^(?:directions to|how (?:do|can) i (?:get|go) to|show me the way to|the way to)\s+(?:the\s+)?(.+?)(?:,?\s+please)?$/i, 'route'],
  [/^(?:请)?(?:我想|我要)?(?:带我去|导航到|怎么去|去)\s*(.+)/, 'route'],
  [/^(?:tolong\s+)?(?:bawa saya ke|tunjuk jalan ke|(?:saya\s+)?(?:nak|mahu|hendak|ingin)?\s*pergi ke)\s+(.+)/i, 'route'],
  [/stop navigation|cancel navigation|停止导航|取消导航|(?:berhenti|henti|hentikan|batal) navigasi/i, 'stopRoute'],
  [/find (?:the )?entrance|找入口|cari pintu(?: masuk)?/i, 'entrance'],
  [/(?:path|walkway) check off|stop (?:the )?(?:path|walkway) check|关闭路面检测|matikan semakan laluan/i, 'pathOff'],
  [/(?:path|walkway) check on|start (?:the )?(?:path|walkway) check|开启路面检测|打开路面检测|hidupkan semakan laluan/i, 'pathOn'],
  [/^(?:stop|found it)\b|^(?:停|找到了)|^(?:berhenti|dah jumpa|jumpa)\b/i, 'stop'],
  [/what'?s around|what is around|where am i|周围有什么|我在哪|apa (?:ada )?(?:di )?sekeliling|(?:saya di mana|di mana saya)/i, 'around'],
  [/^(?:repeat|say (?:that )?again)\b|重复|再说一遍|^ulang\b|cakap sekali lagi/i, 'repeat'],
  [/switch to chinese|^chinese$|切换到中文|^中文$|tukar ke (?:bahasa )?cina/i, 'langZh'],
  [/switch to english|^english$|切换到英文|^英文$|tukar ke (?:bahasa )?inggeris/i, 'langEn'],
  [/switch to malay|^malay$|切换到马来文|^马来文$|tukar ke (?:bahasa )?melayu|^bahasa melayu$/i, 'langMs'],
  [/speak faster|^faster$|说快一点|^快一点$|cakap laju(?: sikit)?|^laju sikit$/i, 'faster'],
  [/speak slower|^slower$|说慢一点|^慢一点$|cakap perlahan(?: sikit)?|^perlahan sikit$/i, 'slower'],
  // Chinese yes only as a whole short reply: "好看吗" or "要多久" are questions, not a yes.
  [/^(?:yes|yeah|yep|ok|okay|sure)\b|^(?:是|好|对|要)(?:的|啊|呀|吧)?$|^(?:ya|boleh|okey|baiklah)\b/i, 'yes'],
];

export function matchCommand(text) {
  const s = text.trim().replace(/[.?!。？！]+$/, '');
  for (const [re, cmd] of RULES) {
    const m = s.match(re);
    if (m) return { cmd, arg: m[1]?.trim() };
  }
  return { cmd: 'ask', arg: s };
}
