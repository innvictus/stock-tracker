const db = wx.cloud.database();
const _ = db.command;
let searchTimer = null;

Page({
  data: {
    keyword: '',
    results: [],
    searching: false,
    adding: false,
    myCodes: []   // 已有的股票代码，用于去重
  },

  onShow() {
    this.loadMyCodes();
  },

  async loadMyCodes() {
    try {
      const res = await db.collection('stocks').where({ deleted: _.neq(true) }).get();
      this.setData({
        myCodes: res.data.map(s => s.code)
      });
    } catch (err) {
      console.error('加载已有股票失败:', err);
    }
  },

  onSearch(e) {
    const keyword = e.detail.value;
    this.setData({ keyword });

    if (searchTimer) {
      clearTimeout(searchTimer);
    }

    if (!keyword.trim()) {
      this.setData({ results: [], searching: false });
      return;
    }

    this.setData({ searching: true });

    searchTimer = setTimeout(() => {
      this.doSearch(keyword.trim());
    }, 300);
  },

  async doSearch(keyword) {
    try {
      const res = await wx.cloud.callFunction({
        name: 'searchStock',
        data: { keyword }
      });

      if (res.result.ok) {
        // 过滤掉已添加的股票
        const results = res.result.data.filter(
          s => this.data.myCodes.indexOf(s.code) === -1
        );
        this.setData({ results, searching: false });
      } else {
        this.setData({ results: [], searching: false });
      }
    } catch (err) {
      console.error('搜索失败:', err);
      this.setData({ results: [], searching: false });
      wx.showToast({ title: '搜索失败', icon: 'none' });
    }
  },

  async addStock(e) {
    if (this.data.adding) return;
    this.setData({ adding: true });

    const { item } = e.currentTarget.dataset;

    wx.showLoading({ title: '添加中...' });

    try {
      await db.collection('stocks').add({
        data: {
          code: item.code,
          market: item.market,
          name: item.name,
          rating: '',
          deleted: false,
          expectedMarketCap: null,
          expectationNote: '',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      wx.hideLoading();
      wx.showToast({ title: '已添加', icon: 'success', duration: 1500 });

      // 更新本地已有列表
      const codes = this.data.myCodes.concat([item.code]);
      // 刷新结果列表（去掉刚添加的这行）
      const results = this.data.results.filter(
        s => s.code !== item.code
      );
      this.setData({ myCodes: codes, results: results, adding: false });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '添加失败', icon: 'none' });
      this.setData({ adding: false });
    }
  }
});
