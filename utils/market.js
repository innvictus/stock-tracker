/**
 * 根据6位股票代码判断沪深市场
 * @param {string} code - 6位股票代码
 * @returns {{ market: string, emCode: string }}
 */
function detectMarket(code) {
  var first = code.charAt(0);
  if (first === '6') {
    return { market: 'sh', emCode: '1' };
  }
  if (['0', '2', '3'].indexOf(first) !== -1) {
    return { market: 'sz', emCode: '0' };
  }
  throw new Error('不支持的股票代码前缀: ' + first);
}

/**
 * 构建东方财富 secid
 * @param {string} code - 6位股票代码
 * @returns {string} 如 "1.600519"
 */
function buildSecid(code) {
  var info = detectMarket(code);
  return info.emCode + '.' + code;
}

/**
 * 将原始价格归一化（东方财富API可能返回分化后的值）
 * @param {number} raw - 原始价格
 * @returns {number}
 */
function normalizePrice(raw) {
  if (Number.isInteger(raw) && Math.abs(raw) > 1000) {
    return raw / 100;
  }
  return raw;
}

module.exports = {
  detectMarket: detectMarket,
  buildSecid: buildSecid,
  normalizePrice: normalizePrice
};
