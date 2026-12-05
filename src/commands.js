// Voice command matcher (BUILD_SPEC §8). English and Chinese patterns are always both active.
// Order matters: "stop navigation" must match before plain "stop".
const RULES = [
  [/^(?:take me to|navigate to|go to)\s+(.+)/i, 'route'],
  [/^(?:带我去|导航到|去)\s*(.+)/, 'route'],
  [/stop navigation|cancel navigation|停止导航|取消导航/i, 'stopRoute'],
  [/find (?:the )?entrance|找入口/i, 'entrance'],
  [/^(?:stop|found it)\b|^(?:停|找到了)/i, 'stop'],
  [/what'?s around|what is around|where am i|周围有什么|我在哪/i, 'around'],
  [/^(?:repeat|say (?:that )?again)\b|重复|再说一遍/i, 'repeat'],
  [/switch to chinese|^chinese$|切换到中文|^中文$/i, 'langZh'],
  [/switch to english|^english$|切换到英文|^英文$/i, 'langEn'],
  [/speak faster|^faster$|说快一点|^快一点$/i, 'faster'],
  [/speak slower|^slower$|说慢一点|^慢一点$/i, 'slower'],
  [/^(?:yes|yeah|yep|ok|okay|sure)\b|^(?:是|好|对|要)/i, 'yes'],
];

export function matchCommand(text) {
  const s = text.trim().replace(/[.?!。？！]+$/, '');
  for (const [re, cmd] of RULES) {
    const m = s.match(re);
    if (m) return { cmd, arg: m[1]?.trim() };
  }
  return { cmd: 'ask', arg: s };
}
