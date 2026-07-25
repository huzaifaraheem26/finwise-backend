/**
 * predictionService.js
 * --------------------
 * Lightweight spending prediction — no heavy ML dependency required.
 *
 * Approach: group a user's expense transactions by calendar month, then use a
 * Simple Moving Average (SMA) over the last N complete months to predict next
 * month's total spending. We also compute a linear-trend estimate and blend
 * the two, which behaves better than a flat average when spending is rising or
 * falling steadily. This is intentionally transparent and explainable — ideal
 * for an FYP viva where you may be asked to justify the algorithm.
 */

/**
 * Build a { 'YYYY-MM': total } map of expense totals per month.
 * @param {Array<{amount:number,date:Date|string,type:string}>} transactions
 */
function monthlyExpenseTotals(transactions) {
  const totals = {};
  transactions.forEach((t) => {
    if (t.type !== 'expense') return;
    const d = t.date instanceof Date ? t.date : new Date(t.date);
    if (Number.isNaN(d.getTime())) return;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    totals[key] = (totals[key] || 0) + Number(t.amount || 0);
  });
  return totals;
}

/**
 * Least-squares slope/intercept for points (0,y0),(1,y1),...
 * Returns { slope, intercept }.
 */
function linearFit(values) {
  const n = values.length;
  if (n === 0) return { slope: 0, intercept: 0 };
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n };
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { slope, intercept };
}

/**
 * Predict next month's spending.
 * @param {Array} transactions  All of a user's transactions.
 * @param {number} window       How many recent months to consider (default 6).
 * @returns {{
 *   prediction:number, method:string, monthsUsed:number,
 *   movingAverage:number, trendEstimate:number, history:Array<{month:string,total:number}>
 * }}
 */
function predictNextMonth(transactions, window = 6) {
  const totalsMap = monthlyExpenseTotals(transactions);
  const months = Object.keys(totalsMap).sort(); // chronological
  const history = months.map((m) => ({ month: m, total: Math.round(totalsMap[m] * 100) / 100 }));

  if (history.length === 0) {
    return {
      prediction: 0,
      method: 'insufficient-data',
      monthsUsed: 0,
      movingAverage: 0,
      trendEstimate: 0,
      history,
    };
  }

  // Use the last `window` months (or all we have).
  const recent = history.slice(-window).map((h) => h.total);
  const movingAverage = recent.reduce((a, b) => a + b, 0) / recent.length;

  // Linear trend projection for the next index.
  const { slope, intercept } = linearFit(recent);
  const trendEstimate = Math.max(0, slope * recent.length + intercept);

  // With only 1-2 data points a trend is meaningless; fall back to the average.
  let prediction;
  let method;
  if (recent.length < 3) {
    prediction = movingAverage;
    method = 'moving-average';
  } else {
    // Blend: 60% moving average (stability) + 40% trend (responsiveness).
    prediction = movingAverage * 0.6 + trendEstimate * 0.4;
    method = 'sma-trend-blend';
  }

  return {
    prediction: Math.round(prediction * 100) / 100,
    method,
    monthsUsed: recent.length,
    movingAverage: Math.round(movingAverage * 100) / 100,
    trendEstimate: Math.round(trendEstimate * 100) / 100,
    history,
  };
}

module.exports = { predictNextMonth, monthlyExpenseTotals };
