App({
  onLaunch() {
    wx.cloud.init({
      env: 'cloudbase-d9g71tyws232d2715',
      traceUser: true
    });
  }
});
