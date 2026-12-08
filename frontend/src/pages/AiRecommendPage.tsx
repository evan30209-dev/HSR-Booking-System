/**
 * 頁面 2：AI 智慧推薦頁（/ai-recommend）— 雙模式頁籤
 * - 頁籤一：1-NN 快速偏好推薦（GET /api/ai/recommend）
 * - 頁籤二：LLM 自然語言高鐵助理（POST /api/ai/chat）
 * 兩個面板皆保持掛載（以 hidden 切換），切換頁籤不會遺失已輸入內容與結果。
 */

import { Bot, Zap } from 'lucide-react';
import { useState } from 'react';
import { LlmChatPanel } from '../components/ai/LlmChatPanel';
import { QuickRecommendPanel } from '../components/ai/QuickRecommendPanel';

type AiTab = 'quick' | 'llm';

const TABS: Array<{ key: AiTab; label: string; icon: typeof Zap }> = [
  { key: 'quick', label: '1-NN 快速偏好推薦', icon: Zap },
  { key: 'llm', label: 'LLM 自然語言助理', icon: Bot },
];

export function AiRecommendPage() {
  const [tab, setTab] = useState<AiTab>('quick');

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="AI 推薦模式"
        className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1"
      >
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
              tab === key
                ? 'bg-white text-hsr-orange shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className={tab === 'quick' ? '' : 'hidden'}>
        <QuickRecommendPanel />
      </div>
      <div role="tabpanel" className={tab === 'llm' ? '' : 'hidden'}>
        <LlmChatPanel />
      </div>
    </div>
  );
}
