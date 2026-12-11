// AI 평가 서비스 (Google Gemini API 사용)
import { GameCard, TeamAnswer, AIEvaluationResult } from '../types';

// 보안: VITE_ 로 시작하는 환경변수는 브라우저 번들에 그대로 노출되므로 Gemini 키에 쓰지 않습니다.
// AI 평가를 다시 켜려면 서버 함수(프록시)에서만 GEMINI_API_KEY 를 읽도록 구성하세요. (키가 없으면 아래 기본 평가 로직이 동작합니다)
const GEMINI_API_KEY: string = '';
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent';

interface GeminiResponse {
  candidates: Array<{
    content: {
      parts: Array<{
        text: string;
      }>;
    };
  }>;
}

// AI 평가 프롬프트 생성 (개선된 버전: 상황 맞춤 분석 + 차등 점수 부여)
function createReasoningPrompt(card: GameCard, answer: TeamAnswer, teamIndex: number): string {
  const selectedChoice = card.choices.find(c => c.id === answer.choiceId);
  const choiceText = selectedChoice?.text || '';
  const choiceBaseScore = selectedChoice?.score ?? 80;

  // 선택지별 점수 정보 포함
  const choicesWithScores = card.choices.map(c =>
    `${c.id}. ${c.text}${c.score ? ` [기본점수: ${c.score}점]` : ''}`
  ).join('\n');

  return `당신은 기업 교육 전문가이자 공정한 평가자입니다.
주어진 직장 상황에 대해 참가자의 선택과 그 이유를 심층 분석하여 점수를 부여해야 합니다.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📋 상황 설명
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${card.situation}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔢 선택지 (기본점수는 해당 선택의 적절성을 반영)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${choicesWithScores}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
✅ 참가자의 선택
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
선택한 답: ${answer.choiceId}. ${choiceText}
선택지 기본 점수: ${choiceBaseScore}점

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
💭 참가자가 작성한 선택 이유
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"${answer.reasoning}"

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 평가 기준 (매우 중요!)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

**핵심 평가 원칙 (가산점 기준):**

1. **조직 협업과 화합 중시 (+5~+10점)**
   - 팀워크, 협업, 소통을 강조하는 이유
   - 동료나 조직 전체를 배려하는 관점
   - "함께", "우리", "팀" 등의 표현 사용

2. **모범적 팔로워십 (+5~+10점)**
   - 상사나 조직의 방침을 존중하면서도 건설적 의견 제시
   - 주어진 역할 내에서 최선을 다하려는 태도
   - 조직의 목표와 개인의 역할을 잘 이해

3. **구체적이고 논리적인 근거 (+3~+7점)**
   - 추상적이지 않고 구체적인 실행 방안 제시
   - 상황의 맥락을 정확히 파악한 분석
   - 단순한 감정이 아닌 논리적 설명

4. **감점 요소 (-5~-10점)**
   - 지나친 개인주의적 관점
   - 조직이나 동료를 무시하는 태도
   - 피상적이거나 근거 없는 이유

**이유 점수 (reasoningScore) 세부 기준:**
- 95-100점: 조직 협업 + 팔로워십 + 구체적 근거 모두 우수
- 88-94점: 위 요소 중 2가지 이상 우수
- 80-87점: 기본적으로 합리적이나 깊이 부족
- 72-79점: 일부 요소만 충족, 개선 필요
- 65-71점: 피상적이거나 조직 관점 부족
- 60-64점: 근거 부실하거나 부적절한 관점

**⚠️ 중요: 각 참가자마다 다른 점수를 부여하세요. 같은 선택이라도 이유의 질에 따라 점수 차이를 두세요. 팀 인덱스 ${teamIndex}을 고려하여 미세한 차이라도 점수를 구분하세요.**

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📝 응답 형식 (JSON)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

다음 JSON 형식으로만 응답하세요:

{
  "situationAnalysis": "이 상황에서 핵심적으로 고려해야 할 점이 무엇인지 1-2문장으로 설명",
  "choiceEvaluation": "참가자가 선택한 답변이 이 상황에 얼마나 적절한지 1-2문장으로 평가",
  "reasoningEvaluation": "참가자가 작성한 이유가 얼마나 논리적이고 깊이있는지 1-2문장으로 평가",
  "reasoningScore": 60-100 사이의 정수 (위의 세부 기준에 따라 차등 부여),
  "collaborationBonus": 조직 협업/화합 관련 내용에 대한 가산점 (0-10),
  "followershipBonus": 모범적 팔로워십 관련 내용에 대한 가산점 (0-10),
  "summary": "이 참가자에게 해주고 싶은 총평 (상황과 선택에 맞춤으로 2-3문장)",
  "modelAnswer": "이 상황에서 가장 이상적인 대응과 그 이유를 구체적으로 2-3문장으로",
  "metrics": {
    "resource": -5에서 +5 사이 정수,
    "energy": -5에서 +5 사이 정수,
    "trust": -5에서 +5 사이 정수,
    "competency": -5에서 +5 사이 정수,
    "insight": -5에서 +5 사이 정수
  }
}

**지표 설명:**
- resource: 업무 자원(시간, 비용 등)에 미치는 영향
- energy: 개인 에너지/스트레스에 미치는 영향
- trust: 조직 내 신뢰/평판에 미치는 영향
- competency: 역량 발휘/성장 가능성
- insight: 상황 파악력/판단력

JSON만 응답하세요. 다른 텍스트는 포함하지 마세요.`;
}

// 선택지 기본 점수 가져오기 (score가 없으면 기본값 80)
function getChoiceBaseScore(card: GameCard, choiceId: string): number {
  const choice = card.choices.find(c => c.id === choiceId);
  return choice?.score ?? 80;
}

// AI 평가 실행 (기본점수 + 이유 가산점)
export async function evaluateAnswer(
  card: GameCard,
  answer: TeamAnswer,
  teamIndex: number = 0
): Promise<AIEvaluationResult> {
  // 선택지 기본 점수
  const baseScore = getChoiceBaseScore(card, answer.choiceId);

  // API 키가 없으면 더미 결과 반환
  if (!GEMINI_API_KEY) {
    console.warn('Gemini API 키가 설정되지 않았습니다. 더미 결과를 반환합니다.');
    return createDummyResult(answer.teamId, baseScore, answer.choiceId, card, teamIndex);
  }

  console.log('AI 평가 시작 - API 키 존재:', !!GEMINI_API_KEY);

  try {
    const prompt = createReasoningPrompt(card, answer, teamIndex);
    const apiUrl = `${GEMINI_API_URL}?key=${GEMINI_API_KEY}`;

    console.log('API 호출 URL:', GEMINI_API_URL);
    console.log('요청 팀:', answer.teamId, '선택:', answer.choiceId);

    const requestBody = {
      contents: [{
        parts: [{ text: prompt }]
      }],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1500,
      }
    };

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody)
    });

    console.log('API 응답 상태:', response.status, response.statusText);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('API 오류 응답:', errorText);
      console.error('요청 본문 (디버깅):', JSON.stringify(requestBody, null, 2).slice(0, 500));
      throw new Error(`Gemini API 오류: ${response.status} - ${response.statusText}`);
    }

    const data: GeminiResponse = await response.json();
    console.log('Gemini 응답 데이터:', JSON.stringify(data).slice(0, 300) + '...');

    const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

    if (!textResponse) {
      console.error('Gemini 응답이 비어있습니다. 전체 응답:', JSON.stringify(data));
      throw new Error('Gemini 응답이 비어있습니다.');
    }

    console.log('Gemini 텍스트 응답:', textResponse.slice(0, 200) + '...');

    // JSON 파싱
    const jsonMatch = textResponse.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('JSON 형식을 찾을 수 없습니다. 원본 응답:', textResponse);
      throw new Error('JSON 응답을 찾을 수 없습니다.');
    }

    const parsed = JSON.parse(jsonMatch[0]);
    console.log('파싱된 평가 결과:', { reasoningScore: parsed.reasoningScore, metrics: parsed.metrics });
    const reasoningScore = Math.min(100, Math.max(60, Number(parsed.reasoningScore) || 70));

    // 최종 점수 = 선택지 점수 + 이유 가산점 (평균)
    const finalScore = Math.round((baseScore + reasoningScore) / 2);

    // 지표 값 추출 (기본값 0)
    const metrics = parsed.metrics || {};
    const resource = Math.min(5, Math.max(-5, Number(metrics.resource) || 0));
    const energy = Math.min(5, Math.max(-5, Number(metrics.energy) || 0));
    const trust = Math.min(5, Math.max(-5, Number(metrics.trust) || 0));
    const competency = Math.min(5, Math.max(-5, Number(metrics.competency) || 0));
    const insight = Math.min(5, Math.max(-5, Number(metrics.insight) || 0));

    // 새로운 형식의 상세 피드백 구성 (상황 맞춤 분석 포함)
    const situationAnalysis = parsed.situationAnalysis || '';
    const choiceEvaluation = parsed.choiceEvaluation || '';
    const reasoningEvaluation = parsed.reasoningEvaluation || '';

    const detailedFeedback = `[상황분석]
${situationAnalysis}

[선택평가]
${choiceEvaluation}

[이유평가]
${reasoningEvaluation}

[총평]
${parsed.summary || '전반적으로 적절한 대응입니다.'}

[모범답안]
${parsed.modelAnswer || '상황에 따라 유연하게 대처하는 것이 좋습니다.'}

[METRICS]
RESOURCE:${resource >= 0 ? '+' : ''}${resource}|ENERGY:${energy >= 0 ? '+' : ''}${energy}|TRUST:${trust >= 0 ? '+' : ''}${trust}|COMPETENCY:${competency >= 0 ? '+' : ''}${competency}|INSIGHT:${insight >= 0 ? '+' : ''}${insight}

[SCORES]
선택:${baseScore}|이유:${reasoningScore}|총점:${finalScore}`;

    return {
      teamId: answer.teamId,
      score: finalScore,
      feedback: detailedFeedback,
      evaluatedAt: Date.now()
    };

  } catch (error) {
    console.error('AI 평가 오류:', error);
    return createDummyResult(answer.teamId, baseScore, answer.choiceId, card, teamIndex);
  }
}

// 여러 팀 답변 동시 평가 (동점 방지 로직 포함)
export async function evaluateAllAnswers(
  card: GameCard,
  answers: TeamAnswer[]
): Promise<AIEvaluationResult[]> {
  // 각 팀별로 인덱스를 전달하여 평가
  const evaluations = await Promise.all(
    answers.map((answer, index) => evaluateAnswer(card, answer, index))
  );

  // 동점 방지: 같은 점수가 있으면 미세 조정
  const adjustedEvaluations = preventTieScores(evaluations, answers);

  return adjustedEvaluations;
}

// 동점 방지 함수: 같은 점수가 있으면 이유의 질에 따라 차등 부여
function preventTieScores(
  evaluations: AIEvaluationResult[],
  answers: TeamAnswer[]
): AIEvaluationResult[] {
  // 점수별로 그룹화
  const scoreGroups = new Map<number, AIEvaluationResult[]>();
  evaluations.forEach(ev => {
    const group = scoreGroups.get(ev.score) || [];
    group.push(ev);
    scoreGroups.set(ev.score, group);
  });

  // 동점인 그룹이 있으면 조정
  const adjusted = [...evaluations];
  scoreGroups.forEach((group, score) => {
    if (group.length > 1) {
      // 동점인 팀들을 이유의 질에 따라 정렬하고 점수 조정
      const sortedGroup = [...group].sort((a, b) => {
        const answerA = answers.find(ans => ans.teamId === a.teamId);
        const answerB = answers.find(ans => ans.teamId === b.teamId);

        // 이유의 품질 점수 계산
        const qualityA = calculateReasoningQuality(answerA?.reasoning || '');
        const qualityB = calculateReasoningQuality(answerB?.reasoning || '');

        return qualityB - qualityA; // 높은 점수 순
      });

      // 순위에 따라 점수 조정 (1점씩 차이)
      sortedGroup.forEach((ev, idx) => {
        const adjustedIdx = adjusted.findIndex(e => e.teamId === ev.teamId);
        if (adjustedIdx !== -1) {
          // 가장 높은 품질은 +1, 그 다음은 0, 그 다음은 -1...
          const adjustment = 1 - idx;
          adjusted[adjustedIdx] = {
            ...adjusted[adjustedIdx],
            score: Math.min(100, Math.max(60, score + adjustment))
          };
        }
      });
    }
  });

  // 최종 확인: 여전히 동점이 있으면 강제로 1점씩 차이 부여
  const finalScores = new Set<number>();
  adjusted.sort((a, b) => b.score - a.score);

  return adjusted.map((ev, idx) => {
    let newScore = ev.score;
    // 이미 사용된 점수면 1점 낮추기
    while (finalScores.has(newScore) && newScore > 60) {
      newScore--;
    }
    finalScores.add(newScore);
    return { ...ev, score: newScore };
  });
}

// 이유의 품질 점수 계산 (협업, 팔로워십, 구체성 등)
function calculateReasoningQuality(reasoning: string): number {
  let quality = 0;

  // 협업/화합 키워드 (높은 가중치)
  const collaborationKeywords = ['협업', '팀워크', '함께', '우리', '팀', '소통', '화합', '배려', '존중', '동료'];
  collaborationKeywords.forEach(kw => {
    if (reasoning.includes(kw)) quality += 3;
  });

  // 팔로워십 키워드 (높은 가중치)
  const followershipKeywords = ['팔로워', '상사', '조직', '역할', '책임', '지시', '보고', '존중', '신뢰'];
  followershipKeywords.forEach(kw => {
    if (reasoning.includes(kw)) quality += 3;
  });

  // 구체성/논리성 키워드
  const logicKeywords = ['구체적', '논리적', '분석', '근거', '합리적', '타당', '적절', '효율', '효과', '방안', '실행'];
  logicKeywords.forEach(kw => {
    if (reasoning.includes(kw)) quality += 2;
  });

  // 이유 길이 가산점 (최대 10점)
  quality += Math.min(10, Math.floor(reasoning.length / 20));

  return quality;
}

// 더미 결과 생성 (API 키가 없거나 오류 시) - teamIndex로 차등 점수 부여
function createDummyResult(teamId: string, baseScore: number, choiceId: string, card?: GameCard, teamIndex: number = 0): AIEvaluationResult {
  // teamIndex를 활용하여 고유한 점수 생성 (동점 방지)
  const baseReasoningScore = 75 + Math.floor(Math.random() * 20); // 75-94점
  const indexAdjustment = (teamIndex % 5) * 2; // 0, 2, 4, 6, 8
  const reasoningScore = Math.min(100, Math.max(60, baseReasoningScore - indexAdjustment + Math.floor(Math.random() * 3)));
  const finalScore = Math.round((baseScore + reasoningScore) / 2);

  // 랜덤 지표 생성
  const randomMetric = () => Math.floor(Math.random() * 11) - 5; // -5 to +5
  const resource = randomMetric();
  const energy = randomMetric();
  const trust = randomMetric();
  const competency = randomMetric();
  const insight = randomMetric();

  const choiceText = card?.choices.find(c => c.id === choiceId)?.text || '';

  // 선택지별 피드백 템플릿
  const feedbackTemplates: Record<string, { strength: string; risk: string; summary: string; modelAnswer: string }> = {
    'A': {
      strength: '자신의 한계를 객관적으로 파악하여 무리한 시도로 인한 업무 사고를 방지하고, 자료 보완을 통해 실질적인 지원에 집중함으로써 팀의 전체적인 성과를 보호했습니다.',
      risk: '결정적인 순간에 전면에 나서지 않음으로써 상사나 동료들에게 도전 정신이 부족하다는 인상을 줄 수 있으며, 본인의 역량을 크게 도약시킬 수 있는 \'주인공\'의 기회를 다른 사람에게 양보하게 되었습니다.',
      summary: '리스크 관리 차원에서는 합리적인 선택일 수 있으나, 커리어 성장의 관점에서는 두려움을 극복하고 한계를 깨뜨릴 기회를 놓친 아쉬운 결정입니다.',
      modelAnswer: '"내용은 제가 가장 잘 아는 만큼, 부족하더라도 제가 직접 발표하겠습니다. 대신 발표 경험이 많은 선배님께 리허설 피드백을 부탁드려 완성도를 높이고 싶습니다."라고 말하며 기회를 잡는 것이 가장 효과적입니다.'
    },
    'B': {
      strength: '적극적으로 의견을 제시하고 상황을 해결하려는 주도적인 자세가 돋보입니다. 책임감 있는 태도로 조직에 기여하려는 의지를 보여주었습니다.',
      risk: '독단적인 결정이 될 수 있어 팀원들의 반발을 살 수 있으며, 모든 상황을 혼자 감당하려다 번아웃이 올 수 있습니다.',
      summary: '리더십을 발휘하려는 좋은 시도이나, 팀원들과의 협의 과정을 더 강화하면 더욱 효과적인 결과를 얻을 수 있습니다.',
      modelAnswer: '"제가 이 부분을 담당하되, 팀원들의 의견을 먼저 듣고 함께 방향을 정한 후 진행하겠습니다."라고 말하며 협업적 리더십을 보여주는 것이 좋습니다.'
    },
    'C': {
      strength: '팀워크를 중시하고 다양한 의견을 존중하는 협업적 자세가 좋습니다. 함께 문제를 해결하려는 접근이 조직 문화에 긍정적입니다.',
      risk: '결정을 미루거나 책임을 분산시키는 것으로 보일 수 있어, 리더십 발휘 기회를 놓칠 수 있습니다.',
      summary: '협업은 중요하지만, 때로는 명확한 의사결정과 책임을 지는 모습도 필요합니다. 상황에 맞는 균형이 중요합니다.',
      modelAnswer: '"우선 제 의견을 말씀드리면, 이렇게 진행하면 좋겠습니다. 다만 팀원들의 의견도 들어보고 최종 결정하겠습니다."라고 말하며 주도성과 협업을 균형있게 보여주세요.'
    }
  };

  const template = feedbackTemplates[choiceId] || feedbackTemplates['A'];

  const detailedFeedback = `[장점]
${template.strength}

[리스크]
${template.risk}

[총평]
${template.summary}

[모범답안]
${template.modelAnswer}

[METRICS]
RESOURCE:${resource >= 0 ? '+' : ''}${resource}|ENERGY:${energy >= 0 ? '+' : ''}${energy}|TRUST:${trust >= 0 ? '+' : ''}${trust}|COMPETENCY:${competency >= 0 ? '+' : ''}${competency}|INSIGHT:${insight >= 0 ? '+' : ''}${insight}

[SCORES]
선택:${baseScore}|이유:${reasoningScore}|총점:${finalScore}`;

  return {
    teamId,
    score: finalScore,
    feedback: detailedFeedback,
    evaluatedAt: Date.now()
  };
}

// 승자 결정 (가장 높은 점수)
export function determineWinner(results: AIEvaluationResult[]): AIEvaluationResult | null {
  if (results.length === 0) return null;

  return results.reduce((highest, current) =>
    current.score > highest.score ? current : highest
  );
}
