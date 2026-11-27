import type { CoachFeedback, ErrorHighlightItem } from '../types/writewise';

/**
 * Splits text into sentences while preserving punctuation.
 */
function splitSentences(text: string): string[] {
  return text
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Extracts a meaningful sentence or clause from the student's draft to highlight
 * without modifying or rewriting the student's words.
 */
export function pickHighlightSegment(text: string): string {
  const sentences = splitSentences(text);
  if (sentences.length >= 2) {
    return sentences[1];
  }
  return sentences[0] || text.trim().slice(0, 80);
}

/**
 * Scans all sentences in the draft to detect multiple A2 writing issues at once
 * when the AI service is unreachable.
 */
function detectFallbackErrors(text: string, hintLevel: number): ErrorHighlightItem[] {
  const errors: ErrorHighlightItem[] = [];
  const sentences = splitSentences(text);
  const lowerAll = text.toLowerCase();
  const hasPastMarker =
    lowerAll.includes('last weekend') ||
    lowerAll.includes('yesterday') ||
    lowerAll.includes('last saturday') ||
    lowerAll.includes('last sunday') ||
    text.includes('지난 주말');

  for (const sentence of sentences) {
    // 1. Present "be" verb with past time context
    const presentBeMatch = sentence.match(/\b(is|am|are)\b/i);
    if (hasPastMarker && presentBeMatch) {
      errors.push({
        segment: sentence,
        category: 'grammar',
        noteEn: `Check "${presentBeMatch[0]}" for past time.`,
        noteKo: `과거 이야기이므로 "${presentBeMatch[0]}"의 시제를 확인해 보세요.`,
        questionEn:
          hintLevel >= 2
            ? `Which past form replaces "${presentBeMatch[0]}"?`
            : `Does "${presentBeMatch[0]}" match last weekend?`,
        questionKo:
          hintLevel >= 2
            ? `"${presentBeMatch[0]}"를 과거형으로 바꾸면 무엇일까요?`
            : `지난 주말 이야기인데 "${presentBeMatch[0]}"가 맞을까요?`,
      });
      continue;
    }

    // 2. Present base action verb with past context
    const basePastVerbMatch = sentence.match(/\b(go|buy|eat|see|watch|meet|have|make|play)\b/i);
    if (hasPastMarker && basePastVerbMatch && !/\bto\s+(go|buy|eat|see|watch|meet|have|make|play)\b/i.test(sentence)) {
      errors.push({
        segment: sentence,
        category: 'grammar',
        noteEn: `Check the verb "${basePastVerbMatch[0]}" in this sentence.`,
        noteKo: `이 문장의 동사 "${basePastVerbMatch[0]}" 형태를 확인해 보세요.`,
        questionEn: `What is the past form of "${basePastVerbMatch[0]}"?`,
        questionKo: `"${basePastVerbMatch[0]}"의 과거형은 어떻게 쓸까요?`,
      });
      continue;
    }

    // 3. Lowercase sentence start
    if (/^[a-z]/.test(sentence)) {
      errors.push({
        segment: sentence,
        category: 'spelling',
        noteEn: 'Check the first letter of this sentence.',
        noteKo: '문장의 첫 글자가 소문자로 시작했어요.',
        questionEn: 'Should a sentence start with a capital letter?',
        questionKo: '영어 문장의 첫 글자는 대문자로 써야 하지 않을까요?',
      });
      continue;
    }

    // 4. Missing end punctuation
    if (!/[.!?]$/.test(sentence)) {
      errors.push({
        segment: sentence,
        category: 'spelling',
        noteEn: 'Check the ending of this sentence.',
        noteKo: '문장 끝에 마침표(.)가 빠져 있어요.',
        questionEn: 'What punctuation goes at the end?',
        questionKo: '문장 마지막에 어떤 문장부호를 붙일까요?',
      });
    }
  }

  // 5. Check missing conjunctions if still no specific errors found
  const hasConnector = /\b(and|but|because|so|after)\b/i.test(text);
  if (errors.length === 0 && !hasConnector && sentences.length >= 1) {
    errors.push({
      segment: sentences[sentences.length - 1],
      category: 'meaning',
      noteEn: 'Try linking ideas with a conjunction.',
      noteKo: '문장과 생각을 접속사로 이어 주면 더 자연스러워요.',
      questionEn: 'Can you add "and", "but", or "because"?',
      questionKo: '"and", "but", "because" 같은 접속사를 넣어 볼까요?',
    });
  }

  if (errors.length === 0) {
    const fallbackSeg = pickHighlightSegment(text);
    if (fallbackSeg) {
      errors.push({
        segment: fallbackSeg,
        category: 'grammar',
        noteEn: 'I think this part needs a careful check.',
        noteKo: '제 생각에는 이 부분의 동사와 철자를 한 번 더 확인하면 좋겠어요.',
        questionEn: 'Can you check the verb and spelling here?',
        questionKo: '이 문장의 동사와 철자를 사전이나 교과서로 확인해 볼까요?',
      });
    }
  }

  return errors.slice(0, 5);
}

/**
 * Pre-built pedagogical fallback hints used when the AI service is unreachable,
 * marking all detected errors at once while preserving the student's writing.
 */
export function buildFallbackFeedback(
  text: string,
  hintLevel: number,
  mode: 'analyze' | 'verify'
): CoachFeedback {
  const errors = detectFallbackErrors(text, hintLevel);
  const primary = errors[0];
  const segment = primary?.segment || pickHighlightSegment(text);

  if (mode === 'verify') {
    return {
      highlightSegment: segment,
      errors,
      praiseEn: 'Good effort! You worked on your draft.',
      praiseKo: '열심히 수정했어요! 스스로 고쳐 본 점이 좋아요.',
      fixEn: primary?.noteEn || 'Check the highlighted parts carefully.',
      fixKo: primary?.noteKo || '강조된 부분들을 한 번 더 살펴보세요.',
      questionEn: primary?.questionEn || 'Do your verbs match the time words?',
      questionKo: primary?.questionKo || '시간을 나타내는 말과 동사의 시제가 서로 맞나요?',
      patternExampleEn: 'Yesterday, I ate pizza and felt happy.',
      patternExampleKo:
        '예시 패턴: "Yesterday, I ate pizza and felt happy." (과거 시간 말과 과거 동사를 함께 씁니다.)',
      issueCategory: primary?.category || 'grammar',
      isUncertain: true,
      resolved: false,
      usedFallback: true,
    };
  }

  return {
    highlightSegment: segment,
    errors,
    praiseEn: 'Nice story! Your ideas are clear. 😊',
    praiseKo: '멋진 글이에요! 전달하려는 생각이 잘 드러났어요. 😊',
    fixEn:
      errors.length > 1
        ? `Check the ${errors.length} highlighted parts below.`
        : primary?.noteEn || 'Look closely at the highlighted part.',
    fixKo:
      errors.length > 1
        ? `표시된 ${errors.length}곳의 오류를 한꺼번에 살펴보고 고쳐 보세요.`
        : primary?.noteKo || '강조된 부분을 자세히 살펴보세요.',
    questionEn: primary?.questionEn || 'What should you fix in these parts?',
    questionKo: primary?.questionKo || '표시된 부분에서 어떤 점을 고치면 좋을까요?',
    patternExampleEn: 'Yesterday, the movie was fun.',
    patternExampleKo:
      '예시 패턴: "Yesterday, the movie was fun." (과거 일에는 was/were나 과거 동사를 사용합니다.)',
    issueCategory: primary?.category || 'grammar',
    isUncertain: false,
    usedFallback: true,
  };
}
