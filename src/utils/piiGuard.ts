export interface PIIDetectionResult {
  hasPII: boolean;
  reasons: string[];
  matchedSamples: string[];
}

const COMMON_ENGLISH_AFTER_IM = new Set([
  'happy', 'sad', 'tired', 'sorry', 'ready', 'fine', 'good', 'great', 'bad',
  'hungry', 'thirsty', 'excited', 'bored', 'nervous', 'scared', 'proud', 'angry',
  'late', 'early', 'busy', 'free', 'sick', 'well', 'okay', 'ok', 'korean',
  'student', 'boy', 'girl', 'thirteen', 'fourteen', 'twelve', 'here', 'there',
  'home', 'going', 'coming', 'watching', 'eating', 'playing', 'studying',
  'writing', 'reading', 'walking', 'shopping', 'listening', 'very', 'really',
  'so', 'too', 'not', 'a', 'an', 'the', 'in', 'at', 'on', 'from', 'with',
  'glad', 'sure', 'tall', 'short', 'funny', 'kind', 'nice', 'friendly',
]);

/**
 * Detects personal identifiable information (names, schools, phone numbers, addresses, emails)
 * locally BEFORE any text is sent to the AI endpoint.
 */
export function detectPII(
  text: string,
  currentUserName?: string | null
): PIIDetectionResult {
  const reasons = new Set<string>();
  const matchedSamples = new Set<string>();

  if (!text || !text.trim()) {
    return { hasPII: false, reasons: [], matchedSamples: [] };
  }

  // 1. Phone numbers (Korean mobile/landline & standard hyphen/dot/space phone patterns)
  const phoneRegex = /(?:\+82[-\s]?)?(?:01[016789]|02|0[3-6][1-5]|070)[-\s.]?\d{3,4}[-\s.]?\d{4}|\b\d{3}[-.\s]\d{3,4}[-.\s]\d{4}\b/g;
  const phoneMatches = text.match(phoneRegex);
  if (phoneMatches && phoneMatches.length > 0) {
    reasons.add('전화번호');
    phoneMatches.forEach((m) => matchedSamples.add(m.trim()));
  }

  // 2. Email addresses
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emailMatches = text.match(emailRegex);
  if (emailMatches && emailMatches.length > 0) {
    reasons.add('이메일 주소');
    emailMatches.forEach((m) => matchedSamples.add(m.trim()));
  }

  // 3. School names (Korean & English)
  const schoolKoRegex = /[가-힣A-Za-z0-9]{1,12}(?:초등학교|중학교|고등학교|초교|여중|남중|여고|남고)/g;
  const schoolEnRegex = /\b[A-Z][a-zA-Z0-9'-]*(?:\s+[A-Z][a-zA-Z0-9'-]*){0,2}\s+(?:Elementary|Middle|High)\s+School\b/gi;
  const schoolMatches = [
    ...(text.match(schoolKoRegex) || []),
    ...(text.match(schoolEnRegex) || []),
  ];
  if (schoolMatches.length > 0) {
    reasons.add('학교 이름');
    schoolMatches.forEach((m) => matchedSamples.add(m.trim()));
  }

  // 4. Addresses (Korean & English street addresses)
  const addressKoRegex = /(?:[가-힣]{1,6}(?:시|도)\s+[가-힣]{1,6}(?:구|군|시))|(?:[가-힣]{1,8}(?:동|읍|면|로|길)\s*\d{1,4}(?:-\d{1,4})?(?:번지|호)?)|(?:\d{1,4}동\s*\d{1,4}호)/g;
  const addressEnRegex = /\b\d{1,5}\s+[A-Za-z0-9\s]{2,25}(?:Street|St\.|Avenue|Ave\.|Road|Rd\.|Drive|Dr\.|Boulevard|Blvd\.|Apartment|Apt\.?)\b/gi;
  const addressMatches = [
    ...(text.match(addressKoRegex) || []),
    ...(text.match(addressEnRegex) || []),
  ];
  if (addressMatches.length > 0) {
    reasons.add('집 주소');
    addressMatches.forEach((m) => matchedSamples.add(m.trim()));
  }

  // 5. Personal names (Korean & English introductions/friend names)
  const koNameIntroRegex = /(?:내\s*이름은|제\s*이름은|이름은|이름이)\s*([가-힣]{2,4})/g;
  let match: RegExpExecArray | null;
  while ((match = koNameIntroRegex.exec(text)) !== null) {
    reasons.add('실명(이름)');
    matchedSamples.add(match[1]);
  }

  const koFriendNameRegex = /(?:친구|선생님|동생|오빠|언니|누나|형)\s+([가-힣]{2,4})(?:와|과|랑|이랑|하고|는|은|가|이|를|을|에게|한테|씨)?/g;
  while ((match = koFriendNameRegex.exec(text)) !== null) {
    const candidate = match[1];
    const nonNameWords = new Set(['함께', '같이', '사이', '집에', '학교', '선생', '이야기', '놀이', '선물', '사진', '전화번호']);
    if (!nonNameWords.has(candidate)) {
      reasons.add('실명(이름)');
      matchedSamples.add(candidate);
    }
  }

  const enNameIntroRegex = /\b(?:my name is|call me|friend(?:'s)? name is|my friend)\s+([A-Z][a-z]{1,20})\b/g;
  while ((match = enNameIntroRegex.exec(text)) !== null) {
    reasons.add('실명(이름)');
    matchedSamples.add(match[1]);
  }

  const enImRegex = /\b(?:I am|I'm)\s+([A-Z][a-z]{2,20})\b/g;
  while ((match = enImRegex.exec(text)) !== null) {
    const word = match[1];
    if (!COMMON_ENGLISH_AFTER_IM.has(word.toLowerCase())) {
      reasons.add('실명(이름)');
      matchedSamples.add(word);
    }
  }

  // Check against logged-in user's own display name tokens (if >= 2 chars)
  if (currentUserName) {
    const tokens = currentUserName
      .split(/[\s,._-]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !['student', 'user', 'google', 'teacher'].includes(t.toLowerCase()));
    for (const token of tokens) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const tokenRegex = new RegExp(`(?:^|\\s|[^A-Za-z가-힣])${escaped}(?:$|\\s|[^A-Za-z가-힣])`, 'i');
      if (tokenRegex.test(text)) {
        reasons.add('본인 실명');
        matchedSamples.add(token);
      }
    }
  }

  return {
    hasPII: reasons.size > 0,
    reasons: Array.from(reasons),
    matchedSamples: Array.from(matchedSamples).slice(0, 5),
  };
}
