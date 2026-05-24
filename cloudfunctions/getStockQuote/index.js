var http = require('http');
var urlModule = require('url');

function httpGet(urlStr) {
  return new Promise(function(resolve, reject) {
    var parsed = urlModule.parse(urlStr);
    var options = {
      hostname: parsed.hostname,
      path: parsed.path,
      method: 'GET',
      timeout: 10000,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Referer': 'https://gu.qq.com/'
      }
    };

    var req = http.request(options, function(res) {
      var data = '';
      res.setEncoding('utf8');
      res.on('data', function(chunk) { data += chunk; });
      res.on('end', function() { resolve(data); });
    });

    req.on('error', function(err) { reject(err); });
    req.on('timeout', function() { req.destroy(); reject(new Error('timeout')); });
    req.end();
  });
}

function parseFloatSafe(str) {
  var num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

exports.main = async function(event) {
  var code = event.code;
  var market = event.market;
  var prefix = market === 'sh' ? 'sh' : 'sz';

  // 使用 utf8 端点避免乱码
  var url = 'http://qt.gtimg.cn/utf8/q=' + prefix + code;

  try {
    var body = await httpGet(url);
    console.log('返回:', body.substring(0, 500));

    var match = body.match(/"([^"]*)"/);
    if (!match) {
      return { ok: false, error: '解析失败: 无数据' };
    }

    var f = match[1].split('~');
    if (f.length < 45) {
      return { ok: false, error: '数据不完整, 字段数:' + f.length };
    }

    // 腾讯 qt.gtimg.cn 字段 (utf8 端点, 已实测验证):
    // f[1]=名称  f[3]=最新价  f[4]=昨收
    // f[32]=涨跌幅(%)  f[33]=最高  f[34]=最低
    // f[38]=量比  f[39]=市盈率(PE)  f[44]=总市值(亿)  f[45]=流通市值(亿)  f[46]=市净率(PB)

    var rawPrice = parseFloatSafe(f[3]);
    var changePct = parseFloatSafe(f[32]);
    var totalCapYi = parseFloatSafe(f[44]);   // 总市值(亿元)
    var circCapYi = parseFloatSafe(f[45]);     // 流通市值(亿元)
    var pe = parseFloatSafe(f[39]);
    var pb = parseFloatSafe(f[46]);

    // 市值转成元（统一单位）
    var totalCap = totalCapYi * 1e8;
    var circCap = circCapYi * 1e8;

    console.log('解析: 名称=' + f[1] + ' 价格=' + rawPrice + ' 涨幅=' + changePct +
      '% 总市值=' + totalCapYi + '亿 PE=' + pe + ' PB=' + pb);

    return {
      ok: true,
      data: {
        name: f[1] || '',
        price: rawPrice,
        changePct: changePct,
        marketCap: totalCap,
        circMarketCap: circCap,
        pe: pe > 0 ? pe : null,
        pb: pb > 0 ? pb : null
      }
    };
  } catch (err) {
    console.log('失败:', err.message);
    return { ok: false, error: err.message };
  }
};
