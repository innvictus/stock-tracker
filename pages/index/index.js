var db = wx.cloud.database();
var _ = db.command;
var DELETE_WIDTH = 120; // 删除按钮宽度(rpx)

Page({
  data: {
    stocks: [],
    loading: true
  },

  onShow: function() {
    this.loadStocks();
  },

  onPullDownRefresh: function() {
    var that = this;
    this.loadStocks().then(function() {
      wx.stopPullDownRefresh();
    });
  },

  loadStocks: async function() {
    this.setData({ loading: true });

    try {
      var res = await db.collection('stocks')
        .where({ deleted: _.neq(true) })
        .get();

      var stocks = res.data || [];

      if (stocks.length === 0) {
        this.setData({ stocks: [], loading: false });
        return;
      }

      // 批量获取行情
      var stockParams = stocks.map(function(s) {
        return { market: s.market, code: s.code };
      });
      var quotes = {};

      try {
        var qRes = await wx.cloud.callFunction({
          name: 'syncStocks',
          data: { stocks: stockParams }
        });
        if (qRes.result.ok && qRes.result.data) {
          qRes.result.data.forEach(function(q) { quotes[q.code] = q; });
        }
      } catch (err) {
        console.error('行情失败:', err);
      }

      // 合并数据并计算
      stocks = stocks.map(function(s) {
        var quote = quotes[s.code] || null;
        var item = Object.assign({}, s, {
          quote: quote,
          swiped: false,
          translateX: 0,
          transitioning: false
        });

        if (s.expectedMarketCap && s.expectedMarketCap > 0 && quote && quote.marketCap) {
          var currentCapYi = quote.marketCap / 1e8;
          var rate = (currentCapYi / s.expectedMarketCap) * 100;
          var gapYi = s.expectedMarketCap - currentCapYi;

          item.currentCapYi = currentCapYi.toFixed(1);
          item.completionRate = rate;
          item.completionDisplay = rate.toFixed(1);
          item.cappedPercent = Math.min(rate, 100);
          item.gapYi = gapYi.toFixed(1);
          item.gapAbsYi = Math.abs(gapYi).toFixed(1);
        }

        return item;
      });

      // 排序：有预期差的按完成率从高到低
      stocks.sort(function(a, b) {
        var rateA = a.completionRate != null ? a.completionRate : -1;
        var rateB = b.completionRate != null ? b.completionRate : -1;
        return rateB - rateA;
      });

      this.setData({ stocks: stocks, loading: false });
    } catch (err) {
      console.error('加载失败:', err);
      this.setData({ loading: false });
    }
  },

  // ---- 左滑删除 ----
  onTouchStart: function(e) {
    var index = e.currentTarget.dataset.index;
    // 先收回其他展开的
    var stocks = this.data.stocks;
    var changed = false;
    for (var i = 0; i < stocks.length; i++) {
      if (i !== index && stocks[i].swiped) {
        stocks[i].swiped = false;
        stocks[i].translateX = 0;
        stocks[i].transitioning = true;
        changed = true;
      }
    }
    if (changed) this.setData({ stocks: stocks });

    this._touch = {
      startX: e.touches[0].clientX,
      startY: e.touches[0].clientY,
      moved: false,
      index: index
    };
  },

  onTouchMove: function(e) {
    var t = this._touch;
    if (!t) return;

    var dx = e.touches[0].clientX - t.startX;
    var dy = e.touches[0].clientY - t.startY;

    // 竖向滑动则不处理
    if (!t.moved && Math.abs(dy) > Math.abs(dx)) return;
    t.moved = true;

    var index = t.index;
    var stocks = this.data.stocks;
    var currentTx = stocks[index].translateX || 0;

    // 只允许左滑（负方向），限制最大滑动距离
    var newTx = Math.max(-DELETE_WIDTH, Math.min(0, dx + (stocks[index].swiped ? -DELETE_WIDTH : 0)));

    // 如果当前没展开且想右滑，阻止
    if (!stocks[index].swiped && newTx > 0) newTx = 0;

    stocks[index].translateX = newTx;
    stocks[index].transitioning = false;
    this.setData({ stocks: stocks });
  },

  onTouchEnd: function(e) {
    var t = this._touch;
    if (!t || !t.moved) return;
    this._touch = null;

    var index = t.index;
    var stocks = this.data.stocks;
    var tx = stocks[index].translateX || 0;

    // 滑动过半则展开，否则收回
    stocks[index].swiped = tx < -DELETE_WIDTH / 2;
    stocks[index].translateX = stocks[index].swiped ? -DELETE_WIDTH : 0;
    stocks[index].transitioning = true;
    this.setData({ stocks: stocks });
  },

  confirmDelete: function(e) {
    var index = e.currentTarget.dataset.index;
    var stock = this.data.stocks[index];
    var that = this;

    wx.showModal({
      title: '确认删除',
      content: '删除 ' + stock.name + '？\n备忘数据将保留在服务器。',
      confirmColor: '#e83939',
      success: async function(res) {
        if (!res.confirm) {
          // 取消，收回
          var stocks = that.data.stocks;
          stocks[index].swiped = false;
          stocks[index].translateX = 0;
          stocks[index].transitioning = true;
          that.setData({ stocks: stocks });
          return;
        }
        try {
          // 软删除
          await db.collection('stocks').doc(stock._id).update({
            data: { deleted: true }
          });
          wx.showToast({ title: '已删除', icon: 'success' });
          that.loadStocks();
        } catch (err) {
          wx.showToast({ title: '删除失败', icon: 'none' });
        }
      }
    });
  },

  goAdd: function() {
    wx.navigateTo({ url: '/pages/add/add' });
  },

  // ---- 导航 ----
  goDetail: function(e) {
    var index = e.currentTarget.dataset.index;
    var stocks = this.data.stocks;
    // 如果已展开，先收回
    if (stocks[index].swiped) {
      stocks[index].swiped = false;
      stocks[index].translateX = 0;
      stocks[index].transitioning = true;
      this.setData({ stocks: stocks });
      return;
    }
    var id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/detail?stockId=' + id });
  }
});
