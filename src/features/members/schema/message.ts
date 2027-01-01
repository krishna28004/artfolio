// Deterministic first pass. Ambiguous reports need a human moderation process.
const blocked = [
  /^(?:मादरचोद|भेनचोद|हरामज़ादा|हरामजादा|চোদনা|বোকাচোদা|মাদারচোদ|ਮਾਦਰਚੋਦ|ਭੈਣਚੋਦ|માદરચોદ|ભેન્ચોદ|புண்டை|ஓத்தா|లంజకొడకా|ಸೂಳೆಮಗ|മൈരേ)$/u,
  /^(?:fuck(?:ing|er|ed|s)?|motherfucker|bitch(?:es)?|asshole|bastard|bullshit|shit|cunt|dickhead|whore|slut)$/u,
  /^(?:madar?ch[o0]d|maderchod|be?he?nch[o0]d|bhosdi(?:ke|ka)|ch[uo]+tiya|gandu|haramzada|randi|madarchod|मादरचोद|बहनचोद|चूतिया|गांडू|भोसड़ीके|रंडी)$/u,
];
export function blockedMessage(input: string) {
  const normalized = input.normalize("NFKC").toLowerCase().replace(/\p{Cf}/gu, "")
    .replace(/[01@3$]/g, c => ({"0":"o","1":"i","@":"a","3":"e","$":"s"}[c] || c));
  const words = normalized.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  if (!words.length) return true;
  return words.some((_, i) => {
    let phrase = "";
    for (const part of words.slice(i, i + 14)) {
      phrase += part;
      if (phrase.length > 24) break;
      if (blocked.some(pattern => pattern.test(phrase)) ||
          /^(?:iwillkillyou|killyourself|sendnudes|iwillhurtyou|jaansemardunga)$/.test(phrase)) return true;
    }
    return false;
  });
}
