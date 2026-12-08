/**
 * AI 智慧班次推薦模擬引擎
 * 還原 docs/09_API_Handbook.md 第 4.11 節：
 * - 模型：character n-gram + cosine 1-NN
 * - 五大意圖：fastest、earliest、latest、cheapest、most_seats
 * - 低相似度回傳 400 BAD_REQUEST
 * - 僅推薦尚有標準車廂空位之班次
 */

import type { AiCandidateTrip, AiIntent } from '../../types';

interface TrainingSample {
  intent: AiIntent;
  preferenceLabel: string;
  text: string;
}

const TRAINING_SAMPLES: TrainingSample[] = [
  // fastest
  { intent: 'fastest', preferenceLabel: '最快到達', text: '我想最快到達' },
  { intent: 'fastest', preferenceLabel: '最快到達', text: '車程最短最快的直達班次' },
  { intent: 'fastest', preferenceLabel: '最快到達', text: '越快越好省時間' },
  // earliest
  { intent: 'earliest', preferenceLabel: '最早出發', text: '最早出發' },
  { intent: 'earliest', preferenceLabel: '最早出發', text: '我想一大早最早班出發' },
  { intent: 'earliest', preferenceLabel: '最早出發', text: '上午最早的車次' },
  // latest
  { intent: 'latest', preferenceLabel: '最晚出發', text: '我想晚一點出發' },
  { intent: 'latest', preferenceLabel: '最晚出發', text: '最晚出發時間晚一點' },
  { intent: 'latest', preferenceLabel: '最晚出發', text: '下午或晚一點的班次' },
  // cheapest
  { intent: 'cheapest', preferenceLabel: '最低票價', text: '我想省錢' },
  { intent: 'cheapest', preferenceLabel: '最低票價', text: '最便宜票價最低的車' },
  { intent: 'cheapest', preferenceLabel: '最低票價', text: '預算有限找便宜' },
  // most_seats
  { intent: 'most_seats', preferenceLabel: '最多空位', text: '我希望有更多空位' },
  { intent: 'most_seats', preferenceLabel: '最多空位', text: '座位比較多空位最多的班次' },
  { intent: 'most_seats', preferenceLabel: '最多空位', text: '不想太擠想找空位多' },
];

/** 擷取 1-gram 與 2-gram 字元頻率向量 */
function toCharNgramVector(text: string): Map<string, number> {
  const cleaned = text.replace(/\s+/g, '').trim();
  const vec = new Map<string, number>();

  for (let i = 0; i < cleaned.length; i += 1) {
    const uni = cleaned[i];
    vec.set(uni, (vec.get(uni) ?? 0) + 1);
    if (i < cleaned.length - 1) {
      const bi = cleaned.slice(i, i + 2);
      vec.set(bi, (vec.get(bi) ?? 0) + 1.5);
    }
  }
  return vec;
}

/** 計算兩個稀疏向量之餘弦相似度 */
function cosineSimilarity(
  a: Map<string, number>,
  b: Map<string, number>
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [key, val] of a.entries()) {
    normA += val * val;
    const bVal = b.get(key);
    if (bVal !== undefined) {
      dot += val * bVal;
    }
  }
  for (const val of b.values()) {
    normB += val * val;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface AiClassificationResult {
  intent: AiIntent;
  preferenceLabel: string;
  similarity: number;
  matchedExample: string;
}

/** 相似度門檻（低於此值視為無法辨識，回傳 400） */
export const AI_SIMILARITY_THRESHOLD = 0.18;

export function classifyPreference(
  preferenceText: string
): AiClassificationResult | null {
  const inputVec = toCharNgramVector(preferenceText);
  if (inputVec.size === 0) return null;

  let best: AiClassificationResult | null = null;

  for (const sample of TRAINING_SAMPLES) {
    const sim = cosineSimilarity(inputVec, toCharNgramVector(sample.text));
    if (!best || sim > best.similarity) {
      best = {
        intent: sample.intent,
        preferenceLabel: sample.preferenceLabel,
        similarity: Number(sim.toFixed(4)),
        matchedExample: sample.text,
      };
    }
  }

  if (!best || best.similarity < AI_SIMILARITY_THRESHOLD) {
    return null;
  }

  return best;
}

/** 依 AI 意圖排序候選班次（完全遵循 09_API_Handbook.md 第 4.11 節排序規則） */
export function sortAiCandidates(
  candidates: AiCandidateTrip[],
  intent: AiIntent
): AiCandidateTrip[] {
  return [...candidates].sort((a, b) => {
    switch (intent) {
      case 'fastest':
        if (a.TravelMinutes !== b.TravelMinutes) {
          return a.TravelMinutes - b.TravelMinutes;
        }
        return a.DepartureTime.localeCompare(b.DepartureTime);
      case 'earliest':
        return a.DepartureTime.localeCompare(b.DepartureTime);
      case 'latest':
        return b.DepartureTime.localeCompare(a.DepartureTime);
      case 'cheapest': {
        const priceDiff = Number(a.StandardPrice) - Number(b.StandardPrice);
        if (priceDiff !== 0) return priceDiff;
        return a.DepartureTime.localeCompare(b.DepartureTime);
      }
      case 'most_seats':
        if (a.AvailableStandardSeats !== b.AvailableStandardSeats) {
          return b.AvailableStandardSeats - a.AvailableStandardSeats;
        }
        return a.DepartureTime.localeCompare(b.DepartureTime);
      default:
        return a.DepartureTime.localeCompare(b.DepartureTime);
    }
  });
}
