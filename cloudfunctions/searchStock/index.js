const https = require('https');
const urlModule = require('url');

function httpGet(urlStr) {
  return new Promise((resolve, reject) => {
    var parsed = urlModule.parse(urlStr);
    var options = {
      hostname: parsed.hostname,
      path: parsed.path,
      method: 'GET',
      timeout: 10000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://www.eastmoney.com/',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9'
      }
    };

    var req = https.request(options, function(res) {
      var data = '';
      res.on('data', function(chunk) { data += chunk; });
      res.on('end', function() {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('JSON解析失败: ' + data.substring(0, 200)));
        }
      });
    });

    req.on('error', function(err) {
      reject(new Error('请求错误: ' + err.message));
    });

    req.on('timeout', function() {
      req.destroy();
      reject(new Error('请求超时(10s)'));
    });

    req.end();
  });
}

exports.main = async function(event) {
  var keyword = event.keyword;

  if (!keyword || keyword.trim().length === 0) {
    return { ok: true, data: [] };
  }

  var url = 'https://searchapi.eastmoney.com/api/suggest/get?input=' +
    encodeURIComponent(keyword.trim()) +
    '&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=20';

  console.log('请求URL:', url);

  try {
    var result = await httpGet(url);
    console.log('API返回:', JSON.stringify(result).substring(0, 500));

    if (!result || !result.QuotationCodeTable || !result.QuotationCodeTable.Data) {
      return { ok: true, data: [] };
    }

    var stocks = result.QuotationCodeTable.Data
      .filter(function(item) { return item.Classify === 'AStock'; })
      .map(function(item) {
        var code = item.Code;
        var mktNum = item.MktNum;
        var market = mktNum === '1' ? 'sh' : 'sz';

        return {
          code: code,
          market: market,
          name: item.Name,
          fullCode: mktNum + '.' + code
        };
      });

    return { ok: true, data: stocks };
  } catch (err) {
    console.error('请求失败:', err.message);
    return { ok: false, error: err.message };
  }
};
