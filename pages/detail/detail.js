const db = wx.cloud.database();

Page({
  data: {
    stockId: '',
    stock: {},
    quote: null,
    memos: [],
    logs: [],

    // 完成率计算
    currentCapYi: '--',
    completionDisplay: '--',
    cappedPercent: 0,
    gapYi: 0,
    gapAbsYi: 0,
    capDisplay: '--',

    // 弹窗状态
    showExpectModal: false,
    editExpectedCap: '',
    editExpectationNote: '',
    editExpectImages: [],

    showMemoMod: false,
    editMemoContent: '',
    editMemoImages: []
  },

  async onLoad(options) {
    const stockId = options.stockId;
    this.setData({ stockId });
    await this.loadStock();
    this.loadQuote();
    this.loadMemos();
    this.loadExpectationLogs();
  },

  async loadStock() {
    try {
      const res = await db.collection('stocks').doc(this.data.stockId).get();
      const stock = res.data;
      this.setData({
        stock,
        editExpectedCap: stock.expectedMarketCap ? String(stock.expectedMarketCap) : '',
        editExpectationNote: stock.expectationNote || ''
      });
      return stock;
    } catch (err) {
      wx.showToast({ title: '加载股票信息失败', icon: 'none' });
    }
  },

  async loadQuote() {
    const { stock } = this.data;
    try {
      const res = await wx.cloud.callFunction({
        name: 'getStockQuote',
        data: { market: stock.market, code: stock.code }
      });

      if (res.result.ok && res.result.data) {
        const quote = res.result.data;
        this.setData({ quote });
        this.updateCompletion(quote);
      }
    } catch (err) {
      console.error('行情加载失败:', err);
    }
  },

  async loadMemos() {
    try {
      const res = await db.collection('memos')
        .where({ stockId: this.data.stockId })
        .orderBy('createdAt', 'desc')
        .get();

      const memos = (res.data || []).map(m => ({
        ...m,
        createdAtFormatted: this.formatDate(m.createdAt)
      }));

      this.setData({ memos });
    } catch (err) {
      console.error('备忘加载失败:', err);
    }
  },

  // ---- 完成率计算 ----
  updateCompletion(quote) {
    const { stock } = this.data;
    const rawCap = quote.marketCap || 0;

    // 市值显示格式化
    let capDisplay;
    if (rawCap >= 1e12) {
      capDisplay = (rawCap / 1e12).toFixed(2) + ' 万亿';
    } else if (rawCap >= 1e8) {
      capDisplay = (rawCap / 1e8).toFixed(1) + ' 亿';
    } else {
      capDisplay = (rawCap / 1e8).toFixed(2) + ' 亿';
    }
    this.setData({ capDisplay });

    // 完成率
    if (!stock.expectedMarketCap || stock.expectedMarketCap <= 0) return;

    const currentCapYi = rawCap / 1e8;
    const rate = (currentCapYi / stock.expectedMarketCap) * 100;
    const gapYi = stock.expectedMarketCap - currentCapYi;

    this.setData({
      currentCapYi: currentCapYi.toFixed(1),
      completionDisplay: rate.toFixed(1),
      cappedPercent: Math.min(rate, 100),
      gapYi: gapYi.toFixed(1),
      gapAbsYi: Math.abs(gapYi).toFixed(1)
    });
  },

  // ---- 评级 ----
  showRatingSheet: function() {
    var that = this;
    wx.showActionSheet({
      itemList: ['S 级 - 最高关注', 'A 级 - 重点关注', 'B 级 - 一般关注', 'C 级 - 低关注', '取消评级'],
      success: function(res) {
        var rating = '';
        if (res.tapIndex === 0) rating = 'S';
        else if (res.tapIndex === 1) rating = 'A';
        else if (res.tapIndex === 2) rating = 'B';
        else if (res.tapIndex === 3) rating = 'C';
        else if (res.tapIndex === 4) rating = '';
        that.setRating(rating);
      }
    });
  },

  setRating: async function(rating) {
    try {
      await db.collection('stocks').doc(this.data.stockId).update({
        data: { rating: rating }
      });
      this.setData({ 'stock.rating': rating });
      wx.showToast({
        title: rating ? '已设为 ' + rating + ' 级' : '已取消评级',
        icon: 'none'
      });
    } catch (err) {
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  async loadExpectationLogs() {
    try {
      var res = await db.collection('expectation_logs')
        .where({ stockId: this.data.stockId })
        .orderBy('createdAt', 'desc')
        .get();

      var logs = (res.data || []).map(function(m) {
        return Object.assign({}, m, {
          createdAtFormatted: this.formatDate(m.createdAt)
        });
      }.bind(this));

      this.setData({ logs: logs });
    } catch (err) {
      console.error('加载变更记录失败:', err);
    }
  },

  // ---- 设定目标市值 ----
  showExpectationModal() {
    const { stock } = this.data;
    this.setData({
      showExpectModal: true,
      editExpectedCap: stock.expectedMarketCap ? String(stock.expectedMarketCap) : '',
      editExpectationNote: stock.expectationNote || ''
    });
  },

  hideExpectationModal() {
    this.setData({ showExpectModal: false });
  },

  onCapInput(e) {
    this.setData({ editExpectedCap: e.detail.value });
  },

  onNoteInput(e) {
    this.setData({ editExpectationNote: e.detail.value });
  },

  async saveExpectation() {
    const cap = parseFloat(this.data.editExpectedCap);
    if (isNaN(cap) || cap <= 0) {
      wx.showToast({ title: '请输入有效的目标市值', icon: 'none' });
      return;
    }

    var oldCap = this.data.stock.expectedMarketCap || null;
    var note = this.data.editExpectationNote;
    var images = this.data.editExpectImages || [];

    wx.showLoading({ title: '保存中...' });

    try {
      var imageUrls = [];
      if (images.length > 0) {
        imageUrls = await this.uploadImages(images);
      }

      // 更新股票
      await db.collection('stocks').doc(this.data.stockId).update({
        data: {
          expectedMarketCap: cap,
          expectationNote: note,
          expectationUpdatedAt: new Date()
        }
      });

      // 记录变更日志
      await db.collection('expectation_logs').add({
        data: {
          stockId: this.data.stockId,
          oldMarketCap: oldCap,
          newMarketCap: cap,
          note: note,
          images: imageUrls,
          createdAt: new Date()
        }
      });

      wx.hideLoading();
      this.setData({
        showExpectModal: false,
        editExpectImages: [],
        'stock.expectedMarketCap': cap,
        'stock.expectationNote': note
      });

      if (this.data.quote) {
        this.updateCompletion(this.data.quote);
      }

      this.loadExpectationLogs();
      wx.showToast({ title: '已保存', icon: 'success' });
    } catch (err) {
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  // ---- 备忘 ----
  showMemoModal() {
    this.setData({ showMemoMod: true, editMemoContent: '', editMemoImages: [] });
  },

  hideMemoModal() {
    this.setData({ showMemoMod: false, editMemoImages: [] });
  },

  onMemoInput(e) {
    this.setData({ editMemoContent: e.detail.value });
  },

  async saveMemo() {
    var content = this.data.editMemoContent.trim();
    var images = this.data.editMemoImages || [];

    if (!content && images.length === 0) {
      wx.showToast({ title: '请输入内容或添加图片', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '保存中...' });

    try {
      var imageUrls = [];
      if (images.length > 0) {
        imageUrls = await this.uploadImages(images);
      }

      await db.collection('memos').add({
        data: {
          stockId: this.data.stockId,
          content: content,
          images: imageUrls,
          createdAt: new Date()
        }
      });

      wx.hideLoading();
      this.setData({ showMemoMod: false, editMemoImages: [] });
      wx.showToast({ title: '已添加', icon: 'success' });
      this.loadMemos();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '添加失败', icon: 'none' });
    }
  },

  async deleteMemo(e) {
    const memoId = e.currentTarget.dataset.id;

    const res = await wx.showModal({
      title: '删除这条备忘?',
      content: '删除后不可恢复'
    });

    if (!res.confirm) return;

    try {
      await db.collection('memos').doc(memoId).remove();
      wx.showToast({ title: '已删除', icon: 'success' });
      this.loadMemos();
    } catch (err) {
      wx.showToast({ title: '删除失败', icon: 'none' });
    }
  },

  async deleteStock() {
    var res = await wx.showModal({
      title: '确认删除',
      content: '删除 ' + this.data.stock.name + '？\n备忘数据将保留在服务器。',
      confirmColor: '#e83939'
    });

    if (!res.confirm) return;

    try {
      await db.collection('stocks').doc(this.data.stockId).update({
        data: { deleted: true }
      });
      wx.showToast({ title: '已删除', icon: 'success' });
      wx.navigateBack();
    } catch (err) {
      wx.showToast({ title: '删除失败', icon: 'none' });
    }
  },

  // ---- 图片 ----
  chooseMemoImage: function() {
    var that = this;
    wx.chooseImage({
      count: 4,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: function(res) {
        var images = (that.data.editMemoImages || []).concat(res.tempFilePaths);
        that.setData({ editMemoImages: images });
      }
    });
  },

  removeMemoImage: function(e) {
    var index = e.currentTarget.dataset.index;
    var images = this.data.editMemoImages;
    images.splice(index, 1);
    this.setData({ editMemoImages: images });
  },

  chooseExpectImage: function() {
    var that = this;
    wx.chooseImage({
      count: 4,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: function(res) {
        var images = (that.data.editExpectImages || []).concat(res.tempFilePaths);
        that.setData({ editExpectImages: images });
      }
    });
  },

  removeExpectImage: function(e) {
    var index = e.currentTarget.dataset.index;
    var images = this.data.editExpectImages;
    images.splice(index, 1);
    this.setData({ editExpectImages: images });
  },

  uploadImages: async function(tempPaths) {
    var urls = [];
    for (var i = 0; i < tempPaths.length; i++) {
      try {
        var res = await wx.cloud.uploadFile({
          cloudPath: 'images/' + Date.now() + '_' + i + '.jpg',
          filePath: tempPaths[i]
        });
        urls.push(res.fileID);
      } catch (err) {
        console.error('上传失败:', err);
      }
    }
    return urls;
  },

  previewImage: function(e) {
    var url = e.currentTarget.dataset.url;
    wx.previewImage({ urls: [url], current: url });
  },

  // 阻止冒泡
  noop() {},

  // ---- 工具 ----
  formatDate(date) {
    if (!date) return '';
    const d = new Date(date);
    const pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
});
