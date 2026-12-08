/**
 * 介面顯示格式化工具（繁體中文）
 * 注意：此處僅供畫面呈現使用，送往 API 的票價、日期與車次欄位仍維持原始格式。
 */

/**
 * 從 ISO 時間字串（如 "2026-12-06T08:17:00"）擷取 HH:mm
 */
export function formatTime(isoDateTime: string): string {
  if (!isoDateTime) return '--:--';
  const timePart = isoDateTime.includes('T')
    ? isoDateTime.split('T')[1]
    : isoDateTime;
  return timePart.slice(0, 5);
}

/**
 * 格式化完整日期時間（YYYY-MM-DD HH:mm）
 */
export function formatDateTime(isoDateTime: string): string {
  if (!isoDateTime) return '-';
  if (isoDateTime.includes('T')) {
    const [date, time] = isoDateTime.split('T');
    return `${date} ${time.slice(0, 5)}`;
  }
  return isoDateTime;
}

/**
 * 格式化行車時間（例如 73 -> "1 小時 13 分鐘"）
 */
export function formatTravelMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours <= 0) return `${mins} 分鐘`;
  if (mins === 0) return `${hours} 小時`;
  return `${hours} 小時 ${mins} 分鐘`;
}

/**
 * 將後端十進位票價字串（例如 "500.00"）格式化為畫面顯示文字（例如 "NT$ 500"）
 */
export function formatPrice(priceStr: string): string {
  const num = Number(priceStr);
  if (Number.isNaN(num)) return `NT$ ${priceStr}`;
  const isInteger = Number.isInteger(num);
  return `NT$ ${num.toLocaleString('zh-TW', {
    minimumFractionDigits: isInteger ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * 格式化 AI 相似度分數為百分比顯示（僅供辨識度參考，非模型準確率）
 */
export function formatSimilarity(similarity: number): string {
  return `${Math.round(similarity * 100)}%`;
}
