var db = wx.cloud.database();
var _ = db.command;
var LEVELS = ['S', 'A', 'B', 'C'];

Page({
  data: {
    groups: { S: [], A: [], B: [], C: [] },
    counts: { S: 0, A: 0, B: 0, C: 0 },
    openLevel: '',
    totalCount: 0
  },

  onShow: function() {
    this.loadGroups();
  },

  loadGroups: async function() {
    try {
      var res = await db.collection('stocks')
        .where({ deleted: _.neq(true) })
        .get();

      var stocks = res.data || [];
      var groups = { S: [], A: [], B: [], C: [] };
      var counts = { S: 0, A: 0, B: 0, C: 0 };
      var totalCount = 0;

      stocks.forEach(function(s) {
        var rating = s.rating || '';
        if (rating && groups[rating]) {
          groups[rating].push(Object.assign({}, s, { quote: null }));
          counts[rating]++;
          totalCount++;
        }
      });

      this.setData({ groups: groups, counts: counts, totalCount: totalCount });

      // 异步加载行情
      this.loadQuotes(groups);
    } catch (err) {
      console.error('加载分组失败:', err);
    }
  },

  loadQuotes: async function(groups) {
    var allStocks = [];
    LEVELS.forEach(function(level) {
      allStocks = allStocks.concat(groups[level]);
    });

    if (allStocks.length === 0) return;

    var stockParams = allStocks.map(function(s) {
      return { market: s.market, code: s.code };
    });

    try {
      var qRes = await wx.cloud.callFunction({
        name: 'syncStocks',
        data: { stocks: stockParams }
      });

      if (qRes.result.ok && qRes.result.data) {
        var quoteMap = {};
        qRes.result.data.forEach(function(q) { quoteMap[q.code] = q; });

        var newGroups = this.data.groups;
        LEVELS.forEach(function(level) {
          newGroups[level] = newGroups[level].map(function(s) {
            var quote = quoteMap[s.code] || null;
            var item = Object.assign({}, s, { quote: quote });
            if (s.expectedMarketCap && s.expectedMarketCap > 0 && quote && quote.marketCap) {
              var rate = (quote.marketCap / 1e8 / s.expectedMarketCap) * 100;
              item.completionDisplay = rate.toFixed(1);
            }
            return item;
          });
        });

        this.setData({ groups: newGroups });
      }
    } catch (err) {
      console.error('分组行情失败:', err);
    }
  },

  toggleGroup: function(e) {
    var level = e.currentTarget.dataset.level;
    this.setData({
      openLevel: this.data.openLevel === level ? '' : level
    });
  },

  goDetail: function(e) {
    var id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/detail?stockId=' + id });
  }
});
