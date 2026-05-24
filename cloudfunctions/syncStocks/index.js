var http = require('http');

function httpGet(urlStr) {
  return new Promise(function(resolve, reject) {
    var parsed = require('url').parse(urlStr);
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
  var stocks = event.stocks;

  if (!stocks || stocks.length === 0) {
    return { ok: true, data: [] };
  }

  var codes = stocks.map(function(s) {
    var prefix = s.market === 'sh' ? 'sh' : 'sz';
    return prefix + s.code;
  }).join(',');

  var url = 'http://qt.gtimg.cn/utf8/q=' + codes;
  console.log('批量请求:', url);

  try {
    var body = await httpGet(url);
    var lines = body.split('\n');
    var results = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;

      var match = line.match(/"([^"]*)"/);
      if (!match) continue;

      var f = match[1].split('~');
      if (f.length < 45) continue;

      var code = f[2] || '';
      var market = code.charAt(0) === '6' ? 'sh' : 'sz';
      var totalCapYi = parseFloatSafe(f[44]);
      var circCapYi = parseFloatSafe(f[45]);
      var pe = parseFloatSafe(f[39]);
      var pb = parseFloatSafe(f[46]);

      results.push({
        code: code,
        market: market,
        name: f[1] || '',
        price: parseFloatSafe(f[3]),
        changePct: parseFloatSafe(f[32]),
        marketCap: totalCapYi * 1e8,
        circMarketCap: circCapYi * 1e8,
        pe: pe > 0 ? pe : null,
        pb: pb > 0 ? pb : null
      });
    }

    console.log('批量成功:', results.length, '只');
    return { ok: true, data: results };
  } catch (err) {
    console.log('批量失败:', err.message);
    return { ok: false, error: err.message };
  }
};
