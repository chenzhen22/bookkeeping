Component({
  properties: {
    visible: { type: Boolean, value: false },
    fileID: { type: String, value: '' }
  },
  methods: {
    onClose() { this.triggerEvent('close'); },
    onSave() {
      if (!this.data.fileID) return;
      wx.cloud.downloadFile({
        fileID: this.data.fileID,
        success: r => wx.saveImageToPhotosAlbum({
          filePath: r.tempFilePath,
          success: () => wx.showToast({ title: '已保存', icon: 'success' }),
          fail: () => wx.showToast({ title: '保存失败', icon: 'none' })
        }),
        fail: () => wx.showToast({ title: '下载失败', icon: 'none' })
      });
    }
  }
});
